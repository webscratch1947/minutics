// Minutics referral system — server-side only.
// DynamoDB: MinuticsReferralCodes (PK code), MinuticsReferrals (PK referee_uid),
// MinuticsUsers (PK uid, existing plan ledger).
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, ConditionalCheckFailedException } from "@aws-sdk/lib-dynamodb";
import crypto from "node:crypto";

const POOL_ID = process.env.COGNITO_POOL_ID || "ap-south-1_QAdugNxC2";
const CLIENT_ID = process.env.COGNITO_CLIENT_ID || "8kq0askdobsj49crut3fg9akf";
const ISS = "https://cognito-idp.ap-south-1.amazonaws.com/" + POOL_ID;
const USERS_TABLE = process.env.MINUTICS_USERS_TABLE || "MinuticsUsers";
const CODES_TABLE = process.env.MINUTICS_REFERRAL_CODES_TABLE || "MinuticsReferralCodes";
const REFERRALS_TABLE = process.env.MINUTICS_REFERRALS_TABLE || "MinuticsReferrals";
const CODE_DIGITS = Number(process.env.REFERRAL_CODE_DIGITS || 8); // user asked "never the same": 8 digits
const REFERRALS_PER_MONTH = 5;

let _jwks = null, _jwksAt = 0;
async function jwkFor(kid) {
  const fresh = !_jwks || Date.now() - _jwksAt > 10 * 60 * 1000;
  if (fresh) {
    const r = await fetch(ISS + "/.well-known/jwks.json");
    if (!r.ok) throw new Error("jwks " + r.status);
    _jwks = (await r.json()).keys || [];
    _jwksAt = Date.now();
  }
  let key = _jwks.find((k) => k.kid === kid);
  if (!key) {
    _jwks = (await (await fetch(ISS + "/.well-known/jwks.json")).json()).keys || [];
    key = _jwks.find((k) => k.kid === kid);
  }
  if (!key) throw new Error("unknown kid");
  return crypto.createPublicKey({ key, format: "jwk" });
}
async function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("malformed");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  if (header.alg !== "RS256" || payload.iss !== ISS || payload.aud !== CLIENT_ID ||
      payload.token_use !== "id" || !payload.exp || Date.now() / 1000 >= payload.exp + 60) throw new Error("invalid token");
  const ok = crypto.verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1], "utf8"),
    await jwkFor(header.kid), Buffer.from(parts[2], "base64url"));
  if (!ok) throw new Error("bad signature");
  return payload.sub;
}

let _ddb = null;
function doc() {
  if (_ddb) return _ddb;
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) return null;
  _ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }));
  return _ddb;
}
const now = () => Date.now();

function makeCode() {
  const lo = Math.pow(10, CODE_DIGITS - 1);
  return String(crypto.randomInt(lo, lo * 10));
}
async function ensureCode(uid, db) {
  const user = (await db.send(new GetCommand({ TableName: USERS_TABLE, Key: { uid } }))).Item || {};
  if (user.referralCode) return user.referralCode;
  for (let i = 0; i < 12; i++) {
    const code = makeCode();
    try {
      await db.send(new PutCommand({
        TableName: CODES_TABLE, Item: { code, uid, createdAt: now() },
        ConditionExpression: "attribute_not_exists(code)",
      }));
      await db.send(new UpdateCommand({
        TableName: USERS_TABLE, Key: { uid },
        UpdateExpression: "SET referralCode = :c, updatedAt = :t",
        ConditionExpression: "attribute_not_exists(referralCode)",
        ExpressionAttributeValues: { ":c": code, ":t": now() },
      }));
      return code;
    } catch (e) {
      if (!(e instanceof ConditionalCheckFailedException)) throw e;
    }
  }
  throw new Error("code generation failed");
}

