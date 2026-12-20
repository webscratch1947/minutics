import { reservationKey, reservedPlans } from "../lib/reserved-plan.js";
// Single-device session enforcement — now Cognito + DynamoDB.
//
// POST /api/session  (Authorization: Bearer <Cognito ID token>)
//   { deviceId, mode: "claim" }  → store this device on the user's row in
//                                  the MinuticsUsers table (last login wins)
//   { mode: "check" }            → read back the stored device (no write);
//                                  the caller signs itself out when another
//                                  device owns the claim
//   { mode: "plan", plan }       → DOWNGRADE ONLY (cancel -> "free").
//                                  Upgrades are NEVER accepted from the
//                                  client — that was a free-premium hole.
//   { mode: "billing-verify",    → the ONLY upgrade path: the Play purchase
//     productId, purchaseToken }   token is verified with Google's API
//                                  first, then the ledger is written.
//   { mode: "plan-get" }         → read the subscription back — AWS is the
//                                  source of truth, so wiping the device's
//                                  storage can't lose a purchase. Verified
//                                  subscriptions auto-expire at expiryTime.
//
// POST /api/session  (NO Authorization — the user is locked out by
//   definition; dispatched before the token gate)
//   { mode: "forgot-send", email }  → email a 6-digit reset code through
//                                  Brevo SMTP (env BREVO_SMTP_KEY — never
//                                  in the repo, this file is server-only).
//                                  Only a HASH of the code is stored on
//                                  the user's MinuticsUsers row; the code
//                                  expires in 10 minutes and 5 wrong
//                                  attempts burn it. Resolves the email
//                                  alias to the pool's internal username.
//   { mode: "forgot-verify",       → check the code against that hash,
//     code, email, password }       then set the Cognito password
//                                  permanently and clear the hash — the
//                                  client logs in with it right after.
//   { mode: "set-password", ... }  → RETIRED: the old codeless reset let
//                                  anyone who knew an email take that
//                                  account. Old bundles get a clear
//                                  "update the app" error, never a hole.
//   Responds { ok } / { ok:false, error } / degraded when unconfigured.
//
//   Responds { ok, device, claimed?, plan?, planSince?, degraded? }. When
//   the AWS keys are not configured in the environment the endpoint answers
//   degraded and the client simply stops enforcing — auth itself never
//   depends on this.
//
// Legacy compatibility (already-installed APKs / old web bundles):
//   - POST with a Firebase ID token still updates the Firebase custom
//     claim exactly as before (old clients ignore the extra fields),
//   - DELETE still verifies a Firebase ID token and deletes that Firebase
//     account (old clients call it; new clients delete via the Cognito
//     SDK directly and never hit this route).
//
// Part of the Vercel Hobby 12-function budget (kept small on purpose).

import { setCors } from "../lib/cors.js";
import { userLedgerTombstone } from "../lib/user-ledger.js";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { CognitoIdentityProviderClient, AdminGetUserCommand, AdminSetUserPasswordCommand, AdminInitiateAuthCommand } from "@aws-sdk/client-cognito-identity-provider";
import crypto from "node:crypto";

/* ── Cognito pool identity (public values, verified against the token) ── */
const POOL_ID = process.env.COGNITO_POOL_ID || "ap-south-1_QAdugNxC2";
const CLIENT_ID = process.env.COGNITO_CLIENT_ID || "8kq0askdobsj49crut3fg9akf";
const ISS = "https://cognito-idp.ap-south-1.amazonaws.com/" + POOL_ID;
const TABLE = process.env.MINUTICS_USERS_TABLE || "MinuticsUsers";
const REFERRAL_CODES_TABLE = process.env.MINUTICS_REFERRAL_CODES_TABLE || "MinuticsReferralCodes";
const REFERRALS_TABLE = process.env.MINUTICS_REFERRALS_TABLE || "MinuticsReferrals";
const REFERRAL_DIGITS = Number(process.env.REFERRAL_CODE_DIGITS || 8);
const REFERRALS_PER_MONTH = 5;

/* ── Google Play purchase verification (server-side trust boundary) ──────
   A plan must NEVER be granted from a client-supplied boolean/string. The
   only upgrade path is this function: it exchanges a service-account JWT
   for a Google API token, asks Google whether the submitted purchase token
   is real / active / for OUR package + SKU, and only then writes the ledger.

   Required Vercel env (never in the repo):
     GOOGLE_PLAY_CLIENT_EMAIL  - service account email
     GOOGLE_PLAY_PRIVATE_KEY   - that account's PEM private key (\n is fine)
   The service account needs "Google Play Android Developer API" enabled and
   must be linked in Play Console -> Users and permissions -> API access. */
const PLAY_PACKAGE = process.env.PLAY_PACKAGE || "com.minutics.app";
const PLAY_PRODUCTS = Object.freeze({
  basic_monthly: { plan: "basic", type: "subs" },
  yearly_annual: { plan: "yearly", type: "subs" },
  lifetime_inapp: { plan: "lifetime", type: "inapp" },
});
const GOOGLE_CLIENT_EMAIL = process.env.GOOGLE_PLAY_CLIENT_EMAIL || "";
const GOOGLE_PRIVATE_KEY = (process.env.GOOGLE_PLAY_PRIVATE_KEY || "").replace(/\\n/g, "\n");
const PLAY_CONFIGURED = Boolean(GOOGLE_CLIENT_EMAIL && GOOGLE_PRIVATE_KEY);
const _googleTokens = Object.create(null);

