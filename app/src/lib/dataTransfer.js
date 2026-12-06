import { isPro } from "./settings.js";

var PLAN_KEYS = ["lt_plan_v1", "lt_plan_since_v1", "lt_plan_grace_v1", "lt_downgrade_at_v1"];
/* Identity data never travels in a file: name (and email — which only ever
   lives in Firebase auth) come from login/register on the target device. */
var IDENTITY_KEYS = ["lifetime_profile"];
var FREE_ACTIVITY_LIMIT = 5;
var FREE_STARRED_LIMIT = 3;

function isSessionKey(k) {
  return k === "lt_active_uid" || k === "lt_last_uid" || k === "lt_device_id_v1"
    || k === "lt_fcm_token" || k === "lt_review_demo_v1" || k.indexOf("lt_demo") === 0
    || k.indexOf("lt_early_access_demo") === 0 || k.indexOf("lt_ns_") === 0
    || k.indexOf("firebase:") === 0 || k.indexOf("CognitoIdentityServiceProvider.") === 0;
}
function isPlanKey(k) {
  return PLAN_KEYS.indexOf(k) !== -1;
}
function isIdentityKey(k) {
  return IDENTITY_KEYS.indexOf(k) !== -1;
}
function parseJson(str) {
  try { return JSON.parse(str); } catch (e) { return null; }
}
function nonEmptyStored(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return v !== null && v !== undefined && v !== "" && v !== false;
}
function canTransfer(k) {
  return (k.startsWith("lt_") || k.startsWith("lifetime_"))
    && !isSessionKey(k) && !isPlanKey(k) && !isIdentityKey(k);
}

function activeOwner() {
  return window.LTAuth?.currentUser()?.uid || "";
}

function backupOwner(backup) {
  if (backup.version === 2 || backup.version === 3) return backup.owner;
  // Version 1 exported the signed-in account's last UID among its live
  // keys. Snapshot names identify parked accounts, never the live data.
  if (backup.version === 1) return backup.data.lt_last_uid;
  return null;
}

/* ── Export ────────────────────────────────────────────────────────────── */
export function buildBackup() {
  var owner = activeOwner();
  var bridge = window.AndroidBridge;
  var doomScroll;
  if (owner && typeof bridge?.exportDoomScrollHistory === "function") {
    doomScroll = parseJson(bridge.exportDoomScrollHistory(owner));
    if (!doomScroll) throw new Error("Could not read your Doom Scroll history. Sign in again and retry.");
  }
  var data = {};
  for (var i = 0; i < localStorage.length; i++) {
    var k = localStorage.key(i);
    if (!k || !canTransfer(k)) continue;
    data[k] = localStorage.getItem(k);
  }
  return {
    app: "minutics",
    kind: "minutics-backup",
    version: doomScroll ? 3 : 2,
    owner: owner,
    exportedAt: new Date().toISOString(),
    data: data,
    ...(doomScroll ? { doomScroll } : {}),
  };
}

/* ── Premium-content scan (plan-independent — the anti-bypass layer) ───── */
export function scanPremiumFeatures(data) {
  var found = [];

  var db = parseJson(data["lifetime_local_db_v1"]);
  if (db && Array.isArray(db.activities)) {
    var active = db.activities.filter(function (a) {
      return a && !a.archived && !a.isDefault;
    }).length;
    if (active > FREE_ACTIVITY_LIMIT) found.push("more than 5 activities");
  }

  if (nonEmptyStored(parseJson(data["lt_budget_tracker_v1"]))) found.push("Budget Tracker");
  if (nonEmptyStored(parseJson(data["lt_emi_history_v1"]))) found.push("EMI history");
  if (nonEmptyStored(parseJson(data["lt_compound_history_v1"]))) found.push("Compound history");
  if (nonEmptyStored(parseJson(data["lt_opp_history_v1"]))) found.push("Opportunity history");
  if (nonEmptyStored(parseJson(data["lt_itemcost_history_v1"]))) found.push("Item cost history");

  var tasks = parseJson(data["lt_tasks_v1"]);
  if (Array.isArray(tasks)) {
    var starred = tasks.filter(function (t) { return t && t.starred; }).length;
    if (starred > FREE_STARRED_LIMIT) found.push("more than 3 starred tasks");
  }

  var tg = parseJson(data["lifetime_telegram_settings_v1"]);
  if (tg && tg.telegramBotToken && tg.telegramChatId) found.push("Telegram daily reports");

  return found;
}