export default async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "method" }); return; }
  const db = doc();
  if (!db) { res.status(503).json({ error: "server not configured" }); return; }
  let uid;
  try {
    uid = await verifyToken((req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
  } catch (e) { res.status(401).json({ error: "unauthorized" }); return; }

  const mode = (req.body && req.body.mode) || "me";
  try {
    if (mode === "me" || mode === "register") {
      const code = await ensureCode(uid, db);
      const user = (await db.send(new GetCommand({ TableName: USERS_TABLE, Key: { uid } }))).Item || {};
      res.status(200).json({ code, count: Number(user.referralCount || 0), rewarded: Number(user.referralMonthsGranted || 0) });
      return;
    }
    if (mode === "claim") {
      const raw = String((req.body && req.body.code) || "").trim();
      if (!/^\d+$/.test(raw)) { res.status(400).json({ error: "invalid code" }); return; }
      const row = (await db.send(new GetCommand({ TableName: CODES_TABLE, Key: { code: raw } }))).Item;
      if (!row || row.uid === uid) { res.status(400).json({ error: "invalid code" }); return; }
      await db.send(new PutCommand({
        TableName: REFERRALS_TABLE,
        Item: { referee_uid: uid, referrer_uid: row.uid, code: raw, status: "pending", createdAt: now() },
        ConditionExpression: "attribute_not_exists(referee_uid)",
      }));
      res.status(200).json({ ok: true });
      return;
    }
    if (mode === "qualify") {
      // Called by the app only after the referee completes onboarding.
      const rel = (await db.send(new GetCommand({ TableName: REFERRALS_TABLE, Key: { referee_uid: uid } }))).Item;
      if (!rel) { res.status(200).json({ ok: true }); return; }
      if (rel.status === "pending") {
        await db.send(new UpdateCommand({
          TableName: REFERRALS_TABLE, Key: { referee_uid: uid },
          UpdateExpression: "SET #s = :q, qualifiedAt = :t",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: { ":q": "qualified", ":t": now() },
          ConditionExpression: "#s = :p",
        }));
        const bumped = await db.send(new UpdateCommand({
          TableName: USERS_TABLE, Key: { uid: rel.referrer_uid },
          UpdateExpression: "ADD referralCount :one SET updatedAt = :t",
          ExpressionAttributeValues: { ":one": 1, ":t": now() },
          ReturnValues: "ALL_NEW",
        }));
        /* Every 5 qualified referrals grants 1 month of Basic. Server-side
           only; the client never grants plans. */
        const count = Number((bumped.Attributes || {}).referralCount || 0);
        const earned = Math.floor(count / REFERRALS_PER_MONTH);
        const current = Number((bumped.Attributes || {}).referralMonthsGranted || 0);
        if (earned > current) {
          const t = now();
          const user = bumped.Attributes || {};
          const base = Number(user.referralExpiryAt) > t ? Number(user.referralExpiryAt) : t;
          const canSetPlan = !user.plan || user.plan === "free";
          const ue = canSetPlan
            ? "SET #p = :basic, planSince = :t, referralExpiryAt = :exp, referralMonthsGranted = :n, updatedAt = :t"
            : "SET referralExpiryAt = :exp, referralMonthsGranted = :n, updatedAt = :t";
          await db.send(new UpdateCommand({
            TableName: USERS_TABLE, Key: { uid: rel.referrer_uid },
            UpdateExpression: ue,
            ExpressionAttributeNames: { "#p": "plan" },
            ExpressionAttributeValues: {
              ":basic": "basic", ":t": t, ":exp": base + 30 * 24 * 60 * 60 * 1000, ":n": earned,
            },
            ConditionExpression: "referralMonthsGranted <> :n",
          }));
        }
      }
      res.status(200).json({ ok: true });
      return;
    }
    res.status(400).json({ error: "unknown mode" });
  } catch (e) {
    if (e instanceof ConditionalCheckFailedException) { res.status(409).json({ error: "already referred" }); return; }
    console.error("referral error", e);
    res.status(500).json({ error: "server error" });
  }
}