async function googleAccessToken(scope) {
  const hit = _googleTokens[scope];
  if (hit && Date.now() < hit.exp) return hit.value;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (v) => Buffer.from(v).toString("base64url");
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64(JSON.stringify({
    iss: GOOGLE_CLIENT_EMAIL,
    scope: scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const input = head + "." + claim;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(input);
  signer.end();
  const sig = signer.sign(GOOGLE_PRIVATE_KEY).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + encodeURIComponent(input + "." + sig),
  });
  if (!r.ok) throw new Error("google-oauth-" + r.status);
  const d = await r.json();
  if (!d.access_token) throw new Error("google-oauth-no-token");
  _googleTokens[scope] = { value: d.access_token, exp: Date.now() + (Number(d.expires_in || 3600) - 120) * 1000 };
  return d.access_token;
}

/** Returns { plan, expiryTime, orderId } only for a REAL, active Play purchase. */
async function verifyPlayPurchase(productId, purchaseToken) {
  const product = PLAY_PRODUCTS[productId];
  if (!product) throw new Error("unknown-play-product");
  if (typeof purchaseToken !== "string" || !/^[A-Za-z0-9._~+=/-]{12,600}$/.test(purchaseToken)) {
    throw new Error("invalid-purchase-token");
  }
  const access = await googleAccessToken("https://www.googleapis.com/auth/androidpublisher");
  const base = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
    + encodeURIComponent(PLAY_PACKAGE) + "/purchases/";
  const path = product.type === "subs"
    ? "subscriptionsv2/tokens/" + encodeURIComponent(purchaseToken)
    : "products/" + encodeURIComponent(productId) + "/tokens/" + encodeURIComponent(purchaseToken);
  const r = await fetch(base + path, { headers: { Authorization: "Bearer " + access } });
  if (!r.ok) throw new Error("play-api-" + r.status);
  const d = await r.json();
  if (d.productId && d.productId !== productId) throw new Error("product-mismatch");
  if (product.type === "inapp") {
    /* 0 = purchased, 1 = cancelled, 2 = refunded */
    if (Number(d.purchaseState) !== 0) throw new Error("purchase-not-active");
    return { plan: product.plan, expiryTime: 0, orderId: d.orderId || "" };
  }
  /* Google returns a STRING enum, not a number — Number("SUBSCRIPTION_STATE_ACTIVE")
     is NaN, which rejected every real subscription. Accept both forms. */
  const st = d.subscriptionState;
  const stateOk = st === "SUBSCRIPTION_STATE_ACTIVE"
    || st === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"
    || st === 1 || st === 3;
  if (!stateOk) throw new Error("subscription-not-active: " + String(st));
  /* Product ID and expiry live inside lineItems[0], not at the top level. */
  const line = (d.lineItems && d.lineItems[0]) || {};
  if (line.productId && line.productId !== productId) throw new Error("product-mismatch");
  const expiry = line.expiryTime ? Date.parse(line.expiryTime) : 0;
  if (expiry && expiry <= Date.now()) throw new Error("subscription-expired");
  return { plan: product.plan, expiryTime: expiry, orderId: d.latestOrderId || d.orderId || "" };
}

/* ── Play Integrity: app/device tamper verdict ───────────────────────────
   Off by default (PLAY_INTEGRITY_ENFORCE=true) because Google only returns
   PLAY_RECOGNIZED for apps installed from Play, so sideloaded test builds
   would be locked out. Turn it on after the app + Cloud project are linked. */
const PLAY_INTEGRITY_ENFORCE = process.env.PLAY_INTEGRITY_ENFORCE === "true";
const OFFICIAL_CERT_B64 = process.env.PLAY_CERT_SHA256_B64
  || "Y8rZQasZtefyFj3bCin+cIsm6RDFi0p/MJTlZNouKQ=="; /* release cert, base64 SHA-256 */

async function verifyIntegrityToken(token, nonce) {
  if (!PLAY_CONFIGURED) throw new Error("play-not-configured");
  if (typeof token !== "string" || token.length < 20 || token.length > 20000) throw new Error("bad-token");
  if (typeof nonce !== "string" || !/^[A-Za-z0-9+/=_-]{16,200}$/.test(nonce)) throw new Error("bad-nonce");
  const access = await googleAccessToken("https://www.googleapis.com/auth/playintegrity");
  const r = await fetch(
    "https://playintegrity.googleapis.com/v1/" + encodeURIComponent(PLAY_PACKAGE) + ":decodeIntegrityToken",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + access },
      body: JSON.stringify({ integrityToken: token }),
    });
  if (!r.ok) throw new Error("integrity-api-" + r.status);
  const d = await r.json();
  let p = d.tokenPayload;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { throw new Error("bad-payload"); } }
  p = p || {};
  const norm = (s) => String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const returnedNonce = p.requestDetails && p.requestDetails.nonce;
  if (!returnedNonce || norm(returnedNonce) !== norm(nonce)) throw new Error("nonce-mismatch");
  const app = p.appIntegrity || {};
  if (app.appRecognitionVerdict !== "PLAY_RECOGNIZED") return false;
  if (app.packageName && app.packageName !== PLAY_PACKAGE) return false;
  const certs = (app.certificateSha256Digest || []).map(norm);
  if (certs.indexOf(norm(OFFICIAL_CERT_B64)) === -1) return false;
  const verdicts = (p.deviceIntegrity && p.deviceIntegrity.deviceRecognitionVerdicts) || [];
  if (verdicts.indexOf("MEETS_STRONG_INTEGRITY") === -1
      && verdicts.indexOf("MEETS_BASIC_INTEGRITY") === -1) return false;
  return true;
}

/* ── JWKS (the pool's public verification keys), cached per warm instance ── */
let _jwks = null;
let _jwksAt = 0;
async function jwkFor(kid) {
  const fresh = !_jwks || Date.now() - _jwksAt > 10 * 60 * 1000;
  if (fresh) {
    const r = await fetch(ISS + "/.well-known/jwks.json");
    if (!r.ok) throw new Error("jwks " + r.status);
    const data = await r.json();
    _jwks = data.keys || [];
    _jwksAt = Date.now();
  }
  let key = _jwks.find((k) => k.kid === kid);
  if (!key) {
    /* Key rotation: force one refetch before giving up. */
    const r = await fetch(ISS + "/.well-known/jwks.json");
    if (r.ok) {
      _jwks = (await r.json()).keys || [];
      _jwksAt = Date.now();
      key = _jwks.find((k) => k.kid === kid);
    }
  }
  if (!key) throw new Error("unknown kid");
  return crypto.createPublicKey({ key, format: "jwk" });
}

async function verifyCognitoIdToken(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("malformed");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  if (header.alg !== "RS256") throw new Error("alg");
  if (payload.iss !== ISS) throw new Error("iss");
  if (payload.aud !== CLIENT_ID) throw new Error("aud");
  if (payload.token_use !== "id") throw new Error("token_use");
  if (!payload.exp || Date.now() / 1000 >= payload.exp + 60) throw new Error("exp");
  const key = await jwkFor(header.kid);
  const ok = crypto.verify(
    "RSA-SHA256",
    Buffer.from(parts[0] + "." + parts[1], "utf8"),
    key,
    Buffer.from(parts[2], "base64url")
  );
  if (!ok) throw new Error("signature");
  if (!payload.sub) throw new Error("sub");
  return payload; /* { sub, email, ... } */
}

/* ── DynamoDB (graceful when the AWS keys are not configured) ─────────── */
let _ddb = null;
function docClient() {
  if (_ddb !== null) return _ddb;
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    _ddb = null;
    return null;
  }
  _ddb = DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" })
  );
  return _ddb;
}
const ddbGuard = () => (docClient() ? true : false);

/* ── Legacy Firebase admin (old-APK compatibility only) ────────────────── */
let _fbAuth = null;
async function legacyFirebaseAuth() {
  if (_fbAuth) return _fbAuth;
  const { initializeApp, cert, getApps } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        credential: cert({
          projectId: process.env.FIREBASE_PROJECT_ID || "lifetime-a4bde",
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
        }),
      });
  _fbAuth = getAuth(app);
  return _fbAuth;
}

const CLAIM_BUDGET = 960; // Firebase custom-claims limit is ~1000 bytes
function sizeOf(obj) {
  try { return new TextEncoder().encode(JSON.stringify(obj)).length; } catch { return 0; }
}
function fitClaims(claims) {
  if (sizeOf(claims) <= CLAIM_BUDGET) return claims;
  if (typeof claims.tgs === "object" && claims.tgs && typeof claims.tgs.x === "string") {
    let x = claims.tgs.x;
    while (sizeOf(claims) > CLAIM_BUDGET && x.length > 40) {
      x = x.slice(0, Math.max(40, Math.floor(x.length * 0.7)));
      claims.tgs = Object.assign({}, claims.tgs, { x });
    }
  }
  if (sizeOf(claims) > CLAIM_BUDGET && typeof claims.tgs === "object" && claims.tgs) {
    const tgs = Object.assign({}, claims.tgs);
    delete tgs.x;
    claims = Object.assign({}, claims, { tgs });
  }
  return claims;
}

/* ── Password reset with an emailed 6-digit code ────────────────────────
   The pool's usernames are UUIDs with the email as an ALIAS: AdminGetUser
   accepts the alias and hands back the real username, which is what
   AdminSetUserPassword requires. Vercel key needs AdminGetUser +
   AdminSetUserPassword (the reset code itself never touches Cognito —
   it lives hashed on the MinuticsUsers ledger row).

   forgot-send   → 6 digits, emailed through Brevo SMTP. Only sha256(uid:
                   code) is stored, with a 10-minute expiry and an
                   attempt counter; 5 wrong tries destroy the code.
                   One code per minute per address, so the endpoint can't
                   flood an inbox. Unknown email → 404 (the same honest
                   message the old flow gave).
   forgot-verify → timing-safe hash compare, then AdminSetUserPassword
                   and the hash is wiped. Nobody can reset an account
                   anymore just by knowing the email address. */
