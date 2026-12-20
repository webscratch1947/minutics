// Admin panel backend — ONE serverless function for everything, because the
// project sits at the Vercel Hobby 12-function budget (two Pi-auth functions
// were folded into /api/pi/auth to free slots for this).
//
//   POST /api/admin { action:"login",  email, password }  → signed session cookie
//   POST /api/admin { action:"logout" }                   → clears the cookie
//   GET  /api/admin?action=state                          → { authed, email }
//   GET  /api/admin?action=data                           → users + purchases from DynamoDB
//
// Security model:
//   - The function only answers on the admin host (404 everywhere else).
//   - Allowed emails come from ADMIN_EMAILS, password from ADMIN_PASSWORD.
//   - Passwords are compared in constant time; failures get a short delay.
//   - Sessions are HMAC-signed cookies (ADMIN_SESSION_SECRET) — stateless,
//     tamper-proof, 10-minute expiry. The secret never leaves the server.

import crypto from "crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { CognitoIdentityProviderClient, ListUsersCommand, AdminDeleteUserCommand } from "@aws-sdk/client-cognito-identity-provider";

import { userLedgerTombstone } from "../lib/user-ledger.js";
import { reservationKey, reservedPlanPrefix, reservedPlans } from "../lib/reserved-plan.js";

const AUDIT_RETENTION_SECONDS = 180 * 24 * 60 * 60;
let auditClient;

async function writeAudit(event) {
  const now = Date.now();
  const item = {
    ...event,
    id: crypto.randomUUID(),
    timestamp: new Date(now).toISOString(),
    expiresAt: Math.floor(now / 1000) + AUDIT_RETENTION_SECONDS,
  };
  console.info(JSON.stringify(item));
  try {
    auditClient ??= DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }));
    await auditClient.send(new PutCommand({
      TableName: process.env.MINUTICS_AUDIT_TABLE || "MinuticsAuditLogs",
      Item: item,
    }));
  } catch (error) {
    console.error("audit write failed", error.name);
  }
}

const ADMIN_HOST = "admin.minutics.com";
const COOKIE_NAME = "lt_admin_session";
const SESSION_TTL_MS = 10 * 60 * 1000;
const REFERRAL_CODES_TABLE = process.env.MINUTICS_REFERRAL_CODES_TABLE || "MinuticsReferralCodes";
const DATA_CAP = 1000; // rows per table the panel will ever load

/* ── small helpers ─────────────────────────────────────────────────── */

function getQuery(req) {
  if (req.query && typeof req.query === "object") return req.query;
  try {
    return Object.fromEntries(new URL(req.url || "/", "http://local").searchParams);
  } catch {
    return {};
  }
}

function getBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  return body && typeof body === "object" ? body : {};
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function safeEqual(a, b) {
  return crypto.timingSafeEqual(sha256Hex(a), sha256Hex(b));
}

function configuredSecret() {
  return process.env.ADMIN_SESSION_SECRET || "";
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/* ── session cookie (HMAC-signed, stateless) ───────────────────────── */

function b64url(str) {
  return Buffer.from(str, "utf8").toString("base64url");
}

function makeToken(email) {
  const secret = configuredSecret();
  const issuedAt = Date.now();
  const payload = b64url(JSON.stringify({ email, issuedAt, exp: issuedAt + SESSION_TTL_MS }));
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + sig;
}

function verifyToken(token) {
  const secret = configuredSecret();
  if (!secret || !token) return null;
  try {
    const parts = String(token).split(".");
    if (parts.length !== 2) return null;
    const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest("base64url");
    const a = Buffer.from(parts[1]);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (!data || !Number.isSafeInteger(data.issuedAt) || data.issuedAt > Date.now()
        || data.exp !== data.issuedAt + SESSION_TTL_MS || data.exp <= Date.now()) return null;
    if (typeof data.email !== "string") return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {}
    }
  }
  return out;
}