/* ── Import ────────────────────────────────────────────────────────────── */
function applyData(data) {
  var nativeKeys = window.LT_NATIVE_KEYS || {};
  var bridge = window.AndroidBridge;
  var canNative = !!(bridge && typeof bridge.savePersistent === "function");

  /* 1. Remove every live app key (same reservation rules as Reset:
        keep session, plan, identity, and lt_ns_* snapshots on this device). */
  var toRemove = [];
  for (var i = 0; i < localStorage.length; i++) {
    var k = localStorage.key(i);
    if (!k || !canTransfer(k)) continue;
    toRemove.push(k);
  }
  for (var r = 0; r < toRemove.length; r++) {
    var rk = toRemove[r];
    try { localStorage.removeItem(rk); } catch (e) {}
    /* Native mirror prefers its own copy on read — write "" (readJson
       treats empty as missing) for keys the file won't refill. */
    if (canNative && nativeKeys[rk]) {
      try { bridge.savePersistent(rk, ""); } catch (e) {}
    }
  }

  /* 2. Write the file's keys, exact strings. */
  var written = 0;
  Object.keys(data).forEach(function (k) {
    var v = data[k];
    if (!canTransfer(k)) return;
    if (v === null || v === undefined) return;
    if (typeof v !== "string") { try { v = JSON.stringify(v); } catch (e) { return; } }
    try { localStorage.setItem(k, v); written++; } catch (e) { return; }
    if (canNative && nativeKeys[k]) {
      try { bridge.savePersistent(k, v); } catch (e) {}
    }
  });

  return written;
}

export function loadDataFile(file, confirmTransfer) {
  var owner = activeOwner();
  return file.text().then(function (text) {
    var parsed = null;
    try { parsed = JSON.parse(text); } catch (e) { return null; }
    if (!parsed || parsed.app !== "minutics" || parsed.kind !== "minutics-backup"
        || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
      return null;
    }
    return parsed;
  }).then(async function (backup) {
    if (!backup) {
      return { ok: false, message: "This is not a valid Minutics backup file." };
    }
    if (!owner || owner !== activeOwner()) {
      return { ok: false, message: "Sign in to Minutics and try loading the backup again." };
    }
    if (backup.version !== 1 && backup.version !== 2 && backup.version !== 3) {
      return { ok: false, message: "This backup format is unsupported. Update Minutics and try again." };
    }
    var transfer = backupOwner(backup) !== owner;
    var data = Object.fromEntries(Object.entries(backup.data).filter(function ([key, value]) {
      return canTransfer(key) && value != null && (!transfer || key !== "lifetime_telegram_settings_v1");
    }));
    var hasDoomHistory = backup.version === 3 && backup.doomScroll
      && typeof backup.doomScroll === "object" && !Array.isArray(backup.doomScroll)
      && Object.keys(backup.doomScroll).length > 0;
    if (Object.keys(data).length === 0 && !hasDoomHistory) {
      return { ok: false, message: "This backup contains no data that can be restored." };
    }
    /* Scan BEFORE the plan gate so a bypassed UI still hits the
       premium-data rejection with its exact message. */
    var premium = scanPremiumFeatures(data);
    if (!isPro()) {
      if (premium.length) {
        return {
          ok: false,
          message: "This data has premium feature data (" + premium.join(", ")
            + "). You will need to purchase a plan to load this data."
        };
      }
      return { ok: false, message: "This feature is only available for the 1 Year Plan." };
    }
    if (transfer && (typeof confirmTransfer !== "function" || !await confirmTransfer())) {
      return { ok: false, cancelled: true };
    }
    if (owner !== activeOwner() || !isPro()) {
      return { ok: false, message: "Your account or plan changed while the backup was open. Try loading it again." };
    }
    try {
      if (Object.keys(data).length > 0) applyData(data);
    } catch (e) {
      return { ok: false, message: "Could not load data: " + ((e && e.message) || e) };
    }
    if (hasDoomHistory) {
      var doomRestored = false;
      try {
        doomRestored = window.AndroidBridge?.importDoomScrollHistory?.(owner, JSON.stringify(backup.doomScroll)) === true;
      } catch (e) {}
      if (!doomRestored) {
        return {
          ok: Object.keys(data).length > 0,
          message: Object.keys(data).length > 0
            ? "App data loaded, but Doom Scroll history could not be restored. Try this file again in the latest Android build."
            : "Doom Scroll history could not be restored. Try this file again in the latest Android build."
        };
      }
    }
    var message = hasDoomHistory
      ? "Data loaded successfully, including Doom Scroll history."
      : backup.version < 3 && typeof window.AndroidBridge?.importDoomScrollHistory === "function"
        ? "App data loaded. This older backup did not include Doom Scroll history."
        : "Data loaded successfully.";
    return { ok: true, message: message };
  }).catch(function () {
    return { ok: false, message: "Could not read the selected file." };
  });
}