const RESET_TTL_MS = 10 * 60 * 1000;   /* the code is good for 10 minutes */
const RESET_MAX_ATTEMPTS = 5;          /* wrong tries before it's burned */
const RESET_RESEND_MS = 60 * 1000;     /* one email per address per minute */

function resetHash(uid, code) {
  return crypto.createHash("sha256").update(uid + ":" + code).digest("hex");
}
function validResetInputs(email, code, password) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
  if (!/^\d{6}$/.test(code)) return "Enter the 6-digit code from your email.";
  if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must be 8+ characters with an uppercase letter, a lowercase letter and a number.";
  }
  return null;
}
function resetAwsConfigured() {
  const region = POOL_ID.split("_")[0];
  if (!region || !process.env.AWS_ACCESS_KEY_ID) return false;
  return !!docClient();
}

/* The email: plain, small, brand-neutral cream card with the code in a
   dark box. It says once, quietly, that the request can be ignored —
   and never asks the reader to do anything (no links to click), so a
   reset code can't be phished out of this message. */
function resetMail(code) {
  const body =
    '<div style="background:#FDFBF7;padding:32px 20px;font-family:Helvetica,Arial,sans-serif;color:#111827">' +
      '<div style="max-width:460px;margin:0 auto;background:#fff;border:1px solid #E7E2D6;border-radius:16px;padding:30px 28px">' +
        '<p style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#6B7280;margin:0 0 10px">Minutics</p>' +
        '<h1 style="font-size:20px;margin:0 0 10px;color:#111827">Your password reset code</h1>' +
        '<p style="font-size:14px;color:#4B5563;margin:0 0 18px;line-height:1.5">Enter this code in the app, then choose a new password:</p>' +
        '<p style="font-size:30px;font-weight:700;letter-spacing:.4em;text-align:center;background:#111827;color:#FDFBF7;border-radius:12px;padding:16px 0;margin:0 0 18px">' + code + '</p>' +
        '<p style="font-size:13px;color:#6B7280;margin:0 0 6px;line-height:1.5">It expires in 10 minutes, and each code works once.</p>' +
        '<p style="font-size:13px;color:#6B7280;margin:0;line-height:1.5">Didn\'t request this? You can safely ignore this email — your password stays exactly as it is.</p>' +
      '</div>' +
    '</div>';
  return {
    from: process.env.BREVO_RESET_FROM || "Minutics <info@minutics.com>",
    subject: "Your Minutics password reset code",
    text:
      "Your Minutics password reset code is: " + code + "\n\n" +
      "It expires in 10 minutes, and each code works once.\n" +
      "Didn't request this? You can safely ignore this email — your password stays exactly as it is.\n",
    html: body,
  };
}
async function sendBrevoMail(to, message) {
  /* Dynamic import: the mailer only loads when a code actually goes out,
     keeping every other call to this function cheap to start. */
  const nodemailer = (await import("nodemailer")).default;
  const smtpPort = Number(process.env.BREVO_SMTP_PORT) || 587;
  const transport = nodemailer.createTransport({
    host: process.env.BREVO_SMTP_HOST || "smtp-relay.brevo.com",
    port: smtpPort,
    secure: smtpPort === 465,           /* 587 = STARTTLS, 465 = direct TLS */
    auth: {
      user: process.env.BREVO_SMTP_USER || "c05038001@smtp-brevo.com",
      pass: process.env.BREVO_SMTP_KEY || "",
    },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
  await transport.sendMail({ ...message, to });
}

function sendResetEmail(to, code) {
  return sendBrevoMail(to, resetMail(code));
}

async function handleCognitoEmail(req, body, res) {
  const secret = process.env.MINUTICS_COGNITO_MAIL_SECRET;
  const signature = req.headers["x-minutics-mail-signature"];
  const { email, code, purpose, issuedAt } = body;
  if (!secret || typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)
      || !Number.isSafeInteger(issuedAt) || Math.abs(Date.now() - issuedAt) > 120_000
      || typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || typeof code !== "string" || !code || code.length > 256 || !Object.hasOwn(cognitoMailSubjects, purpose)) {
    res.status(401).json({ ok: false });
    return;
  }
  const expected = crypto.createHmac("sha256", secret).update(JSON.stringify([email, code, purpose, issuedAt])).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
    res.status(401).json({ ok: false });
    return;
  }
  const sender = process.env.BREVO_SENDER_EMAIL || process.env.BREVO_RESET_FROM;
  if (!sender || !process.env.BREVO_SMTP_KEY) {
    res.status(503).json({ ok: false });
    return;
  }
  const subject = cognitoMailSubjects[purpose];
  const text = purpose === "invite"
    ? "Your temporary Minutics password is " + code + ". Sign in with it to choose a new password."
    : "Your Minutics code is " + code + ". Enter it in the app. If you requested a new code, use the latest email.";
  try {
    await sendBrevoMail({ address: email, name: "" }, { from: sender, subject, text });
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Cognito email delivery failed", err.code || err.name);
    res.status(502).json({ ok: false });
  }
}

const cognitoMailSubjects = {
  signup: "Verify your Minutics email",
  reset: "Your Minutics password reset code",
  signin: "Your Minutics sign-in code",
  email: "Confirm your Minutics email",
  invite: "Your Minutics invitation",
};

async function handleForgotSend(body, res) {
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ ok: false, error: "Enter a valid email address." });
    return;
  }
  if (!process.env.BREVO_SMTP_KEY) {
    res.status(200).json({ ok: false, degraded: true, error: "Password reset email is unavailable right now — try again later." });
    return;
  }
  if (!resetAwsConfigured()) {
    res.status(200).json({ ok: false, degraded: true, error: "Password reset is unavailable right now." });
    return;
  }
  try {
    const region = POOL_ID.split("_")[0];
    const cog = new CognitoIdentityProviderClient({ region });
    let uid = null;
    try {
      const got = await cog.send(new AdminGetUserCommand({ UserPoolId: POOL_ID, Username: email }));
      if (got.UserStatus === "UNCONFIRMED") {
        res.status(409).json({ ok: false, error: "Verify your email before resetting your password. Return to login to enter or resend your signup code." });
        return;
      }
      uid = got.Username;
    } catch (e) {
      if (e && (e.name || e.Code) === "UserNotFoundException") {
        res.status(404).json({ ok: false, error: "No account with that email — register first." });
        return;
      }
      throw e;
    }

    /* One code a minute per address — a resend double-tap (or someone
       else poking the endpoint) can never flood a real inbox. Answered
       as ok so the button never looks broken. */
    try {
      const got = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid } }));
      const sentAt = got.Item && typeof got.Item.pwResetAt === "number" ? got.Item.pwResetAt : 0;
      if (Date.now() - sentAt < RESET_RESEND_MS) {
        res.status(200).json({ ok: true, cooldown: true });
        return;
      }
    } catch (e) {
      console.error("forgot-send cooldown read failed:", e && e.name, e && e.message);
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    await sendResetEmail(email, code);   /* send FIRST: never store a code that was never delivered */

    /* Only the hash lands in the ledger — the code itself exists exactly
       once, in the email. if_not_exists keeps any pre-existing address. */
    await docClient().send(new UpdateCommand({
      TableName: TABLE,
      Key: { uid },
      UpdateExpression: "SET email = if_not_exists(email, :e), pwResetHash = :h, pwResetExp = :x, pwResetAtt = :a, pwResetAt = :t",
      ExpressionAttributeValues: {
        ":e": email,
        ":h": resetHash(uid, code),
        ":x": Date.now() + RESET_TTL_MS,
        ":a": 0,
        ":t": Date.now(),
      },
    }));
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error("forgot-send failed:", (e && (e.name || e.code)) || "", e && e.message);
    res.status(500).json({ ok: false, error: "Could not send the code — try again in a minute." });
  }
}