function sessionFrom(req) {
  const cookies = parseCookies(req.headers && req.headers.cookie);
  return verifyToken(cookies[COOKIE_NAME]);
}

function setSessionCookie(res, token) {
  const isProd = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    [
      `${COOKIE_NAME}=${token}`,
      "Path=/",
      "HttpOnly",
      isProd ? "Secure" : "",
      "SameSite=Lax",
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ].filter(Boolean).join("; ")
  );
}

function clearSessionCookie(res) {
  const isProd = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    [`${COOKIE_NAME}=`, "Path=/", "HttpOnly", isProd ? "Secure" : "", "SameSite=Lax", "Max-Age=0"]
      .filter(Boolean)
      .join("; ")
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── DynamoDB reads (the ledger tables the admin panel shows) ──────── */

async function scanTable(table, cap) {
  const client = DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" })
  );
  const items = [];
  let startKey;
  do {
    const res = await client.send(
      new ScanCommand({ TableName: table, Limit: 500, ExclusiveStartKey: startKey })
    );
    for (const item of res.Items || []) items.push(item);
    startKey = res.LastEvaluatedKey;
  } while (startKey && items.length < cap);
  return items.slice(0, cap);
}

/* ── Cognito: the authoritative account list ──────────────────────────
   Every account that exists lives in the Cognito user pool; the
   DynamoDB ledger only records logins (device + last seen). The panel
   therefore lists users FROM COGNITO and enriches each row with its
   ledger data, so a signup appears immediately — even before its first
   login claim ever lands. */
const USER_POOL_ID = process.env.COGNITO_POOL_ID || "ap-south-1_QAdugNxC2";

function mapCognitoUser(u) {
  const attrs = u.Attributes || [];
  const attr = (n) => { const hit = attrs.find((a) => a.Name === n); return hit ? hit.Value : ""; };
  const emailAttr = attr("email");
  return {
    sub: attr("sub") || u.Username || "",
    username: u.Username || "",
    email: emailAttr || (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.Username || "") ? u.Username : ""),
    verifiedEmail: attr("email_verified") === "true" && Boolean(emailAttr),
    status: u.UserStatus || "",
    enabled: u.Enabled !== false,
    createdAt: u.UserCreateDate ? new Date(u.UserCreateDate).getTime() : "",
  };
}

async function listCognitoUsers(cap) {
  const client = new CognitoIdentityProviderClient({
    region: process.env.AWS_REGION || "ap-south-1",
  });
  const out = [];
  let token;
  do {
    const res = await client.send(new ListUsersCommand({
      UserPoolId: USER_POOL_ID,
      Limit: 60,
      PaginationToken: token,
    }));
    for (const u of res.Users || []) out.push(mapCognitoUser(u));
    token = res.PaginationToken;
  } while (token && out.length < cap);
  return out.slice(0, cap);
}

/* Cognito account + its login-ledger row → one panel row. Ledger rows that
   match no Cognito account (old pre-Cognito records) are still appended so
   nothing silently disappears. */