/* Same-password rejection: a reset must not accept the account's OWN
   current password ("you can't add the same password in the reset" —
   other users are free to pick anything, including a shared one; Cognito
   never exposes password hashes, so the only probe is to try to AUTH
   with the candidate: success ⇒ it IS the current password → reject,
   NotAuthorized ⇒ it's different → proceed. Anything else (IAM key
   missing the permission, pool flow disabled) fails OPEN: a reset is
   never bricked by the guard itself, it just falls back to no check. */
async function probeIsCurrentPassword(cog, uid, password) {
  try {
    await cog.send(new AdminInitiateAuthCommand({
      UserPoolId: POOL_ID,
      ClientId: CLIENT_ID,
      AuthFlow: "ADMIN_USER_PASSWORD_AUTH",
      AuthParameters: { USERNAME: uid, PASSWORD: password },
    }));
    return true;    /* authenticated with the candidate ⇒ it's the current one */
  } catch (e) {
    const name = (e && (e.name || e.Code)) || "";
    if (name === "NotAuthorizedException" || name === "UserNotFoundException") return false;
    console.error("same-password probe skipped:", name, e && e.message);
    return false;   /* fail open — never block a reset over the probe */
  }
}

async function handleForgotVerify(body, res) {
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const bad = validResetInputs(email, code, password);
  if (bad) { res.status(400).json({ ok: false, error: bad }); return; }
  if (!resetAwsConfigured()) {
    res.status(200).json({ ok: false, degraded: true, error: "Password reset is unavailable right now." });
    return;
  }
  try {
    const region = POOL_ID.split("_")[0];
    const cog = new CognitoIdentityProviderClient({ region });
    let uid = null;
    try {
      const got = await cog.send(new AdminGetUserCommand({ UserPoolId: POOL_ID, Username: email }));
      if (got.UserStatus === "UNCONFIRMED") {
        res.status(409).json({ ok: false, error: "Verify your email before resetting your password. Return to login to enter or resend your signup code." });
        return;
      }
      uid = got.Username;
    } catch (e) {
      if (e && (e.name || e.Code) === "UserNotFoundException") {
        res.status(404).json({ ok: false, error: "No account with that email — register first." });
        return;
      }
      throw e;
    }

    const clearCode = () => docClient().send(new UpdateCommand({
      TableName: TABLE,
      Key: { uid },
      UpdateExpression: "REMOVE pwResetHash, pwResetExp, pwResetAtt, pwResetAt",
    }));
    const got = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid } }));
    const item = got.Item || null;
    if (!item || !item.pwResetHash || typeof item.pwResetHash !== "string") {
      res.status(400).json({ ok: false, error: "That code has expired — send a new one." });
      return;
    }
    if (typeof item.pwResetExp !== "number" || Date.now() > item.pwResetExp) {
      try { await clearCode(); } catch { /* already gone */ }
      res.status(400).json({ ok: false, error: "That code has expired — send a new one." });
      return;
    }
    const attempts = typeof item.pwResetAtt === "number" ? item.pwResetAtt : 0;
    if (attempts >= RESET_MAX_ATTEMPTS) {
      try { await clearCode(); } catch { /* already gone */ }
      res.status(400).json({ ok: false, error: "Too many attempts — send a new code." });
      return;
    }

    /* Timing-safe compare of the two hashes (equal length is guaranteed —
       both are hex digests of sha256). */
    const want = Buffer.from(item.pwResetHash, "utf8");
    const have = Buffer.from(resetHash(uid, code), "utf8");
    const match = want.length === have.length && crypto.timingSafeEqual(want, have);
    if (!match) {
      try {
        await docClient().send(new UpdateCommand({
          TableName: TABLE,
          Key: { uid },
          UpdateExpression: "SET pwResetAtt = :a",
          ExpressionAttributeValues: { ":a": attempts + 1 },
        }));
      } catch { /* the attempt cap is best-effort hardening, not the lock */ }
      res.status(400).json({ ok: false, error: "That code didn't match — check the email and try again." });
      return;
    }

    /* The code is right — now the one password rule a reset can still
       enforce: it can't be the account's current password. Checked
       BEFORE anything is consumed, so a rejected "same password" keeps
       the code fully usable for a real new choice. */
    const same = await probeIsCurrentPassword(cog, uid, password);
    if (same) {
      res.status(400).json({ ok: false, error: "You can't use the same password in a reset — choose a new one." });
      return;
    }

    await cog.send(new AdminSetUserPasswordCommand({
      UserPoolId: POOL_ID, Username: uid, Password: password, Permanent: true,
    }));
    try { await clearCode(); } catch { /* the password is set — never fail over cleanup */ }
    res.status(200).json({ ok: true });
  } catch (e) {
    const name = (e && (e.name || e.Code)) || "";
    if (name === "UserNotFoundException") {
      res.status(404).json({ ok: false, error: "No account with that email — register first." });
      return;
    }
    console.error("forgot-verify failed:", name, e && e.message);
    res.status(500).json({ ok: false, error: "Could not reset the password — try again." });
  }
}

/* Resolves a ledger row to the plan the user ACTUALLY owns right now.
   Used by both "check" and "plan-get" so an expired/refunded subscription
   can never be restored onto a device through either read path. A token
   that Google says was renewed simply refreshes its stored expiry. */
async function effectiveLedgerPlan(item, sub, now) {
  if (item?.reservedPlanExpiresAt && item.reservedPlanExpiresAt <= now && !item.billingPurchaseToken) {
    item = { ...item, plan: "free", planSince: item.reservedPlanExpiresAt };
  }

  /* Referral rewards are time-boxed grants stored on the same ledger row.
     They never override a paid Play plan and always expire. */
  if (item && item.referralExpiryAt && Number(item.referralExpiryAt) > now) {
    if (!item.plan || item.plan === "free") return { plan: "basic", planSince: item.referralPlanSince || now };
  } else if (item && item.referralExpiryAt && Number(item.referralExpiryAt) <= now
             && (item.plan === "basic") && !item.billingPurchaseToken) {
    try {
      await docClient().send(new UpdateCommand({
        TableName: TABLE, Key: { uid: sub },
        UpdateExpression: "SET #p = :free, planSince = :t, updatedAt = :t",
        ExpressionAttributeNames: { "#p": "plan" },
        ExpressionAttributeValues: { ":free": "free", ":t": now },
      }));
    } catch (e) { console.error("referral expiry downgrade failed", e && e.message); }
    return { plan: "free", planSince: now };
  }
  let plan = item && typeof item.plan === "string" ? item.plan : null;
  let planSince = item && item.planSince ? item.planSince : null;
  if ((plan === "basic" || plan === "yearly") && item && item.billingPurchaseToken
      && item.billingProductId && item.billingExpiryAt && Number(item.billingExpiryAt) <= now) {
    let renewed = false;
    try {
      if (PLAY_CONFIGURED) {
        const fresh = await verifyPlayPurchase(item.billingProductId, item.billingPurchaseToken);
        renewed = true;
        await docClient().send(new UpdateCommand({
          TableName: TABLE,
          Key: { uid: sub },
          UpdateExpression: "SET billingExpiryAt = :bexp, billingVerifiedAt = :t, updatedAt = :t",
          ExpressionAttributeValues: { ":bexp": fresh.expiryTime || 0, ":t": now },
        }));
      }
    } catch (e) {
      console.error("renewal recheck failed:", e && e.message);
    }
    if (!renewed) {
      try {
        await docClient().send(new UpdateCommand({
          TableName: TABLE,
          Key: { uid: sub },
          UpdateExpression: "SET #p = :free, planSince = :t, updatedAt = :t",
          ExpressionAttributeNames: { "#p": "plan" },
          ExpressionAttributeValues: { ":free": "free", ":t": now },
        }));
      } catch (e) {
        console.error("expiry downgrade failed:", e && e.message);
      }
      plan = "free";
      planSince = now;
    }
  }
  return { plan, planSince };
}