function mergeUsers(cognitoUsers, ledger) {
  const byKey = new Map();
  for (const row of ledger || []) {
    if (!row || typeof row !== "object") continue;
    const sub = String(row.sub || row.pk || row.uid || "");
    if (sub) byKey.set("sub:" + sub, row);
  }
  const users = [];
  const matched = new Set();
  const isLinkedSecondary = (row, uid) => Boolean(row.primaryUid &&
    byKey.get("sub:" + row.primaryUid)?.pairedUid === uid);
  for (const c of cognitoUsers || []) {
    const row = byKey.get("sub:" + c.sub) || {};
    /* Ledger rows carry the id as `uid` — match on it too or the SAME
       account shows up twice (once from Cognito, once appended raw). */
    if (row && (row.sub || row.pk || row.uid)) matched.add(row);
    if (isLinkedSecondary(row, c.sub)) continue;
    users.push(Object.assign({}, row, c, {
      sub: c.sub || row.sub || row.pk || row.uid || "",
      email: c.email || row.email || "",
      createdAt: c.createdAt || row.createdAt || row.joinedAt || "",
      lastLoginAt: row.lastLoginAt || row.lastSeen || row.lastLogin || null,
      lastSeenAt: row.lastSeenAt || row.lastLoginAt || null,
    }));
  }
  for (const row of ledger || []) {
    if (matched.has(row)) continue;
    if (isLinkedSecondary(row, row.sub || row.pk || row.uid)) continue;
    users.push(Object.assign({}, row, { sub: row.sub || row.pk || row.uid || "" }));
  }
  const byEmail = new Map();
  const withoutEmail = [];
  const joinedAt = user => new Date(user.createdAt || user.joinedAt || NaN).getTime() || Infinity;
  for (const user of users) {
    const email = String(user.email || "").trim().toLowerCase();
    if (!email) { withoutEmail.push(user); continue; }
    const current = byEmail.get(email);
    if (!current || joinedAt(user) < joinedAt(current) ||
        (joinedAt(user) === joinedAt(current) && user.sub < current.sub)) byEmail.set(email, user);
  }
  const pairCounts = new Map();
  for (const account of cognitoUsers || []) {
    const email = String(account.email || "").trim().toLowerCase();
    if (!email) continue;
    const group = pairCounts.get(email) || [];
    group.push(account);
    pairCounts.set(email, group);
  }
  for (const [email, account] of byEmail) {
    const group = pairCounts.get(email);
    if (isDuplicatePair(group) && group.some(member => member.sub === account.sub)) account.canDeletePair = true;
  }
  return [...byEmail.values(), ...withoutEmail];
}

function isDuplicatePair(group) {
  return group?.length === 2 && group.every(user => user.enabled && user.verifiedEmail) &&
    group[0].username.startsWith("Google_") !== group[1].username.startsWith("Google_");
}

function computeStats(users, purchases) {
  const FREE = new Set(["", "free", "none", "trial"]);
  const active = users.filter(
    (u) => u && u.plan && !FREE.has(String(u.plan).toLowerCase()) &&
      (!u.planStatus || !/expired|cancelled|canceled|inactive|refunded/i.test(String(u.planStatus)))
  ).length;
  const revenueByCurrency = {};
  for (const p of purchases) {
    if (!p || typeof p !== "object") continue;
    const raw = [p.amount, p.price, p.total, p.value].find((v) => typeof v === "number");
    const currency = typeof p.currency === "string" ? p.currency.toUpperCase() : "";
    if (Number.isFinite(raw) && /^[A-Z]{3}$/.test(currency)) {
      revenueByCurrency[currency] = (revenueByCurrency[currency] || 0) + raw;
    }
  }
  return { totalUsers: users.length, activePlans: active, purchases: purchases.length, revenueByCurrency };
}

async function readData() {
  const warnings = [];
  const usersTable = process.env.AWS_TABLE;
  const purchasesTable = process.env.AWS_TABLE_PURCHASES;
  const haveCreds = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);

  if (!haveCreds) warnings.push("AWS keys are not set in the environment yet — showing an empty ledger.");
  if (!usersTable || !purchasesTable) warnings.push("Table names are not configured (AWS_TABLE / AWS_TABLE_PURCHASES).");

  let ledger = [];
  let purchases = [];
  let cognitoUsers = null;
  if (haveCreds && usersTable && purchasesTable) {
    try {
      ledger = await scanTable(usersTable, DATA_CAP);
    } catch (e) {
      warnings.push("Could not read the users table (" + (e && e.name ? e.name : "error") + ").");
    }
    try {
      purchases = await scanTable(purchasesTable, DATA_CAP);
    } catch (e) {
      warnings.push("Could not read the purchases table (" + (e && e.name ? e.name : "error") + ").");
    }
  }
  if (haveCreds) {
    try {
      cognitoUsers = await listCognitoUsers(DATA_CAP);
    } catch (e) {
      warnings.push(
        "Could not list the Cognito accounts (" + (e && e.name ? e.name : "error") +
        ") — the AWS key needs permission to read the user pool (cognito-idp:ListUsers). Showing the login ledger only."
      );
    }
  }

  /* Deleted accounts are tombstoned (uid + deletedAt only) in the users
     table — deletion must never depend on a DeleteItem IAM grant — and
     are filtered HERE so a deleted account can never appear as a user. */
  const liveLedger = (ledger || []).filter((r) => r && !r.deletedAt && !String(r.uid || "").startsWith(reservedPlanPrefix));
  const users = mergeUsers(cognitoUsers, liveLedger);
  return { users, purchases, stats: computeStats(users, purchases), warnings };
}

/* ── handler ───────────────────────────────────────────────────────── */

async function handleAdminReferral(action, body, session, res) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }));
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const now = Date.now();
  try {
    if (action === "referral-list") {
      const codes = [];
      let start;
      do {
        const page = await db.send(new ScanCommand({
          TableName: REFERRAL_CODES_TABLE, ExclusiveStartKey: start,
          FilterExpression: "#kind = :admin AND attribute_not_exists(revokedAt)",
          ExpressionAttributeNames: { "#kind": "kind" },
          ExpressionAttributeValues: { ":admin": "admin" },
        }));
        codes.push(...(page.Items || []));
        start = page.LastEvaluatedKey;
      } while (start);
      codes.sort((a, b) => b.createdAt - a.createdAt);
      return res.status(200).json({ ok: true, codes });
    }
    if (!/^[A-Z0-9]{4,24}$/.test(code)) return res.status(400).json({ ok: false, error: "Invalid code." });
    await db.send(new UpdateCommand({
      TableName: REFERRAL_CODES_TABLE, Key: { code },
      UpdateExpression: "SET revokedAt = :now",
      ConditionExpression: "#kind = :admin AND attribute_not_exists(revokedAt)",
      ExpressionAttributeNames: { "#kind": "kind" },
      ExpressionAttributeValues: { ":admin": "admin", ":now": now },
    }));
    await writeAudit({ event: "ADMIN_REFERRAL_REVOKE", adminEmail: session.email, code });
    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      return res.status(409).json({ ok: false, error: "The code already exists or is unavailable." });
    }
    console.error("admin referral action failed", error.name);
    return res.status(503).json({ ok: false, error: "Could not access referral codes." });
  }
}