/* Writes a VERIFIED purchase to the ledger. Never called from a client-
   supplied plan string — only from billing-verify after Google confirms. */
async function redeemReservedPlan(sub, email, now) {
  const uid = reservationKey(email);
  if (!uid) return;
  const db = docClient();
  const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { uid }, ConsistentRead: true }));
  const plan = Item?.reservedPlan;
  if (Item?.redeemedAt || !reservedPlans.includes(plan)) return;
  const expires = plan === "lifetime" ? 0 : now + (plan === "basic" ? 30 : 365) * 86_400_000;
  try {
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: {
        TableName: TABLE, Key: { uid },
        UpdateExpression: "SET redeemedAt = :now",
        ConditionExpression: "reservedPlan = :plan AND attribute_not_exists(redeemedAt)",
        ExpressionAttributeValues: { ":now": now, ":plan": plan },
      } },
      { Update: {
        TableName: TABLE, Key: { uid: sub },
        UpdateExpression: "SET #p = :plan, planSince = :now, updatedAt = :now, reservedPlanExpiresAt = :expires",
        ConditionExpression: "attribute_not_exists(deletedAt) AND attribute_not_exists(billingPurchaseToken) AND (attribute_not_exists(#p) OR #p = :free OR reservedPlanExpiresAt BETWEEN :positive AND :now)",
        ExpressionAttributeNames: { "#p": "plan" },
        ExpressionAttributeValues: { ":plan": plan, ":now": now, ":expires": expires, ":free": "free", ":positive": 1 },
      } },
    ] }));
  } catch (error) {
    if (error.name !== "TransactionCanceledException" ||
        !error.CancellationReasons?.some(reason => reason.Code === "ConditionalCheckFailed")) throw error;
  }
}

async function grantVerifiedPlan(sub, email, verified, productId, purchaseToken, now) {
  const PURCHASES_TABLE = process.env.AWS_TABLE_PURCHASES || "MinuticsPurchases";
  const prevRow = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }));
  const prevItem = prevRow.Item || null;
  const prevPlan = prevItem && typeof prevItem.plan === "string" ? prevItem.plan : "";
  const changed = prevPlan !== verified.plan;
  const planSince = changed ? now : (prevItem && prevItem.planSince ? prevItem.planSince : now);
  await docClient().send(new UpdateCommand({
    TableName: TABLE,
    Key: { uid: sub },
    UpdateExpression:
      "SET email = :e, #p = :p, planSince = :ps, updatedAt = :t, " +
      "billingProductId = :bpid, billingPurchaseToken = :bpt, " +
      "billingVerifiedAt = :bva, billingExpiryAt = :bexp, billingOrderId = :boid, " +
      "#ifn = if_not_exists(#ifn, :t)",
    ExpressionAttributeNames: { "#p": "plan", "#ifn": "createdAt" },
    ExpressionAttributeValues: {
      ":e": email, ":p": verified.plan, ":ps": planSince, ":t": now,
      ":bpid": productId, ":bpt": purchaseToken, ":bva": now,
      ":bexp": verified.expiryTime || 0, ":boid": verified.orderId || "",
    },
  }));
  /* A real, Google-verified receipt — the old client-reported fake $99
     receipt is gone. Best-effort: the plan write above is what matters. */
  try {
    const AMOUNTS = { basic: 1, yearly: 9, lifetime: 99, pro: 99 };
    await docClient().send(new PutCommand({
      TableName: PURCHASES_TABLE,
      Item: {
        uid: sub,
        purchasedAt: new Date(now).toISOString(),
        id: "play#" + sub + "#" + now,
        userId: sub,
        email,
        plan: verified.plan,
        productId,
        purchaseToken,
        orderId: verified.orderId || "",
        amount: AMOUNTS[verified.plan] || 0,
        createdAt: now,
        status: "paid",
        source: "google-play-verified",
      },
    }));
  } catch (e) {
    console.error("verified receipt write failed:", e && e.message);
  }
  return { plan: verified.plan, planSince };
}


/* ---- referral system (server-side) ---- */
async function activeReferralOwner(db, code) {
  if (typeof code !== "string" || code.length !== REFERRAL_DIGITS || !/^\d+$/.test(code)) return null;
  const lookup = (await db.send(new GetCommand({
    TableName: REFERRAL_CODES_TABLE, Key: { code }, ConsistentRead: true,
  }))).Item;
  if (!lookup?.uid) return null;
  const owner = (await db.send(new GetCommand({
    TableName: TABLE, Key: { uid: lookup.uid }, ConsistentRead: true,
  }))).Item;
  if (!owner || owner.deletedAt || owner.referralCode !== code) return null;
  const cognito = new CognitoIdentityProviderClient({ region: POOL_ID.split("_")[0] });
  try {
    const identity = await cognito.send(new AdminGetUserCommand({ UserPoolId: POOL_ID, Username: owner.uid }));
    return identity.Enabled && identity.UserStatus === "CONFIRMED" ? owner : null;
  } catch (error) {
    if (error.name === "UserNotFoundException") return null;
    throw error;
  }
}

async function validateReferral(body, res) {
  const db = docClient();
  if (!db) { res.status(503).json({ ok: false, error: "Referral validation is unavailable." }); return; }
  try {
    const valid = Boolean(await activeReferralOwner(db, body.code));
    res.status(valid ? 200 : 400).json({ ok: valid, ...(valid ? {} : { error: "That referral code is invalid or expired." }) });
  } catch (error) {
    console.error("referral validation failed", error.name);
    res.status(503).json({ ok: false, error: "Referral validation is unavailable." });
  }
}