export default async function handler(req, res) {
  const host = String((req.headers && req.headers.host) || "").toLowerCase();
  if (host !== ADMIN_HOST) {
    res.status(404).json({ ok: false, error: "Not found" });
    return;
  }

  const query = getQuery(req);
  res.setHeader("Cache-Control", "no-store");

  /* POST — login / logout */
  if (req.method === "POST") {
    const body = getBody(req);
    const action = body.action || query.action;

    if (action === "logout") {
      clearSessionCookie(res);
      res.status(200).json({ ok: true });
      return;
    }

    if (action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const emails = adminEmails();
      const configured = process.env.ADMIN_PASSWORD && configuredSecret() && emails.length > 0;

      const emailOk = email !== "" && emails.includes(email);
      const passwordOk =
        process.env.ADMIN_PASSWORD && password.length > 0 && safeEqual(password, process.env.ADMIN_PASSWORD);

      await writeAudit({
        event: "ADMIN_LOGIN_ATTEMPT",
        status: configured && emailOk && passwordOk ? "SUCCESS" : "FAILURE",
        email: emailOk ? email : "",
        ip: (req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "",
        userAgent: (req.headers && req.headers["user-agent"]) || "",
      });

      if (!configured) {
        res.status(503).json({ ok: false, error: "Admin login is not configured on the server yet." });
        return;
      }
      if (!emailOk || !passwordOk) {
        await sleep(350); // blunt the speed of guessing
        res.status(401).json({ ok: false, error: "Wrong email or password." });
        return;
      }
      const token = makeToken(email);
      setSessionCookie(res, token);
      res.status(200).json({ ok: true, email, expiresAt: verifyToken(token).exp, serverNow: Date.now() });
      return;
    }

    if (["referral-list", "referral-delete"].includes(action)) {
      const session = sessionFrom(req);
      if (!session) return res.status(401).json({ ok: false, error: "Session expired." });
      return handleAdminReferral(action, body, session, res);
    }

    /* POST — give a subscription to an account (admin session required).
       UpdateItem only, never Put: the device claim, email and history stay
       untouched; an account that has never touched the ledger yet just gets
       its row created. The plan starts now (planSince = now), so the normal
       expiry math applies, and the person's app picks it up on its next
       check-in because the server plan always wins over a stale local one. */
    if (action === "give-minu-points") {
      const session = sessionFrom(req);
      if (!session) return res.status(401).json({ ok: false, error: "Session expired." });
      const uid = String(body.uid || "");
      const points = Number(body.points);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(uid) || !Number.isInteger(points) || points === 0 || Math.abs(points) > 10000) {
        return res.status(400).json({ ok: false, error: "Choose an account and enter a nonzero adjustment between −10,000 and 10,000 points." });
      }
      const table = process.env.AWS_TABLE;
      if (!table) return res.status(503).json({ ok: false, error: "AWS is not configured." });
      try {
        const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }));
        await client.send(new UpdateCommand({
          TableName: table, Key: { uid },
          UpdateExpression: "ADD minuGrantedPoints :points",
          ConditionExpression: "attribute_exists(uid)",
          ExpressionAttributeValues: { ":points": points },
        }));
        await writeAudit({ event: "ADMIN_GIVE_MINU_POINTS", adminEmail: session.email, uid, points });
        return res.status(200).json({ ok: true });
      } catch (error) {
        return res.status(503).json({ ok: false, error: "Could not grant Minu points." });
      }
    }
    if (action === "reserve-plan") {
      const session = sessionFrom(req);
      if (!session) return res.status(401).json({ ok: false, error: "Not signed in" });
      const uid = reservationKey(body.email);
      const plan = body.plan;
      if (!uid || !reservedPlans.includes(plan)) return res.status(400).json({ ok: false, error: "Enter a valid email and select a plan." });
      const table = process.env.MINUTICS_USERS_TABLE || process.env.AWS_TABLE || "MinuticsUsers";
      try {
        const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }));
        await db.send(new PutCommand({
          TableName: table, Item: { uid, reservedPlan: plan, reservedAt: Date.now() },
          ConditionExpression: "attribute_not_exists(uid)",
        }));
        await writeAudit({ event: "ADMIN_RESERVE_PLAN", adminEmail: session.email, uid, plan });
        return res.status(200).json({ ok: true });
      } catch (error) {
        if (error.name === "ConditionalCheckFailedException") {
          return res.status(409).json({ ok: false, error: "A plan has already been reserved for this email." });
        }
        console.error("Plan reservation failed:", error.name);
        return res.status(503).json({ ok: false, error: "Could not reserve the plan." });
      }
    }
    if (action === "give-plan" || action === "remove-plan") {
      const session = sessionFrom(req);
      if (!session) {
        res.status(401).json({ ok: false, error: "Not signed in" });
        return;
      }
      const uid = String(body.uid || "").trim();
      const removing = action === "remove-plan";
      const plan = removing ? "free" : String(body.plan || "").trim().toLowerCase();
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(uid)) {
        res.status(400).json({ ok: false, error: "Pick an account to give a subscription to." });
        return;
      }
      if (!removing && !["basic", "yearly", "lifetime"].includes(plan)) {
        res.status(400).json({ ok: false, error: "Unknown subscription — pick Basic, 1 Year or Lifetime." });
        return;
      }
      const usersTable = process.env.AWS_TABLE;
      const haveCreds = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
      if (!haveCreds || !usersTable) {
        res.status(503).json({ ok: false, error: "AWS is not configured on the server yet." });
        return;
      }
      try {
        const client = DynamoDBDocumentClient.from(
          new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" })
        );
        const now = Date.now();
        await client.send(new UpdateCommand({
          TableName: usersTable,
          Key: { uid },
          // `plan` is a DynamoDB reserved word → always aliased (#p).
          UpdateExpression: "SET #p = :plan, planSince = :t, updatedAt = :t, email = if_not_exists(email, :e)" +
            (removing ? " REMOVE planStatus, reservedPlanExpiresAt" : " REMOVE reservedPlanExpiresAt"),
          ConditionExpression: "attribute_not_exists(primaryUid) AND attribute_not_exists(deletedAt)" +
            (removing ? " AND #p IN (:basic, :yearly, :lifetime, :pro) AND (attribute_not_exists(billingPurchaseToken) OR billingPurchaseToken = :empty)" : ""),
          ExpressionAttributeNames: { "#p": "plan" },
          ExpressionAttributeValues: { ":plan": plan, ":t": now, ":e": email,
            ...(removing ? { ":basic": "basic", ":yearly": "yearly", ":lifetime": "lifetime", ":pro": "pro", ":empty": "" } : {}) },
        }));
        await writeAudit({ event: removing ? "ADMIN_REMOVE_PLAN" : "ADMIN_GIVE_PLAN", adminEmail: session.email, uid, plan });
        res.status(200).json({ ok: true, uid, plan, planSince: now });
      } catch (e) {
        if (e?.name === "ConditionalCheckFailedException") {
          return res.status(409).json({ ok: false, error: removing ? "This account has no removable plan or its plan is managed by Google Play." : "Refresh Admin and select the current account." });
        }
        console.error("give-plan failed:", e && e.name, e && e.message);
        res.status(500).json({
          ok: false,
          error: "Could not write the subscription (" + (e && e.name ? e.name : "error") + ").",
        });
      }
      return;
    }

    /* POST — delete an account completely (admin session required):
       the sign-in account AND its ledger row. UserNotFoundException is a
       success — that's the ghost case (sign-in already deleted outside
       the app, only the ledger row left). Purchase receipts stay: they
       are sales history. */
    if (action === "delete-account-pair") {
      const session = sessionFrom(req);
      if (!session) return res.status(401).json({ ok: false, error: "Not signed in" });
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || body.confirmation !== email || !process.env.AWS_TABLE) {
        return res.status(400).json({ ok: false, error: "Confirm the email address before deleting both accounts." });
      }
      const region = process.env.AWS_REGION || "ap-south-1";
      const pool = new CognitoIdentityProviderClient({ region });
      const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
      const deleted = [];
      try {
        const accounts = (await listCognitoUsers(Infinity)).filter(user => user.email.trim().toLowerCase() === email);
        if (!isDuplicatePair(accounts) || !accounts.some(user => user.sub === body.uid)) {
          return res.status(409).json({ ok: false, error: "The duplicate pair changed. Refresh Admin first." });
        }
        const [main, duplicate] = accounts.sort((a, b) => a.createdAt - b.createdAt);
        for (const account of [duplicate, main]) {
          await pool.send(new AdminDeleteUserCommand({ UserPoolId: USER_POOL_ID, Username: account.username }));
          deleted.push(account);
        }
        const deletedAt = Date.now();
        await db.send(new TransactWriteCommand({ TransactItems: [
          { Update: userLedgerTombstone(process.env.AWS_TABLE, duplicate.sub, deletedAt, true, main.sub) },
          { Update: userLedgerTombstone(process.env.AWS_TABLE, main.sub, deletedAt, true, duplicate.sub) },
        ] }));
        for (const account of deleted) {
          await writeAudit({ event: "ADMIN_USER_TOMBSTONE", status: "SUCCESS", adminEmail: session.email, uid: account.sub });
        }
        return res.status(200).json({ ok: true });
      } catch (error) {
        console.error("delete-account-pair failed", error.name, deleted.length);
        await Promise.allSettled(deleted.map(account => db.send(new UpdateCommand(
          userLedgerTombstone(process.env.AWS_TABLE, account.sub, Date.now(), true,
            deleted.find(other => other !== account)?.sub),
        ))));
        return res.status(502).json({ ok: false, error: deleted.length
          ? "Deletion partially completed. Refresh Admin and check the remaining account before retrying."
          : "Could not delete the accounts." });
      }
    }
    if (action === "delete-account") {
      const session = sessionFrom(req);
      if (!session) {
        res.status(401).json({ ok: false, error: "Not signed in" });
        return;
      }
      const uid = String(body.uid || "").trim();
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(uid)) {
        res.status(400).json({ ok: false, error: "Pick a valid account." });
        return;
      }
      const usersTable = process.env.AWS_TABLE;
      const haveCreds = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
      if (!haveCreds || !usersTable) {
        res.status(503).json({ ok: false, error: "AWS is not configured on the server yet." });
        return;
      }
      try {
        const cog = new CognitoIdentityProviderClient({ region: process.env.AWS_REGION || "ap-south-1" });
        await cog.send(new AdminDeleteUserCommand({ UserPoolId: USER_POOL_ID, Username: uid }));
      } catch (e) {
        const name = (e && (e.name || e.Code)) || "";
        if (name !== "UserNotFoundException") {
          console.error("delete-account: cognito delete failed:", name, e && e.message);
          await writeAudit({ event: "ADMIN_USER_TOMBSTONE", status: "FAILURE", stage: "identity", adminEmail: session.email, uid });
          res.status(502).json({ ok: false, error: "Could not delete the sign-in account. Try again." });
          return;
        }
      }
      try {
        const client = DynamoDBDocumentClient.from(
          new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" })
        );
        /* Tombstone instead of DeleteItem: UpdateItem is the exact
           permission the server key already runs constantly (claim /
           plan / heartbeat), so deletion can never be blocked by IAM.
           readData() hides deletedAt rows immediately. */
        await client.send(new UpdateCommand(userLedgerTombstone(usersTable, uid, Date.now(), true)));
      } catch (e) {
        console.error("delete-account: ledger clear failed:", e && e.name, e && e.message);
        await writeAudit({ event: "ADMIN_USER_TOMBSTONE", status: "PARTIAL", stage: "ledger", adminEmail: session.email, uid });
        res.status(500).json({ ok: false, error: "Could not clear the user row (" + (e && e.name ? e.name : "error") + ")." });
        return;
      }
      await writeAudit({
        event: "ADMIN_USER_TOMBSTONE",
        status: "SUCCESS",
        adminEmail: session.email,
        uid,
      });
      res.status(200).json({ ok: true, uid });
      return;
    }

    res.status(400).json({ ok: false, error: "Unknown action" });
    return;
  }

  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  /* GET — session state (no auth required; never leaks anything) */
  if (query.action === "state") {
    const session = sessionFrom(req);
    res.status(200).json({ ok: true, authed: Boolean(session), email: session?.email ?? null,
      expiresAt: session?.exp ?? null, serverNow: Date.now() });
    return;
  }

  /* GET — the ledger (auth required) */
  const session = sessionFrom(req);
  if (!session) {
    res.status(401).json({ ok: false, error: "Not signed in" });
    return;
  }

  try {
    const data = await readData();
    res.status(200).json({ ok: true, email: session.email, generatedAt: new Date().toISOString(), ...data });
  } catch (e) {
    console.error("admin data failed:", e && e.message);
    res.status(500).json({ ok: false, error: "Could not read the ledger" });
  }
}