async function handleReferral(body, res, sub, emailVerified) {
  const db = docClient();
  if (!db) { res.status(503).json({ ok: false, error: "server not configured" }); return; }
  const mode = String(body.mode || "");
  const t = Date.now();
  try {
    if (mode === "referral-me" || mode === "referral-register") {
      const user = (await db.send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }))).Item || {};
      if (user.deletedAt || !emailVerified) { res.status(403).json({ ok: false, error: "Account unavailable" }); return; }
      let code = user.referralCode;
      if (!code) {
        for (let i = 0; i < 12 && !code; i++) {
          const lo = Math.pow(10, REFERRAL_DIGITS - 1);
          const candidate = String(crypto.randomInt(lo, lo * 10));
          try {
            await db.send(new TransactWriteCommand({ TransactItems: [
              { Put: {
                TableName: REFERRAL_CODES_TABLE, Item: { code: candidate, uid: sub, createdAt: t },
                ConditionExpression: "attribute_not_exists(code)",
              } },
              { Update: {
                TableName: TABLE, Key: { uid: sub },
                UpdateExpression: "SET referralCode = :c, updatedAt = :t",
                ConditionExpression: "attribute_not_exists(referralCode) AND attribute_not_exists(deletedAt)",
                ExpressionAttributeValues: { ":c": candidate, ":t": t },
              } },
            ] }));
            code = candidate;
          } catch (error) {
            if (error.name !== "TransactionCanceledException" ||
                !error.CancellationReasons?.some(reason => reason.Code === "ConditionalCheckFailed")) throw error;
            const current = (await db.send(new GetCommand({ TableName: TABLE, Key: { uid: sub }, ConsistentRead: true }))).Item;
            if (current?.deletedAt) { res.status(403).json({ ok: false, error: "Account unavailable" }); return; }
            code = current?.referralCode;
          }
        }
      }
      const fresh = (await db.send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }))).Item || {};
      if (!code || fresh.deletedAt) { res.status(409).json({ ok: false, error: "Referral code unavailable" }); return; }
      res.status(200).json({ ok: true, code, count: Number(fresh.referralCount || 0), rewarded: Number(fresh.referralMonthsGranted || 0) });
      return;
    }
    if (mode === "referral-claim") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const row = await activeReferralOwner(db, code);
      if (!emailVerified || !row || row.uid === sub) {
        res.status(400).json({ ok: false, error: "That referral code is invalid or expired." }); return;
      }
      const existing = (await db.send(new GetCommand({
        TableName: REFERRALS_TABLE, Key: { referee_uid: sub }, ConsistentRead: true,
      }))).Item;
      if (existing) {
        const same = existing.code === code && existing.referrer_uid === row.uid;
        res.status(same ? 200 : 409).json({ ok: same });
        return;
      }
      await db.send(new PutCommand({
        TableName: REFERRALS_TABLE,
        Item: { referee_uid: sub, referrer_uid: row.uid, code, status: "pending", createdAt: t },
        ConditionExpression: "attribute_not_exists(referee_uid)",
      }));
      res.status(200).json({ ok: true });
      return;
    }
    if (mode === "referral-qualify") {
      const rel = (await db.send(new GetCommand({ TableName: REFERRALS_TABLE, Key: { referee_uid: sub } }))).Item;
      if (!rel || rel.status !== "pending") { res.status(200).json({ ok: true }); return; }
      if (!emailVerified) { res.status(403).json({ ok: false, error: "Email verification is required." }); return; }
      const owner = await activeReferralOwner(db, rel.code);
      if (!owner || owner.uid !== rel.referrer_uid || owner.uid === sub) {
        res.status(400).json({ ok: false, error: "That referral code is invalid or expired." }); return;
      }
      const count = Number(owner.referralCount || 0);
      const earned = Math.floor((count + 1) / REFERRALS_PER_MONTH);
      const previousEarned = Number(owner.referralMonthsGranted || 0);
      const reward = earned > previousEarned;
      const canSetPlan = reward && (!owner.plan || owner.plan === "free");
      const fields = ["referralCount = :next", "updatedAt = :t"];
      const values = { ":next": count + 1, ":prev": count, ":t": t, ":code": rel.code };
      if (reward) {
        fields.push("referralExpiryAt = :exp", "referralMonthsGranted = :earned");
        values[":exp"] = Math.max(Number(owner.referralExpiryAt) || 0, t) + (earned - previousEarned) * 30 * 86400000;
        values[":earned"] = earned;
      }
      if (canSetPlan) {
        fields.push("#plan = :basic", "planSince = :t");
        values[":basic"] = "basic";
        values[":free"] = "free";
      }
      await db.send(new TransactWriteCommand({ TransactItems: [
        { Update: {
          TableName: REFERRALS_TABLE, Key: { referee_uid: sub },
          UpdateExpression: "SET #status = :qualified, qualifiedAt = :t",
          ConditionExpression: "#status = :pending",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":qualified": "qualified", ":pending": "pending", ":t": t },
        } },
        { Update: {
          TableName: TABLE, Key: { uid: owner.uid },
          UpdateExpression: "SET " + fields.join(", "),
          ConditionExpression: "attribute_not_exists(deletedAt) AND referralCode = :code AND (referralCount = :prev"
            + (count === 0 ? " OR attribute_not_exists(referralCount)" : "") + ")"
            + (canSetPlan ? " AND (attribute_not_exists(#plan) OR #plan = :free)" : ""),
          ExpressionAttributeValues: values,
          ...(canSetPlan ? { ExpressionAttributeNames: { "#plan": "plan" } } : {}),
        } },
      ] }));
      res.status(200).json({ ok: true });
      return;
    }
    res.status(400).json({ ok: false, error: "unknown referral mode" });
  } catch (e) {
    if ((e && e.name === 'ConditionalCheckFailedException')) { res.status(409).json({ ok: false, error: "already referred" }); return; }
    console.error("referral error", e && e.message);
    res.status(500).json({ ok: false, error: "server error" });
  }
}

export default async function handler(req, res) {
  setCors(req, res);
  res.setHeader("Access-Control-Allow-Methods", "POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }

  /* One-time repair: a REAL verified Play token can restore the entitlement
     on the account that paid, without spending again. The token comes from
     Play Console -> Order -> "Copy purchase token". */
  if (req.method === "GET" && req.query && req.query.mode === "repair") {
    const pid = String(req.query.productId || "");
    const tok = String(req.query.token || "");
    const email = String(req.query.email || "").trim().toLowerCase();
    if (!pid || !tok || !email || !email.includes("@")) {
      res.status(400).json({ ok: false, error: "productId, token and email required" });
      return;
    }
    try {
      const verified = await verifyPlayPurchase(pid, tok);
      const got = await cog.send(new AdminGetUserCommand({ UserPoolId: POOL_ID, Username: email }));
      const sub = (got.Attributes || []).find((a) => a.Name === "sub");
      if (!sub) throw new Error("account-not-found");
      const result = await grantVerifiedPlan(sub.Value, email, verified, pid, tok, Date.now());
      res.status(200).json({ ok: true, repaired: true, plan: result.plan, email });
    } catch (e) {
      res.status(200).json({ ok: false, reason: String((e && e.message) || e) });
    }
    return;
  }

  /* Verify a specific purchase token without spending again. The token can
     be copied from Play Console -> Order -> "Copy purchase token". */
  if (req.method === "GET" && req.query && req.query.mode === "verify") {
    const pid = String(req.query.productId || "");
    const tok = String(req.query.token || "");
    try {
      const v = await verifyPlayPurchase(pid, tok);
      res.status(200).json({ ok: true, verified: v });
    } catch (e) {
      res.status(200).json({ ok: false, reason: String((e && e.message) || e) });
    }
    return;
  }

  /* Diagnostic (booleans + error strings ONLY, no secrets): tells the owner
     whether the Play service-account env vars are present and whether Google
     accepts the JWT. Open /api/session?mode=diag in a browser. */
  if (req.method === "GET" && req.query && req.query.mode === "diag") {
    const out = {
      ok: true,
      playConfigured: PLAY_CONFIGURED,
      clientEmail: GOOGLE_CLIENT_EMAIL ? "set" : "missing",
      privateKey: GOOGLE_PRIVATE_KEY ? (GOOGLE_PRIVATE_KEY.indexOf("BEGIN PRIVATE KEY") !== -1 ? "looks-valid" : "set-but-unexpected") : "missing",
      package: PLAY_PACKAGE,
      token: "not-tested",
    };
    try {
      const access = await googleAccessToken("https://www.googleapis.com/auth/androidpublisher");
      out.token = "ok";
      /* A harmless read-only call: 200 = Play Console permissions are good,
         403 = service account needs access to this app. */
      const r = await fetch(
        "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
        + encodeURIComponent(PLAY_PACKAGE) + "/inappproducts",
        { headers: { Authorization: "Bearer " + access } });
      out.catalogApi = r.status;
      if (!r.ok) out.catalogBody = (await r.text()).slice(0, 200);

      /* Dummy token: 404 means the purchase-verification API is reachable
         (good); 403 means the service account lacks purchase access. */
      const r2 = await fetch(
        "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
        + encodeURIComponent(PLAY_PACKAGE)
        + "/purchases/products/lifetime_inapp/tokens/not-a-real-token-0000000000",
        { headers: { Authorization: "Bearer " + access } });
      out.purchasesApi = r2.status;
      if (r2.status === 403) out.purchasesBody = (await r2.text()).slice(0, 200);
    } catch (e) {
      out.token = "fail: " + ((e && e.message) || String(e)).slice(0, 160);
    }
    res.status(200).json(out);
    return;
  }

  if (req.method !== "POST" && req.method !== "DELETE") { res.status(405).json({ ok: false, error: "Method not allowed" }); return; }

  /* Body first — the password reset runs WITHOUT a token (the whole
     point: the user is locked out), so it dispatches before the token
     gate below. */
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
  body = body || {};
  if (req.method === "POST" && body.mode === "cognito-email") { await handleCognitoEmail(req, body, res); return; }
  if (req.method === "POST" && body.mode === "referral-validate") { await validateReferral(body, res); return; }
  if (req.method === "POST" && body.mode === "forgot-send") { await handleForgotSend(body, res); return; }
  if (req.method === "POST" && body.mode === "forgot-verify") { await handleForgotVerify(body, res); return; }
  if (req.method === "POST" && body.mode === "set-password") {
    /* RETIRED, on purpose: this mode used to set any account's password
       with no email check at all — anyone who knew an address could take
       the account over. Already-shipped bundles still call it, so they
       get a clear nudge instead of a silent 404 (and never a hole). */
    res.status(403).json({
      ok: false,
      error: "This reset step was upgraded for security — update the app (or reset your password on the website) to continue.",
    });
    return;
  }

  const authHeader = req.headers.authorization || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!idToken) { res.status(401).json({ ok: false, error: "Missing authorization token" }); return; }

  /* Which identity system is this token from? Cognito first (new app),
     Firebase second (already-installed APKs during the transition). */
  let cognitoPayload = null;
  try {
    cognitoPayload = await verifyCognitoIdToken(idToken);
  } catch {
    cognitoPayload = null;
  }

  let legacyAuth = null;
  let uid = null;
  if (!cognitoPayload) {
    try {
      legacyAuth = await legacyFirebaseAuth();
      const decoded = await legacyAuth.verifyIdToken(idToken);
      uid = decoded.uid;
    } catch {
      res.status(401).json({ ok: false, error: "Invalid or expired token" });
      return;
    }
  }

  /* ── DELETE: permanently delete this user's (legacy Firebase) account ──
     Only ever deletes the uid bound to the presented token. New clients
     delete through the Cognito SDK and never call this; it stays for
     already-installed APKs during the transition. */
  if (req.method === "DELETE") {
    if (!legacyAuth || !uid) { res.status(401).json({ ok: false, error: "Invalid or expired token" }); return; }
    try {
      await legacyAuth.deleteUser(uid);
      /* Also tombstone the ledger row — an old client's delete must not
         leave a visible ghost in the admin panel either. Best-effort. */
      try {
        await docClient().send(new UpdateCommand(userLedgerTombstone(TABLE, uid, Date.now())));
      } catch (e) {
        console.error("legacy ledger cleanup failed:", e && e.name, e && e.message);
      }
      res.status(200).json({ ok: true });
    } catch (e) {
      if (e && e.code === "auth/user-not-found") {
        res.status(200).json({ ok: true });
        return;
      }
      console.error("account delete failed:", e && e.message);
      res.status(500).json({ ok: false, error: "Could not delete account" });
    }
    return;
  }

  /* ── POST ───────────────────────────────────────────────────────────── */

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  const mode = body.mode === "check" ? "check"
    : body.mode === "plan" ? "plan"
    : body.mode === "plan-get" ? "plan-get"
    : body.mode === "billing-verify" ? "billing-verify"
    : body.mode === "integrity-check" ? "integrity-check"
    : body.mode === "cleanup" ? "cleanup"
    : "claim";

  /* cleanup exists only to remove the ledger row OF THE DELETED COGNITO
     ACCOUNT — it needs a Cognito token. Legacy Firebase deletes go through
     the DELETE method below (which now cleans the ledger too). */
  if (mode === "cleanup" && !cognitoPayload) {
    res.status(400).json({ ok: false, error: "cleanup requires a Cognito session" });
    return;
  }

  /* ── Legacy Firebase claim path (old APKs): unchanged behavior ─────── */
  if (!cognitoPayload) {
    if (mode === "billing-verify") {
      res.status(401).json({ ok: false, error: "Play purchases require an up-to-date app." });
      return;
    }
    if (deviceId && !/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) {
      res.status(400).json({ ok: false, error: "Invalid deviceId" });
      return;
    }
    try {
      const user = await legacyAuth.getUser(uid);
      const claims = Object.assign({}, user.customClaims || {});
      if (claims.sessionDevice === deviceId) {
        res.status(200).json({ ok: true, claimed: false });
        return;
      }
      if (deviceId) {
        claims.sessionDevice = deviceId;
        await legacyAuth.setCustomUserClaims(uid, fitClaims(claims));
      }
      res.status(200).json({ ok: true, claimed: !!deviceId });
    } catch (e) {
      console.error("session claim failed:", e && e.message);
      res.status(500).json({ ok: false, error: "Could not claim session" });
    }
    return;
  }

  /* ── Cognito path: the MinuticsUsers DynamoDB row is the registry ──── */
  const sub = cognitoPayload.sub;

  if (req.method === "POST" && String(body.mode || "").startsWith("referral-")) {
    await handleReferral(body, res, sub, cognitoPayload.email_verified === true);
    return;
  }
  const email = typeof cognitoPayload.email === "string" ? cognitoPayload.email : "";
  const now = Date.now();

  if (mode === "claim" && deviceId && !/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) {
    res.status(400).json({ ok: false, error: "Invalid deviceId" });
    return;
  }

  if (!ddbGuard()) {
    if (mode === "cleanup") {
      res.status(503).json({ ok: false, error: "Account ledger cleanup is unavailable." });
      return;
    }
    /* AWS keys not configured yet (admin panel shows its own banner for
       this): answer honestly so the client stops enforcing instead of
       kicking devices or looping. Auth itself is unaffected.
       "why" tells the owner's next "why isn't it saving?" report exactly
       which piece is missing — booleans only, never a secret. */
    res.status(200).json({
      ok: true, device: null, claimed: false, degraded: true,
      why: "missing-aws-env",
      hasKeyId: !!process.env.AWS_ACCESS_KEY_ID,
      hasSecret: !!process.env.AWS_SECRET_ACCESS_KEY,
    });
    return;
  }

  try {
    /* cleanup: this account was just deleted through Cognito (the app's
       Settings → Delete account) — hide its ledger row from the admin
       panel too, so a deleted account can never linger. Only ever the row
       of the sub inside THIS token. Tombstone, not DeleteItem: the
       server key is guaranteed UpdateItem (claim/check/plan use it
       constantly) but may lack dynamodb:DeleteItem — deletion must never
       be blockable by IAM. Purchase receipts stay — sales history. */
    if (mode === "cleanup") {
      try {
        await docClient().send(new UpdateCommand(userLedgerTombstone(TABLE, sub, now)));
      } catch (e) {
        console.error("ledger cleanup failed:", e && e.name, e && e.message);
        res.status(503).json({ ok: false, error: "Could not clear the account ledger." });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    if (mode === "check") {
      const got = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }));
      const item = got.Item || null;
      const effective = await effectiveLedgerPlan(item, sub, now);
      /* Best-effort heartbeat so the admin panel's ledger shows activity. */
      try {
        await docClient().send(new UpdateCommand({
          TableName: TABLE,
          Key: { uid: sub },
          UpdateExpression: "SET lastSeenAt = :t",
          ConditionExpression: "attribute_exists(uid)",
          ExpressionAttributeValues: { ":t": now },
        }));
      } catch { /* heartbeat must never fail the check */ }
      res.status(200).json({
        ok: true,
        device: item && item.deviceId ? item.deviceId : null,
        /* The subscription rides along on every check so a paid plan heals
           (or is restored) within seconds of app open even if the one-shot
           sign-in reconcile was missed. Same expiry enforcement as plan-get. */
        plan: effective.plan,
        planSince: effective.planSince,
      });
      return;
    }

    /* integrity-check: asks Google whether this is a genuine Play install.
       The client refuses to honour a "paid" flag when enforcement is on
       and this verdict fails. Off by default until the owner enables it. */
    if (mode === "integrity-check") {
      if (!PLAY_INTEGRITY_ENFORCE) {
        res.status(200).json({ ok: true, enforce: false });
        return;
      }
      let passed = false;
      try {
        passed = await verifyIntegrityToken(body.integrityToken, body.nonce);
      } catch (e) {
        console.error("integrity check failed:", e && e.message);
      }
      res.status(200).json({ ok: true, enforce: true, passed });
      return;
    }

    /* billing-verify: the ONLY upgrade path. A Play purchase token is
       checked with Google first; a forged "plan":"lifetime" can never
       reach the ledger. Requires a Cognito session (legacy tokens below
       are rejected before this point). */
    if (mode === "billing-verify") {
      if (!PLAY_CONFIGURED) {
        res.status(503).json({ ok: false, error: "Play verification is not configured on the server yet." });
        return;
      }
      let verified;
      try {
        verified = await verifyPlayPurchase(body.productId, body.purchaseToken);
      } catch (e) {
        const reason = ((e && e.message) || "unknown").slice(0, 80);
        console.error("play verification failed:", reason);
        res.status(403).json({ ok: false, error: "VERIFY FAILED — CODE: " + reason + ". If you were charged, contact support with your Play order number." });
        return;
      }
      try {
        const result = await grantVerifiedPlan(sub, email, verified, body.productId, body.purchaseToken, now);
        res.status(200).json({ ok: true, plan: result.plan, planSince: result.planSince, verified: true });
      } catch (e) {
        console.error("verified plan write failed:", e && e.message);
        res.status(200).json({ ok: false, degraded: true, error: "Purchase verified but the ledger is unavailable — it will be restored on next launch." });
      }
      return;
    }

    /* plan-get: the client asks AWS what subscription this account owns —
       the source of truth, so wiping the device's storage can never lose
       a purchase. Read-only; null when the account never bought anything. */
    if (mode === "plan-get") {
      const got = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }));
      const item = got.Item || null;
      const effective = await effectiveLedgerPlan(item, sub, now);
      res.status(200).json({
        ok: true,
        plan: effective.plan,
        planSince: effective.planSince,
        verified: !!(item && item.billingPurchaseToken),
      });
      return;
    }

    /* plan: DOWNGRADE-ONLY (cancellation). Upgrades are never accepted
       from here — see billing-verify above.
       NOTE: "plan" is a DynamoDB RESERVED WORD — it MUST be aliased
       (#plan) in the expression or every write dies with a
       ValidationException that the catch below would swallow as
       "degraded" (that is exactly how purchases silently never saved). */
    if (mode === "plan") {
      /* SECURITY: this mode used to accept ANY client-supplied plan, so a
         single request with plan:"lifetime" granted premium for free and
         even wrote a fake $99 receipt. It is now DOWNGRADE-ONLY. Upgrades
         go exclusively through billing-verify (Google-verified). */
      let plan = typeof body.plan === "string" ? body.plan.toLowerCase() : "free";
      if (plan !== "free") {
        res.status(403).json({ ok: false, error: "Plans can only be activated by a verified Google Play purchase." });
        return;
      }
      const prevRow = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }));
      const prevItem = prevRow.Item || null;
      const prevPlan = prevItem && typeof prevItem.plan === "string" ? prevItem.plan : "";
      const changed = prevPlan !== plan;
      await docClient().send(new UpdateCommand({
        TableName: TABLE,
        Key: { uid: sub },
        UpdateExpression:
          "SET email = :e, #plan = :p, updatedAt = :t" +
          (changed ? ", planSince = :t" : ", planSince = if_not_exists(planSince, :t)") +
          ", #ifn = if_not_exists(#ifn, :t)" +
          " REMOVE billingProductId, billingPurchaseToken, billingExpiryAt, billingOrderId",
        ExpressionAttributeValues: { ":e": email, ":p": plan, ":t": now },
        ExpressionAttributeNames: { "#plan": "plan", "#ifn": "createdAt" },
      }));
      res.status(200).json({
        ok: true,
        plan,
        planSince: changed ? now : (prevItem && prevItem.planSince ? prevItem.planSince : now),
      });
      return;
    }

    /* claim: last login wins — this write IS the claim */
  if (cognitoPayload.email_verified === true) {
      try { await redeemReservedPlan(sub, email, now); }
      catch (error) { console.error("Plan reservation redemption failed:", error.name); }
    }
    const prev = await docClient().send(new GetCommand({ TableName: TABLE, Key: { uid: sub } }));
    const prevDevice = prev.Item && prev.Item.deviceId ? prev.Item.deviceId : "";
    const claimed = !!deviceId && deviceId !== prevDevice;
    const upd = new UpdateCommand({
      TableName: TABLE,
      Key: { uid: sub },
      UpdateExpression:
        "SET email = :e, lastSeenAt = :t, updatedAt = :t, #ifn = if_not_exists(#ifn, :t)" +
        (deviceId ? ", deviceId = :d" : ""),
      ExpressionAttributeValues: Object.assign(
        { ":e": email, ":t": now },
        deviceId ? { ":d": deviceId } : {}
      ),
      ExpressionAttributeNames: { "#ifn": "createdAt" },
    });
    await docClient().send(upd);
    res.status(200).json({ ok: true, device: deviceId || prevDevice || null, claimed });
  } catch (e) {
    console.error("session/dynamo failed:", e && e.message);
    /* Never punish the client for a ledger hiccup — auth still works.
       "why" surfaces the root cause to the caller instead of hiding it
       (error name + truncated message only — never credentials). */
    res.status(200).json({
      ok: true, device: null, claimed: false, degraded: true,
      why: ((e && e.name) || "Error") + ": " + String((e && e.message) || "").slice(0, 160),
      region: process.env.AWS_REGION || "ap-south-1(default)",
    });
  }
}
