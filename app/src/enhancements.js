/* The app's DEFAULT emoji data (Home.js LTEmojiPicker) — the routine
   emoji bar must be this same full set with the same categories/recents,
   never a short hand-picked list. (Tasks deliberately have no emoji.) */
import { LT_EMOJIS, LT_EMOJI_KEYWORDS, EMOJI_CATEGORIES } from "./screens/Home.js";
import { getStore } from "./lib/storage.js";
import { getMessaging, getToken } from "firebase/messaging";
import { getApps } from "firebase/app";
import { ltAlert, ltAsk } from "./ui_dialog.js";

(function () {
  "use strict";

  /* ── Startup loading screen ────────────────────────────────────────────
     Branded from the FIRST frame: the coded Minutics emblem animation
     (traced 1:1 from the real logo), static markup in index.html — it
     paints at HTML PARSE, before this bundle evaluates, and the CSS
     animation runs straight from that first frame. There is deliberately
     NO audio and nothing may pause, gate or restart it: on every launch
     or refresh the logo animation appears instantly and plays exactly
     once. This module only ADOPTS the element: dismissal + escape
     hatches. */
  (function showStartupSplash() {
    var HARD_MS = 5000;  /* absolute escape hatch */
    var END_MS  = 3900;  /* full coded animation: wordmark ends ~3.32s, sheen ~3.65s; backstop just after. */

    /* ── Review preview (?onboarding=new on localhost) ──────────────────
       The owner reviews the wizard directly: no emblem/boot splash may
       ever sit on top of it (that stack read as a "random loading
       animation" that "plays 2 times"). Remove the coded splash outright
       and never adopt/create one here. */
    if (window.__ltOnbPreview) {
      try {
        var pSplash = document.getElementById("lt-startup-splash");
        if (pSplash && pSplash.parentNode) pSplash.parentNode.removeChild(pSplash);
      } catch (e) {}
      return;
    }

    /* The splash is already self-dismissing via the inline script in
       index.html (timers run from first paint, not from bundle load). Do
       not re-adopt or re-time it here, or the animation appears to start
       late. */
    if (typeof window.__ltSplashDismiss === "function") return;

    /* ADOPT the coded splash index.html already rendered. Stale cached
       HTML can carry an older splash (the video splash, or the previous
       audio-carrying build): anything that isn't the current coded
       animation is replaced outright so exactly one splash type is ever
       on screen — and never with audio. */
    var splash = document.getElementById("lt-startup-splash");
    if (splash) {
      try {
        var staleAudio = document.getElementById("lt-startup-splash-audio");
        if (staleAudio && staleAudio.parentNode) staleAudio.parentNode.removeChild(staleAudio);
        if (!splash.querySelector || !splash.querySelector("#lt-startup-splash-anim")) {
          splash.parentNode.removeChild(splash);
          splash = null;
        }
      } catch (e) { splash = null; }
    }
    if (!splash) {
      splash = document.createElement("div");
      splash.id = "lt-startup-splash";
      splash.setAttribute("aria-hidden", "true");
      /* The full animation markup ships ONLY in index.html; this path fires
         only for stale HTML / tests — a quiet branded card beats a bare
         colour while it shows. */
      var fb = document.createElement("div");
      fb.style.cssText = "font:700 34px/1 Inter,system-ui,sans-serif;letter-spacing:.3em;color:#012553;";
      fb.textContent = "MINUTICS";
      splash.appendChild(fb);
    }
    splash.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;background:#FDFBF7;" +
      "display:flex;align-items:center;justify-content:center;" +
      "transition:opacity .5s ease;opacity:1;pointer-events:none;overflow:hidden;";
    if (!splash.parentNode) (document.body || document.documentElement).appendChild(splash);

    var dismissed = false;
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      splash.style.opacity = "0";
      setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
      }, 550);
    }
    window.__ltSplashDismiss = dismiss;

    /* The CSS animation runs from the first painted frame, so the splash is
       "playing" the moment it exists — auth's fast-path dropGate treats this
       exactly like the old video's 'playing' event: it only force-releases a
       splash that never started. */
    window.__ltSplashPlaying = true;

    /* Natural-end release + hard backstop — both count from adoption since
       there is nothing else to synchronise with. */
    setTimeout(dismiss, END_MS);
    setTimeout(dismiss, HARD_MS);

    /* (splash audio removed for good: nothing may pause, gate or restart
       the animation — it runs once, straight from the first frame) */


  })();

  /* ── Storage keys ──────────────────────────────────────────────────────── */
  var BUDGET_KEY    = "lt_budget_tracker_v1";
  var EMI_KEY       = "lt_emi_history_v1";
  var COMPOUND_KEY  = "lt_compound_history_v1";
  var OPP_KEY        = "lt_opp_history_v1";
  var ITEMCOST_KEY   = "lt_itemcost_history_v1";
  var WASTE_BUDGET_KEY = "lt_waste_budget_v1";   /* { minutes: 45 } */
  var FOCUS_STATE_KEY  = "lt_focus_state_v1";     /* { endsAt, running } */
  var TASKS_KEY         = "lt_tasks_v1";
  var ROUTINE_KEY        = "lt_routine_items_v1";    /* array of {id,name,time,endTime} */
  var ROUTINE_DONE_KEY   = "lt_routine_done_v1";      /* { date:"YYYY-MM-DD", ids:{id:true} } — resets when date changes */
  var CATLOG_KEY        = "lt_category_log_v1";
  var TIMEVALUE_KEY     = "lt_time_value_v1";
  var STREAK_KEY        = "lt_selfdev_streak_v1";   /* { lastDate, count, badgeEarned } */
  var NUDGE_KEY         = "lt_idle_nudge_v3";       /* { noActivitySince, lastNudge } */
  var RUNNING_TIMER_KEY = "lt_running_timer_start_v1";
  var NATIVE_DB_KEY      = "lifetime_local_db_v1";
  var CURRENCY_KEY      = "lt_currency_v1";         /* { code: "INR"|"USD"|"EUR"|"GBP" } */
  var PLAN_KEY           = "lt_plan_v1";             /* "free" | "basic" | "yearly" | "lifetime" */
  var PLAN_SINCE_KEY     = "lt_plan_since_v1";       /* timestamp when current plan was activated — for expiry checks */
  var PLAN_GRACE_KEY     = "lt_plan_grace_v1";       /* timestamp when expiry grace period started — 1-day window before auto-unstar */
  var GOAL_TYPE_KEY      = "lt_goal_type_v1";        /* { type: "retirement"|"age"|"fire"|"milestone", milestoneLabel: "..." } */
  var PROFILE_KEY        = "lifetime_profile";       /* { name, dob, lifespanYears } — set during onboarding */
  var JARS_KEY           = "lt_6jars_v2";            /* 6-jar money management system config */
  var JARS_SALARY_KEY    = "lt_6jars_salary_v1";      /* 6-jar's own independent monthly salary — no longer tied to Time Value Calculator */

  /* ── Currency config ────────────────────────────────────────────────────── */
  var CURRENCIES = [
    { code: "INR", symbol: "Rs.",  label: "Indian Rupee",          locale: "en-IN", flag: "\uD83C\uDDEE\uD83C\uDDF3" },
    { code: "USD", symbol: "$",      label: "US Dollar",             locale: "en-US", flag: "\uD83C\uDDFA\uD83C\uDDF8" },
    { code: "EUR", symbol: "\u20AC", label: "Euro",                  locale: "de-DE", flag: "\uD83C\uDDEA\uD83C\uDDFA" },
    { code: "GBP", symbol: "\u00A3", label: "British Pound",         locale: "en-GB", flag: "\uD83C\uDDEC\uD83C\uDDE7" },
    { code: "JPY", symbol: "\u00A5", label: "Japanese Yen",          locale: "ja-JP", flag: "\uD83C\uDDEF\uD83C\uDDF5" },
    { code: "CNY", symbol: "\u00A5", label: "Chinese Yuan",          locale: "zh-CN", flag: "\uD83C\uDDE8\uD83C\uDDF3" },
    { code: "AED", symbol: "\u062F.\u0625", label: "UAE Dirham",     locale: "ar-AE", flag: "\uD83C\uDDE6\uD83C\uDDEA" },
    { code: "SAR", symbol: "\u0631.\u0633", label: "Saudi Riyal",    locale: "ar-SA", flag: "\uD83C\uDDF8\uD83C\uDDE6" },
    { code: "AUD", symbol: "A$",     label: "Australian Dollar",     locale: "en-AU", flag: "\uD83C\uDDE6\uD83C\uDDFA" },
    { code: "CAD", symbol: "C$",     label: "Canadian Dollar",       locale: "en-CA", flag: "\uD83C\uDDE8\uD83C\uDDE6" },
    { code: "SGD", symbol: "S$",     label: "Singapore Dollar",      locale: "en-SG", flag: "\uD83C\uDDF8\uD83C\uDDEC" },
    { code: "CHF", symbol: "Fr",     label: "Swiss Franc",           locale: "de-CH", flag: "\uD83C\uDDE8\uD83C\uDDED" },
    { code: "HKD", symbol: "HK$",    label: "Hong Kong Dollar",      locale: "en-HK", flag: "\uD83C\uDDED\uD83C\uDDF0" },
    { code: "NZD", symbol: "NZ$",    label: "New Zealand Dollar",    locale: "en-NZ", flag: "\uD83C\uDDF3\uD83C\uDDFF" },
    { code: "MYR", symbol: "RM",     label: "Malaysian Ringgit",     locale: "ms-MY", flag: "\uD83C\uDDF2\uD83C\uDDFE" },
    { code: "IDR", symbol: "Rp",     label: "Indonesian Rupiah",     locale: "id-ID", flag: "\uD83C\uDDEE\uD83C\uDDE9" },
    { code: "PHP", symbol: "\u20B1", label: "Philippine Peso",       locale: "en-PH", flag: "\uD83C\uDDF5\uD83C\uDDED" },
    { code: "THB", symbol: "\u0E3F", label: "Thai Baht",             locale: "th-TH", flag: "\uD83C\uDDF9\uD83C\uDDED" },
    { code: "KRW", symbol: "\u20A9", label: "South Korean Won",      locale: "ko-KR", flag: "\uD83C\uDDF0\uD83C\uDDF7" },
    { code: "TRY", symbol: "\u20BA", label: "Turkish Lira",          locale: "tr-TR", flag: "\uD83C\uDDF9\uD83C\uDDF7" },
    { code: "BRL", symbol: "R$",     label: "Brazilian Real",        locale: "pt-BR", flag: "\uD83C\uDDE7\uD83C\uDDF7" },
    { code: "MXN", symbol: "MX$",    label: "Mexican Peso",          locale: "es-MX", flag: "\uD83C\uDDF2\uD83C\uDDFD" },
    { code: "ZAR", symbol: "R",      label: "South African Rand",    locale: "en-ZA", flag: "\uD83C\uDDFF\uD83C\uDDE6" },
    { code: "NGN", symbol: "\u20A6", label: "Nigerian Naira",        locale: "en-NG", flag: "\uD83C\uDDF3\uD83C\uDDEC" },
    { code: "EGP", symbol: "\u00A3", label: "Egyptian Pound",        locale: "ar-EG", flag: "\uD83C\uDDEA\uD83C\uDDEC" },
    { code: "PKR", symbol: "\u20A8", label: "Pakistani Rupee",       locale: "en-PK", flag: "\uD83C\uDDF5\uD83C\uDDF0" },
    { code: "BDT", symbol: "\u09F3", label: "Bangladeshi Taka",      locale: "bn-BD", flag: "\uD83C\uDDE7\uD83C\uDDE9" },
    { code: "LKR", symbol: "\u20A8", label: "Sri Lankan Rupee",      locale: "en-LK", flag: "\uD83C\uDDF1\uD83C\uDDF0" },
    { code: "NPR", symbol: "\u20A8", label: "Nepalese Rupee",        locale: "ne-NP", flag: "\uD83C\uDDF3\uD83C\uDDF5" },
    { code: "SEK", symbol: "kr",     label: "Swedish Krona",         locale: "sv-SE", flag: "\uD83C\uDDF8\uD83C\uDDEA" },
    { code: "NOK", symbol: "kr",     label: "Norwegian Krone",       locale: "nb-NO", flag: "\uD83C\uDDF3\uD83C\uDDF4" },
    { code: "DKK", symbol: "kr",     label: "Danish Krone",          locale: "da-DK", flag: "\uD83C\uDDE9\uD83C\uDDF0" },
    { code: "RUB", symbol: "\u20BD", label: "Russian Ruble",         locale: "ru-RU", flag: "\uD83C\uDDF7\uD83C\uDDFA" },
    { code: "ILS", symbol: "\u20AA", label: "Israeli Shekel",        locale: "he-IL", flag: "\uD83C\uDDEE\uD83C\uDDF1" },
    { code: "KWD", symbol: "\u062F.\u0643", label: "Kuwaiti Dinar",  locale: "ar-KW", flag: "\uD83C\uDDF0\uD83C\uDDFC" },
    { code: "QAR", symbol: "\u0631.\u0642", label: "Qatari Riyal",   locale: "ar-QA", flag: "\uD83C\uDDF6\uD83C\uDDE6" },
    { code: "OMR", symbol: "\u0631.\u0639", label: "Omani Rial",     locale: "ar-OM", flag: "\uD83C\uDDF4\uD83C\uDDF2" },
    { code: "BHD", symbol: ".د.ب",   label: "Bahraini Dinar",        locale: "ar-BH", flag: "\uD83C\uDDE7\uD83C\uDDED" },
    { code: "MMK", symbol: "K",      label: "Myanmar Kyat",          locale: "my-MM", flag: "\uD83C\uDDF2\uD83C\uDDF2" },
    { code: "VND", symbol: "\u20AB", label: "Vietnamese Dong",       locale: "vi-VN", flag: "\uD83C\uDDFB\uD83C\uDDF3" }
  ];

  function getCurrency() {
    var saved = readJson(CURRENCY_KEY, { code: "INR" });
    return CURRENCIES.find(function (c) { return c.code === saved.code; }) || CURRENCIES[0];
  }

  function setCurrency(code) {
    writeJson(CURRENCY_KEY, { code: code });
  }

  /* ── Activity categories ──────────────────────────────────────────────── */
  /* Trimmed to the two options the user asked to keep: a productive bucket
     and a waste bucket. Existing logged entries that used older category
     names still display fine — this only governs the picker. */
  var CATEGORIES = [
    "Work / Productivity", "Time Waste"
  ];
  /* categories counted as "wasted" time when calculating value lost */
  var WASTE_CATEGORIES = ["Time Waste", "Social Media", "Entertainment"];

  /* Typical hour-of-day productivity curve (0-100). General circadian
     pattern: rises through the morning, dips after lunch, small evening
     rebound, low overnight. Used only for the light on-device nudge —
     not a scientific measurement of the user. */
  var PRODUCTIVITY_CURVE = {
    0:15, 1:10, 2:8,  3:8,  4:10, 5:20, 6:35, 7:50,
    8:70, 9:88, 10:95,11:90,12:75,13:55,14:50,15:60,
    16:68,17:65,18:55,19:48,20:45,21:38,22:28,23:20
  };

  /* ── UI state ──────────────────────────────────────────────────────────── */
  var injectedStyle   = false;
  var injectedFrogStyle = false;
  var activeOverlay   = null;
  var budgetEditingId = null;
  var budgetAddingNew = false;
  var budgetQuery     = "";
  var budgetCategory  = "";
  var budgetPayment   = "";
  var routineEditingId = null;  /* which routine item the sheet is editing, null = adding new */
  var routineEditingEmoji = ""; /* pending emoji picked in the edit sheet (kept until Save) */
  var _routineMidnightTimer = null; /* re-renders the tool if the date rolls over while it's open */
  var catModalRoot     = null;  /* category-selection popup element */
  var catModalMinutes  = 0;
  var catModalLabel    = "";
  var catModalPushedHistory = false; /* true while our pushState for the category modal is on the history stack */
  var pendingBlockActivityName = ""; /* activity name captured when "Log a time block" is opened, used once the block is actually saved */
  var lifeValueShowCalc = false;

  /* The optional tag is captured when a live activity starts and held until
     the activity stops. A blank tag is valid and is never prompted for again. */
  var PENDING_TIMER_CAT_KEY = "lt_pending_timer_cat_v1";
  var PENDING_BLOCK_CAT_KEY = "lt_pending_block_cat_v1";
  var suppressTimerGate = false; /* true only for the one synthetic re-click we fire after Save, so it isn't gated again */

  /* ── Infographics ──────────────────────────────────────────────────────── */
  /* Serve images through OUR domain via a proxy. raw.githubusercontent.com
     is blocked/slow on many Indian mobile networks — that made the reel black
     and broke canvas-based share/download. apiOrigin() is "" on the website
     and https://app.minutics.com inside the Android WebView. */
  /* Compute at CALL time, not module-load time: window.LTAuth is set by
     auth.js AFTER this module loads, so an early read fell back to a
     relative URL on the WebView origin (appassets...) which has no endpoint. */
  function gramProxyBase() {
    try {
      var o = (window.LTAuth && window.LTAuth.apiOrigin) ? window.LTAuth.apiOrigin() : "";
      if (!o && window.AndroidBridge) o = "https://app.minutics.com";
      return o + "/api/gram-image?id=";
    } catch (e) { return "https://app.minutics.com/api/gram-image?id="; }
  }
  var GRAM_BASE = ""; // set lazily in gramImageUrl
  var GRAM_IDS       = ["001","002","003","004","005","006","007","008","009","010","011","012","013","014","017","018","019","020","021","022","023","024"];
  var GRAM_CACHE_KEY = "lt_gram_ids_cache_v1";
  var GRAM_CACHE_TTL = 10 * 60 * 1000;

  /* Preload the infographic ID list at app start so opening Knowledge Gram
     is instant — the user doesn't wait for the GitHub call on first tap. */
  setTimeout(function () {
    try {
      gramLoadIds(function () {
        /* Warm the first few images into the browser cache so the reel opens
           with pictures already there instead of blank placeholders. */
        /* Use the EXACT same URL the reel renders (?v=<10-min bucket>) so the
           browser reuses the cached bytes instead of fetching again. */
        GRAM_IDS.slice(0, 6).forEach(function (id) {
          try { var im = new Image(); im.src = gramImageUrl(id); } catch (e) {}
        });
      });
    } catch (e) {}
  }, 2000);

  function gramLoadIds(callback) {
    var cache = readJson(GRAM_CACHE_KEY, null);
    if (cache && Array.isArray(cache.ids) && cache.ids.length && (Date.now() - (cache.ts || 0) < GRAM_CACHE_TTL)) {
      GRAM_IDS = cache.ids;
      callback();
      return;
    }
    fetch("https://api.github.com/repos/webscratch1947/infographics/contents/")
      .then(function (r) { return r.json(); })
      .then(function (files) {
        if (!Array.isArray(files)) { callback(); return; }
        var ids = files
          .filter(function (f) { return f.type === "file" && /\.jpg$/i.test(f.name); })
          .map(function (f) { return f.name.replace(/\.jpg$/i, ""); })
          .sort();
        if (ids.length) {
          GRAM_IDS = ids;
          writeJson(GRAM_CACHE_KEY, { ids: ids, ts: Date.now() });
        }
        callback();
      })
      .catch(function () { callback(); });
  }

  /* ── Shared likes/comments (visible to every device) ─────────────────────
     Stored as likes.json inside the SAME GitHub repo the infographic
     images live in. Every device reads+writes that file, so a like made
     on one phone shows up on all of them.

     Writes go through our own /api/gram-write serverless function, which
     holds the GitHub token server-side (GH_WRITE_TOKEN env var on Vercel) —
     the token never ships in this client bundle or the app. ── */
  var GH_OWNER = "webscratch1947";
  var GH_REPO  = "infographics";
  var GH_API   = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/";
  /* Absolute origin for our own /api/ functions. When this app runs inside
     the Android WebView, pages are served from https://app.local (see
     MainActivity's LocalAssetWebViewClient) — NOT file://, so a protocol
     check alone never catches it. window.AndroidBridge is only ever
     injected by the native app, so it's the reliable signal. A relative
     "/api/..." path has nowhere real to resolve to under app.local — there's
     no server behind that host — so we must always target the real deployed
     domain in that case; on the actual website a relative path still works
     fine, but there's no harm in always using the full URL either way. */
  var LT_API_ORIGIN = (typeof window.AndroidBridge !== "undefined" ||
                        location.hostname === "app.local" ||
                        location.protocol === "file:" || location.protocol === "")
    ? "https://app.minutics.com"
    : "";
  var GH_WRITE_API = LT_API_ORIGIN + "/api/gram-write";
  var GRAM_REMOTE_TTL = 30 * 1000; /* re-fetch from GitHub at most every 30s */

  var GRAM_DEVICE_ID       = null;
  var GRAM_LIKES_REMOTE    = null;  /* { "001": ["deviceA","deviceB"], ... } */
  var GRAM_LIKES_SHA       = null;
  var GRAM_REMOTE_TS       = 0;

  function gramDeviceId() {
    if (GRAM_DEVICE_ID) return GRAM_DEVICE_ID;
    var id = null;
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getDeviceId === "function") {
        id = window.AndroidBridge.getDeviceId();
      }
    } catch (e) {}
    if (!id) {
      try { id = localStorage.getItem("lt_device_id"); } catch (e) {}
      if (!id) {
        id = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2);
        try { localStorage.setItem("lt_device_id", id); } catch (e) {}
      }
    }
    GRAM_DEVICE_ID = id;
    return id;
  }

  function b64EncodeUtf8(str) { return btoa(unescape(encodeURIComponent(str))); }
  function b64DecodeUtf8(str) { return decodeURIComponent(escape(atob(str.replace(/\n/g, "")))); }

  function ghGetFile(path, cb) {
    /* Public repo — no token needed to read, so this works even if this
       device's GH_TOKEN is missing/wrong. Only writes need the token. */
    fetch(GH_API + path + "?t=" + Date.now(), { headers: { "Accept": "application/vnd.github+json" } })
      .then(function (r) {
        if (r.status === 404) return { __notfound: true };
        return r.json();
      })
      .then(function (data) {
        if (!data || data.__notfound) { cb(null, {}); return; }
        var json = {};
        try { json = JSON.parse(b64DecodeUtf8(data.content || "")); } catch (e) {}
        cb(data.sha || null, json);
      })
      .catch(function () { cb(undefined, null); });
  }

  function ghPutFile(path, obj, sha, message, cb, retried) {
    var body = { path: path, content: obj, message: message };
    if (sha) body.sha = sha;
    fetch(GH_WRITE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
      .then(function (r) {
        if (r.status === 409 && !retried) {
          ghGetFile(path, function (freshSha, current) {
            /* merge our object on top of whatever's on the server now, then retry once */
            ghPutFile(path, obj, freshSha, message, cb, true);
          });
          return null;
        }
        return r.json().then(function (data) { return { ok: r.ok, data: data }; });
      })
      .then(function (result) {
        if (!result) return;
        cb(result.ok, result.ok && result.data && result.data.content ? result.data.content.sha : null);
      })
      .catch(function () { cb(false, null); });
  }

  function gramSyncRemote(callback) {
    if (GRAM_LIKES_REMOTE && (Date.now() - GRAM_REMOTE_TS < GRAM_REMOTE_TTL)) {
      callback();
      return;
    }
    ghGetFile("likes.json", function (sha, json) {
      GRAM_LIKES_SHA = sha; GRAM_LIKES_REMOTE = json || {};
      GRAM_REMOTE_TS = Date.now(); callback();
    });
  }

  /* ── Utilities ─────────────────────────────────────────────────────────── */

  var FREE_ACTIVITY_LIMIT = 5;
  var FREE_JOURNAL_DAYS   = 7;
  /* When a Pro user cancels/downgrades while holding MORE than
     FREE_ACTIVITY_LIMIT activities, they keep everything for a grace
     period. A warning shows the whole time; if they don't re-upgrade
     before the grace period ends, extra activities are auto-trimmed
     down to the limit (soft-deleted, same as manually removing one —
     already-tracked time stays in the Journal). */
  var ACTIVITY_GRACE_DAYS = 3;
  var ACTIVITY_GRACE_MS   = ACTIVITY_GRACE_DAYS * 24 * 60 * 60 * 1000;
  var DOWNGRADE_AT_KEY    = "lt_downgrade_at_v1";
  /* Pro journal history used to be a flat 30, which under-counts every month
     with 31 days. Now it's the actual number of days in the current calendar
     month, detected automatically — 28/29/30/31 as appropriate. */
  function proJournalDays() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  }

  /* Anti-tamper: a re-signed APK is a pirate clone. Native compares its
     own signing certificate with the official one; if they differ, no
     client-side "paid" flag is honoured. Cached because isPro() is called
     constantly. On the normal website there is no bridge, so this is a
     no-op there. */
  /* The server ledger is the source of truth for paid plans. A locally
     hardcoded signing-cert check is DISABLED: the Play-installed AAB is
     re-signed by Play's app-signing key (different from our upload key), so
     that check returned false for EVERY real user and made paid accounts
     show as Free. Anti-tamper is handled server-side by Play Integrity. */
  var _integrityPassed = true; /* stays true until the server reports a fail */
  function appIsOfficial() {
    /* Always allow the local plan through; Play Integrity still gates it. */
    return _integrityPassed;
  }

  /* Play Integrity: native asks Google for a signed verdict, our server
     decodes it, and a failing verdict revokes the local plan flag. The
     server only enforces this when PLAY_INTEGRITY_ENFORCE=true, so sideloaded
     test builds still work until the owner links Play Console + Cloud. */
  function runIntegrityCheck() {
    try {
      if (!document.body || !document.body.classList.contains("lt-authed")) return;
      /* Only accounts that actually claim a paid plan need a verdict. Free
         users generate ZERO Play Integrity calls, so the 10,000/day quota is
         spent only where it protects revenue. A pirate's edited local plan
         still triggers the check. */
      try { if (readJson(PLAN_KEY, "free") === "free") return; } catch (e) {}
      var b = window.AndroidBridge;
      if (!b || typeof b.requestIntegrityToken !== "function") return;
      if (!window.LTAuth || !window.LTAuth.getToken) return;
      window.onMinuticsIntegrity = function (token, nonce, error) {
        if (!token || error) return;
        var origin = window.LTAuth.apiOrigin ? window.LTAuth.apiOrigin() : "";
        window.LTAuth.getToken(false).then(function (tok) {
          if (!tok) return;
          return fetch(origin + "/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
            body: JSON.stringify({ mode: "integrity-check", integrityToken: token, nonce: nonce })
          }).then(function (r) { return r.json(); }).then(function (d) {
            if (d && d.ok && d.enforce) {
              _integrityPassed = !!d.passed;
              if (!_integrityPassed) { try { setPlan("free"); } catch (e) {} }
            }
          });
        }).catch(function () {});
      };
      b.requestIntegrityToken();
    } catch (e) {}
  }
  setTimeout(runIntegrityCheck, 3000);
  /* Play Integrity default quota is 10,000 requests/day TOTAL across all
     installs. Check once per session (plus one retry for users who log in
     just after launch) - never on a timer. ~2 calls/user/day, not 720. */
  setTimeout(runIntegrityCheck, 20000);
  function isPro() {
    if (!appIsOfficial()) return false;
    var p = readJson(PLAN_KEY, "free");
    return p === "basic" || p === "yearly" || p === "lifetime" || p === "pro";
  }
  function getPlanId() {
    return readJson(PLAN_KEY, "free");
  }
  function getPlanName() {
    var p = getPlanId();
    if (p === "basic") return "Basic";
    if (p === "yearly") return "1 Year";
    if (p === "lifetime" || p === "pro") return "Lifetime";
    return "Free";
  }
  function getPlanPeriod() {
    var p = getPlanId();
    if (p === "basic") return "/month";
    if (p === "yearly") return "/year";
    return "";
  }
  function isSubscription() {
    var p = getPlanId();
    return p === "basic" || p === "yearly";
  }
  function cancelSubscription() {
    /* The plan lives on this device AND in the AWS ledger. Cancellation
       returns this device to free immediately and settles the ledger too
       (so the admin panel and any future restore agree). */
    setPlan("free");
    /* Keep the admin ledger honest about the cancel too (fire-and-forget). */
    try { if (window.LTAuth && window.LTAuth.syncPlan) window.LTAuth.syncPlan("free"); } catch (e) {}
  }
  function showCancelSubscriptionDialog(onConfirm) {
    var existing = document.getElementById("lt-cancel-subscription-dialog");
    if (existing) existing.remove();
    var dialog = document.createElement("div");
    dialog.id = "lt-cancel-subscription-dialog";
    dialog.style.cssText = "position:fixed;inset:0;z-index:2147483649;background:rgba(20,24,45,.6);display:flex;align-items:center;justify-content:center;padding:20px;font-family:'Inter',sans-serif;";
    dialog.innerHTML = '<div style="width:100%;max-width:360px;background:#fff;border-radius:18px;padding:24px;box-shadow:0 25px 60px -12px rgba(0,0,0,.3)"><p style="margin:0 0 8px;color:hsl(230 40% 16%);font-size:18px;font-weight:800">Cancel subscription?</p><p style="margin:0 0 20px;color:hsl(220 10% 45%);font-size:14px;line-height:1.5">Premium features on this device will end immediately and the app will return to the Free plan.</p><div style="display:flex;gap:10px"><button id="lt-cancel-subscription-back" style="flex:1;background:#fff;border:1px solid hsl(220 13% 85%);border-radius:10px;padding:12px;font:inherit;font-weight:700;color:hsl(230 40% 16%)">Keep plan</button><button id="lt-cancel-subscription-confirm" style="flex:1;background:#c0392b;border:0;border-radius:10px;padding:12px;font:inherit;font-weight:700;color:#fff">Cancel plan</button></div></div>';
    document.documentElement.appendChild(dialog);
    document.getElementById("lt-cancel-subscription-back").addEventListener("click", function () { dialog.remove(); });
    document.getElementById("lt-cancel-subscription-confirm").addEventListener("click", function () { dialog.remove(); onConfirm(); });
  }
  /* Migrate legacy "pro" plan value to "lifetime" on first load */
  function migrateOldProPlan() {
    var p = readJson(PLAN_KEY, "free");
    if (p === "pro") {
      writeJson(PLAN_KEY, "lifetime");
    }
  }
  function setPlan(plan) {
    var wasPro  = isPro();
    var newPlan = (plan === "basic" || plan === "yearly" || plan === "lifetime") ? plan : "free";
    writeJson(PLAN_KEY, newPlan);
    if (newPlan !== "free") {
      /* Record when the plan was activated — used for expiry checks. */
      writeJson(PLAN_SINCE_KEY, Date.now());
      writeJson(PLAN_GRACE_KEY, null);
      /* Re-upgraded (in time or otherwise) — clear any pending grace timer. */
      writeJson(DOWNGRADE_AT_KEY, null);
    } else if (wasPro && nonArchivedActivityCount() > FREE_ACTIVITY_LIMIT) {
      /* Just downgraded/cancelled while over the free limit — start the
         grace-period countdown (only if one isn't already running). */
      if (!readJson(DOWNGRADE_AT_KEY, null)) writeJson(DOWNGRADE_AT_KEY, Date.now());
    }
    /* When downgrading from a paid plan, auto-unstar excess tasks
       beyond the free 3-task cap. */
    if (wasPro && newPlan === "free") {
      enforceStarCap();
    }
  }
  /* Exposed so a future Razorpay/webhook flow (or manual testing) can flip this.
     refresh = re-render plan-gated UI; restore = apply the plan AWS reported
     (re-sets the ledger's activation timestamp so expiry math survives a
     storage wipe) and re-render. auth.js calls restore on every sign-in. */
  window.LTPlan = {
    isPro: isPro, setPlan: setPlan, getPlanName: getPlanName,
    showPlansScreen: showPlansScreen, refresh: refreshPlanGatedUI,
    restore: function (plan, since) {
      var p = (plan === "basic" || plan === "yearly" || plan === "lifetime" || plan === "pro") ? plan : "free";
      if (!appIsOfficial()) p = "free";
      if (p === "pro") p = "lifetime";
      setPlan(p);
      if (p !== "free" && since) {
        var n = Number(since);
        if (n > 0) writeJson(PLAN_SINCE_KEY, n);
      }
      refreshPlanGatedUI();
    }
  };

  /* ── Plan expiry & star cap enforcement ──────────────────────────────────── */
  var PLAN_DURATIONS = { basic: 30 * 24 * 3600 * 1000, yearly: 365 * 24 * 3600 * 1000 };
  var PLAN_GRACE_MS  = 24 * 3600 * 1000; /* 1-day grace period after expiry */

  /* Unstar excess tasks beyond the free 3-task cap. Called when plan
     expires or user manually downgrades. Keeps the first 3 starred
     tasks (by starred order) and unstarring the rest. */
  function enforceStarCap() {
    var starred = getStarredTasks();
    if (starred.length <= MAX_STARRED_TASKS) return;
    /* Unstar the excess (all beyond the first 3) */
    for (var i = MAX_STARRED_TASKS; i < starred.length; i++) {
      starred[i].starred = false;
      upsertTask(starred[i]);
    }
    autoPromoteQueuedFrog();
  }

  /* Check on load whether a subscription plan has expired. If so,
     start a 1-day grace period. If grace period already passed,
     downgrade to free and enforce the star cap. */
  function checkPlanExpiry() {
    var plan = getPlanId();
    if (plan !== "basic" && plan !== "yearly") return;
    var since = readJson(PLAN_SINCE_KEY, null);
    if (!since) { writeJson(PLAN_SINCE_KEY, Date.now()); return; }
    var duration = PLAN_DURATIONS[plan];
    var expiresAt = since + duration;
    if (Date.now() < expiresAt) return; /* still within paid period */
    /* Plan has expired — check grace period */
    var graceStart = readJson(PLAN_GRACE_KEY, null);
    if (!graceStart) {
      /* Start the 1-day grace period now */
      writeJson(PLAN_GRACE_KEY, Date.now());
      return;
    }
    if (Date.now() < graceStart + PLAN_GRACE_MS) return; /* still in grace period */
    /* Grace period over — downgrade and enforce cap */
    writeJson(PLAN_KEY, "free");
    writeJson(PLAN_GRACE_KEY, null);
    writeJson(PLAN_SINCE_KEY, null);
    enforceStarCap();
    refreshPlanGatedUI();
    /* An expiry is a real plan change — settle it in the AWS ledger too       so the admin panel and future restores agree with this device. */
    try { if (window.LTAuth && window.LTAuth.syncPlan) window.LTAuth.syncPlan("free"); } catch (e) {}
  }

  var GOAL_TYPE_DEFAULTS = {
    retirement: { word: "Retirement", dateLabel: "Retirement date" },
    age:        { word: "Age Goal",   dateLabel: "Target date" },
    fire:       { word: "Freedom",       dateLabel: "Freedom date" }
    /* "milestone" uses a custom label, handled in getGoalType() */
  };

  function getGoalType() {
    var g = readJson(GOAL_TYPE_KEY, { type: "retirement", milestoneLabel: "Milestone" });
    if (g.type === "milestone") {
      var custom = (g.milestoneLabel || "Milestone").trim() || "Milestone";
      return { type: "milestone", word: custom, dateLabel: custom + " date" };
    }
    var def = GOAL_TYPE_DEFAULTS[g.type] || GOAL_TYPE_DEFAULTS.retirement;
    return { type: g.type || "retirement", word: def.word, dateLabel: def.dateLabel };
  }
  function setGoalType(type, milestoneLabel) {
    writeJson(GOAL_TYPE_KEY, { type: type, milestoneLabel: milestoneLabel || "Milestone" });
  }
  window.LTGoal = { get: getGoalType, set: setGoalType };

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE — Life Progress + Goal Reach Countdown card (Timer tab)
     Mirrors the app's own native math EXACTLY:
       - dob must be parsed as `new Date(dob)` (no time suffix) because
         that's how the native bundle parses it (UTC midnight) — appending
         "T00:00:00" would parse as LOCAL midnight and silently drift the
         countdown by your UTC offset (this was the earlier bug).
       - title/wording follows the user's chosen Goal Type (Retirement /
         Age Goal / FIRE / Milestone) instead of a hardcoded label.
     The native collapsible countdown panel is hidden (not deleted) since
     this card fully replaces it — no more duplicate/conflicting timer.
  ══════════════════════════════════════════════════════════════════════════ */

  function getLtProfile() {
    var p = readJson(PROFILE_KEY, null);
    if (!p || !p.name || !p.dob || typeof p.lifespanYears !== "number") return null;
    return p;
  }

  function lifeGoalDate(profile) {
    var d = new Date(profile.dob);
    d.setFullYear(d.getFullYear() + profile.lifespanYears);
    return d;
  }

  function lifeStats(profile) {
    var dob = new Date(profile.dob);
    var end = lifeGoalDate(profile);
    var totalMs = end.getTime() - dob.getTime();
    var livedMs = Date.now() - dob.getTime();
    var percent = Math.min(100, Math.max(0, (livedMs / totalMs) * 100));
    var remainMs = Math.max(0, end.getTime() - Date.now());
    var totalSec = Math.floor(remainMs / 1000);
    var years = Math.floor(totalSec / (365.25 * 24 * 3600));
    var rem = totalSec - Math.floor(years * 365.25 * 24 * 3600);
    var days = Math.floor(rem / 86400); rem -= days * 86400;
    var hours = Math.floor(rem / 3600); rem -= hours * 3600;
    var minutes = Math.floor(rem / 60);
    var seconds = rem % 60;
    return {
      percent: percent, years: years, days: days, hours: hours,
      minutes: minutes, seconds: seconds,
      dateLabel: end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    };
  }

  function greetingWord() {
    var h = new Date().getHours();
    if (h < 12) return "Good Morning";
    if (h < 17) return "Good Afternoon";
    return "Good Evening";
  }

  function lpBox(id, label, accent) {
    return '<div class="lt-lp-box' + (accent ? " lt-lp-accent" : "") + '">' +
      '<span class="lt-lp-num" id="' + id + '">00</span>' +
      '<span class="lt-lp-lbl">' + label + '</span>' +
    '</div>';
  }

  /* NOTE: hideNativeTimerPanel() and hideNativeTvWidget() removed —
     superseded by permanent CSS rules on data-source-file selectors. */

  /* Locate the native "New activity..." add-row and the activity list
     directly above it (they're adjacent siblings in the app's own markup) —
     these get tucked under the new pseudo "Activity" nav tab instead of
     always showing on the Timer tab. */
  /* P1+P2 REMOVED: findActivityElements, _activeSubTab, applySubTabVisibility
     The Activity pseudo-tab and Timer/Activity sub-tab switching are now
     managed entirely by React. Home.js owns both the timer panel and
     activity list on the "/" route. */

  /* P9 REMOVED: calcFocusScore, todayEntriesIncludingLive, activityStatsForToday
     P6+P7+P8 REMOVED: tickLifeProgressCard, tvRateStored, buildTimerAchievements,
     buildGlanceSection, buildQuotePlantSection, getOrCreateTimerHost,
     buildLifeProgressCard, addStyleFrog, frogSignature, buildEatTheFrogCard
     All now rendered by React components in Home.js:
     LifeProgressCard, TodayGlance, EatTheFrog */

  /* P1 REMOVED: activityTabClasses, ensureActivityNavTab, syncNavTabStyles
     The Activity nav tab and tab styling are now managed by React's
     _slice_shell.js bottom nav. */

  /* P11 REMOVED: restyleTopNav — React's LTTopNav handles the top bar. */
  /* P6+P7+P8 REMOVED: tickLifeProgressCard, tvRateStored, buildTimerAchievements,
     buildGlanceSection, buildQuotePlantSection, getOrCreateTimerHost,
     buildLifeProgressCard, addStyleFrog, frogSignature, buildEatTheFrogCard
     All now rendered by React components in Home.js:
     LifeProgressCard, TodayGlance, EatTheFrog */





  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;").replace(/'/g,"&#039;");
  }

  /* Native bridge helpers — on Android, these keys are dual-written to
     native storage (Downloads/Minutics/*.json via SharedPreferences) so
     they survive app reinstalls. On web, they use localStorage only. */
  var NATIVE_BRIDGE_KEYS = {};
  /* Register all critical data keys so they survive reinstall */
  [
    PROFILE_KEY, TASKS_KEY, PLAN_KEY, GOAL_TYPE_KEY, CURRENCY_KEY,
    BUDGET_KEY, EMI_KEY, COMPOUND_KEY, OPP_KEY, ITEMCOST_KEY,
    WASTE_BUDGET_KEY, FOCUS_STATE_KEY, ROUTINE_KEY, ROUTINE_DONE_KEY,
    CATLOG_KEY, TIMEVALUE_KEY, STREAK_KEY, NUDGE_KEY, RUNNING_TIMER_KEY,
    NATIVE_DB_KEY, JARS_KEY, JARS_SALARY_KEY, PENDING_TIMER_CAT_KEY,
    PENDING_BLOCK_CAT_KEY, GRAM_CACHE_KEY, DOWNGRADE_AT_KEY,
    "lt_bucket_list_v1", "lt_user_badges_v1", "lt_overlay_perm_skipped_v1",
    "lt_extra_defaults_removed_v1", "lt_commute_renamed_v1",
    "lt_default_activities_seeded_v2", "lt_prod_toast_last_v1"
  ].forEach(function (k) { NATIVE_BRIDGE_KEYS[k] = true; });
  /* Detect the phone ONCE at first launch (runs even behind the login/register
     screen) and cache the full per-brand permission profile. Every screen
     reads this single source so guides/paths never disagree. */
  var DEVICE_PROFILE_KEY = "lt_device_profile_v1";
  (function initDeviceProfile() {
    try {
      if (!window.AndroidBridge || !window.AndroidBridge.getDeviceProfile) return;
      var raw = window.AndroidBridge.getDeviceProfile();
      var p = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (p && p.ok) writeJson(DEVICE_PROFILE_KEY, p);
    } catch (e) {}
  })();
  window.LTDeviceProfile = function () {
    var p = readJson(DEVICE_PROFILE_KEY, null);
    if (!p) {
      try {
        var raw = window.AndroidBridge && window.AndroidBridge.getDeviceProfile
          ? window.AndroidBridge.getDeviceProfile() : null;
        p = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null;
      } catch (e) {}
    }
    return p || {};
  };

  /* Exposed so dataTransfer.js can mirror Load-Data writes into native
     storage (readJson prefers the bridge — stale native = stale data). */
  window.LT_NATIVE_KEYS = NATIVE_BRIDGE_KEYS;
  /* Settings toggles call this so an off switch takes effect immediately. */
  window.__ltSyncNotifState = function () {
    try { syncNotifStateBridge(true); } catch (e) {}
  };

  function hasBridge() {
    return typeof window.AndroidBridge !== "undefined" &&
           typeof window.AndroidBridge.savePersistent === "function" &&
           typeof window.AndroidBridge.loadPersistent === "function";
  }

  function readJson(key, fallback) {
    try {
      var raw = null;
      if (NATIVE_BRIDGE_KEYS[key] && hasBridge()) {
        raw = window.AndroidBridge.loadPersistent(key);
      }
      if (raw == null) {
        raw = localStorage.getItem(key);
      }
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }

  function writeJson(key, value) {
    try {
      var str = JSON.stringify(value);
      localStorage.setItem(key, str);
      if (NATIVE_BRIDGE_KEYS[key] && hasBridge()) {
        window.AndroidBridge.savePersistent(key, str);
      }
    } catch (_) {}
  }

  function money(v) {
    var cur = getCurrency();
    var num = (Number(v) || 0).toLocaleString(cur.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return cur.symbol + num;
  }
  /* Whole-rupee variant — no decimals (saves space in tight cards). */
  function money0(v) {
    var cur = getCurrency();
    var num = Math.round(Number(v) || 0).toLocaleString(cur.locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    return cur.symbol + num;
  }

  /* ── Calculator "Recent" history: 10-minute auto-expiry ───────────────────
     Every calculation stores a history row with an ISO savedAt stamp. These
     are RECENTS, not permanent records — after ~10 minutes they must drop
     out of the Recent list and stop prefilling the form (the user saw stale
     EMI / Item Time Cost results lingering forever). Filtered on every read
     AND on every write, so old rows are also pruned from storage. */
  var HISTORY_TTL_MS = 10 * 60 * 1000;
  function ltFreshHistory(list) {
    if (!Array.isArray(list)) return [];
    var now = Date.now();
    return list.filter(function (it) {
      var t = it && it.savedAt ? Date.parse(it.savedAt) : NaN;
      if (!isFinite(t)) return false; /* no stamp = old-format row: expires too */
      return (now - t) < HISTORY_TTL_MS;
    });
  }

  /* Save an image (data:URL) to the device in ONE place. Every "save image"
     button in the app (Full View, Knowledge Gram) used to inline this, and
     the inline copies drifted apart: on Android the code asked for
     window.AndroidShareBridge — a bridge the app NEVER injects (only
     AndroidBridge exists), so the native save silently failed and fell
     through to an <a download> click that a WebView does not honour. The
     image never got copied on Android, and on web the blob path broke for
     data: URLs. This helper prefers the real native bridge (both names, for
     safety), then a genuine file download, then the clipboard. */
  function ltSaveImage(dataUrl, filename) {
    var name = filename || ("minutics-" + Date.now() + ".png");
    /* 1. Native — direct save into the device gallery/Downloads. Check the
          REAL injected bridge first, then the legacy name, so a device that
          provides either one still saves natively. */
    try {
      var share = window.AndroidShareBridge;
      if (share && typeof share.saveImagePng === "function") { share.saveImagePng(dataUrl); return true; }
    } catch (e) {}
    try {
      var bridge = window.AndroidBridge;
      if (bridge && typeof bridge.saveImage === "function") { bridge.saveImage(dataUrl, name); return true; }
      if (bridge && typeof bridge.saveImagePng === "function") { bridge.saveImagePng(dataUrl); return true; }
    } catch (e) {}
    /* 2. Web — convert the data URL to a real Blob so the anchor download is
          a genuine same-origin file (a raw data: href is blocked by some
          browsers/CSP and by every WebView). */
    try {
      var parts = String(dataUrl).split(",");
      var mime = (parts[0].match(/data:(.*?);/) || [])[1] || "image/png";
      var bin = atob(parts[1] || "");
      var len = bin.length;
      var arr = new Uint8Array(len);
      for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      return true;
    } catch (e) {}
    /* 3. Last resort — put the image on the clipboard so the user can paste
          it somewhere. Never leave the tap doing nothing at all. */
    try {
      if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
        fetch(dataUrl).then(function (r) { return r.blob(); }).then(function (b) {
          return navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
        }).then(function () { showSimpleToast("Copied image to clipboard", ""); })
          .catch(function () { showSimpleToast("Couldn\u2019t save the image", ""); });
        return true;
      }
    } catch (e) {}
    return false;
  }
  window.LTSaveImage = ltSaveImage;

  function today() { return new Date().toISOString().slice(0, 10); }
  /* Local-day key — the waste budget window rolls over at LOCAL midnight
     every 24h (the UTC-based today() reset at 5:30 AM IST, which read as
     "the limit never resets when I expect"). */
  function localDayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function formatDate(v) {
    if (!v) return "\u2014";
    var d = new Date(v + "T00:00:00");
    return isNaN(d.getTime()) ? v : d.toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" });
  }

  function genId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
  }

  /* ── Deadline model ───────────────────────────────────────────────────────
     A task's "deadline" is entirely optional and is derived from whichever
     of date / time were actually set, per this rule:
       date + time  → deadline is exactly that day at that time
       time only    → deadline is TODAY at that time
       date only    → deadline is the START of that day (00:00) — i.e. the
                       task is due sometime *before* that day begins, not
                       "sometime during" it. Picking a bare date is meant to
                       mean "by the day before this one, at the latest".
       neither      → no deadline; task can never become overdue
  */
  function taskDeadlineMoment(dateStr, timeStr) {
    if (!dateStr && !timeStr) return null;
    var basis = dateStr || today();
    var clock = timeStr || "00:00";
    var d = new Date(basis + "T" + clock + ":00");
    return isNaN(d.getTime()) ? null : d;
  }

  function isTaskOverdue(dateStr, timeStr) {
    var dl = taskDeadlineMoment(dateStr, timeStr);
    return !!dl && Date.now() > dl.getTime();
  }

  /* Whole calendar days since the deadline passed — shown like Google
     Tasks' "X days overdue" chip. Returns 0 until the deadline has
     actually passed, then at least 1 immediately (even a minute past
     midnight already counts as "1 day"). */
  function taskMissedDays(dateStr, timeStr) {
    var dl = taskDeadlineMoment(dateStr, timeStr);
    if (!dl || Date.now() <= dl.getTime()) return 0;
    var dlDay = new Date(dl.getFullYear(), dl.getMonth(), dl.getDate());
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    return Math.max(1, Math.round((today0 - dlDay) / 86400000));
  }

  function taskDateLabel(dateStr, completed, timeStr) {
    if ((!dateStr && !timeStr) || completed) return "";
    if (isTaskOverdue(dateStr, timeStr)) {
      var missed = taskMissedDays(dateStr, timeStr);
      return '<span class="lt-task-date-flag">\u26A0\uFE0F</span>' + missed + " day" + (missed === 1 ? "" : "s") + " overdue";
    }
    var now = new Date(); now.setHours(0,0,0,0);
    var tom = new Date(now); tom.setDate(tom.getDate() + 1);
    var basis = dateStr || today();
    var d = new Date(basis + "T00:00:00");
    if (isNaN(d.getTime())) return "";
    var label;
    var flag = "";
    if (d.getTime() === now.getTime()) { label = "Today"; flag = '<span class="lt-task-date-flag">\uD83D\uDD34</span>'; }
    else if (d.getTime() === tom.getTime()) { label = "Tomorrow"; flag = '<span class="lt-task-date-flag">\uD83D\uDFE2</span>'; }
    else { label = d.toLocaleDateString("en-IN", { day:"numeric", month:"short" }); flag = '<span class="lt-task-date-flag">\uD83D\uDD35</span>'; }
    if (timeStr) label += " \u00b7 " + formatTaskTime(timeStr);
    return flag + label;
  }

  function formatTaskTime(timeStr) {
    var parts = (timeStr || "").split(":");
    if (parts.length < 2) return "";
    var h = parseInt(parts[0], 10), m = parts[1];
    if (isNaN(h)) return "";
    var ampm = h >= 12 ? "PM" : "AM";
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + m + " " + ampm;
  }

  /* Kept for any other callers still expecting a date-only check; task
     rows themselves now use isTaskOverdue(date, time) so a same-day
     deadline (e.g. "today 3pm") turns red the moment it passes, not only
     after the calendar date rolls over. */
  function isOverdueDate(dateStr) {
    if (!dateStr) return false;
    var now = new Date(); now.setHours(0,0,0,0);
    return new Date(dateStr + "T00:00:00") < now;
  }

  /* ── Label fixes ───────────────────────────────────────────────────────── */

  function normalizeOriginalLabels() {
    var goal = getGoalType();
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var pEl = node.parentElement;
      /* Never rewrite <style>/<script>/<template> content: the duration fixup
         below would corrupt CSS — e.g. "1.6s" -> "1.6sec" makes Chrome drop
         the whole animation declaration (this is what killed the splash
         fallback's breathing animation). */
      if (pEl && pEl.closest("[data-lt-enhancement],style,script,template,noscript")) continue;
      var t = node.nodeValue;
      if (t.indexOf("years left") !== -1 || t.indexOf("year left") !== -1) {
        node.nodeValue = t.replace(/(\d+) years? left/g, function (m, n) {
          return n + (Number(n) === 1 ? " year" : " years") + " to " + goal.word.toLowerCase();
        });
      }
      if (t.indexOf("Retire date") !== -1) node.nodeValue = t.replace(/Retire date/g, goal.dateLabel);
      if (t.indexOf("Remaining Retirement Time") !== -1) node.nodeValue = t.replace(/Remaining Retirement Time/g, "Remaining " + goal.word + " Time");
      if (t.indexOf("date of birth and retire date") !== -1) node.nodeValue = t.replace(/date of birth and retire date/g, "date of birth and " + goal.dateLabel.toLowerCase());
      if (t === "\u270F\uFE0F" || t === "\u270F\uFE0F ") {
        var oldBtn = node.parentElement;
        if (!oldBtn || oldBtn.getAttribute("data-lt-edit-replaced")) continue;
        /* The emoji picker can be filtered down to a single pencil.  In that
           state its row contains only one button, so a button-count check
           cannot distinguish it from the activity edit control.  Only the
           real control (which the app marks title="Edit") may be relabeled;
           never rewrite a selectable emoji in a picker/popover. */
        var realEditButton = oldBtn.closest("button");
        var inEmojiPicker = oldBtn.closest(
          '[role="dialog"],[role="listbox"],[role="menu"],' +
          '[data-radix-popper-content-wrapper],[data-emoji-picker],' +
          'input[placeholder*="earch"]'
        );
        if (!realEditButton || realEditButton.getAttribute("title") !== "Edit" || inEmojiPicker) continue;
        /* Guard against the emoji picker: it also contains a pencil emoji
           as one of many selectable options in a dense grid/row of emoji
           buttons. A real "edit activity" pencil button sits alone next
           to a name label — not packed among 6+ other emoji buttons in
           the same row, like a palette is. */
        var pencilRow = oldBtn.closest("button") ? oldBtn.closest("button").parentElement : oldBtn.parentElement;
        var rowButtonCount = pencilRow ? pencilRow.querySelectorAll("button").length : 0;
        if (rowButtonCount > 5) continue;
        /* Skip rows rendered in a compact/mini context (e.g. the timer's
           activity-name suggestion strip) where the name label isn't
           actually visible — showing a bare "Edit" button with no
           attached label there looks broken, so just hide it instead. */
        var nameLbl = oldBtn.previousElementSibling;
        var rowEl = oldBtn.closest('[role="button"]') || oldBtn.parentElement;
        /* If the button (or its row) isn't actually laid out yet — e.g. the
           page just mounted or a tab panel is mid-transition — offsetWidth/
           getBoundingClientRect() can read 0 even for a perfectly normal
           row. Don't make a permanent decision on unreliable data; just
           skip this pass and let the next 1.5s run re-check once layout
           has settled. */
        if (oldBtn.offsetParent === null) continue;
        var nameLblMissing = !nameLbl || !nameLbl.textContent.trim();
        var nameLblHidden  = nameLbl && nameLbl.offsetParent !== null && nameLbl.offsetWidth === 0;
        var rowWidth = rowEl ? rowEl.getBoundingClientRect().width : 0;
        var isCompact = nameLblMissing || nameLblHidden || (rowWidth > 0 && rowWidth < 120);
        if (isCompact) {
          oldBtn.style.cssText = "display:none!important";
          oldBtn.setAttribute("data-lt-edit-replaced", "1");
          continue;
        }
        var newBtn = document.createElement("button");
        newBtn.type = "button";
        newBtn.textContent = "Edit";
        newBtn.className = "lt-edit-button";
        newBtn.setAttribute("aria-label", "Edit");
        newBtn.setAttribute("data-lt-edit-replaced", "1");
        /* Forward clicks to the original hidden button so React handlers fire */
        newBtn.addEventListener("click", function (orig) {
          return function (e) { e.stopPropagation(); orig.click(); };
        }(oldBtn));
        oldBtn.style.cssText = "display:none!important";
        oldBtn.setAttribute("data-lt-edit-replaced", "1");
        oldBtn.parentNode.insertBefore(newBtn, oldBtn);
        continue;
      }
      if (/\b\d+[sm]\b/.test(t)) {
        node.nodeValue = t.replace(/\b(\d+)s\b/g, "$1sec").replace(/\b(\d+)m\b/g, "$1min");
      }
      if (t === "0h") node.nodeValue = "0 hours";
    }
    document.querySelectorAll('button[title="Edit"]:not([data-lt-edit-replaced])').forEach(function (b) {
      if (b.offsetParent === null) return;
      var nameLbl = b.previousElementSibling;
      var rowEl = b.closest('[role="button"]') || b.parentElement;
      var nameLblMissing = !nameLbl || !nameLbl.textContent.trim();
      var nameLblHidden  = nameLbl && nameLbl.offsetParent !== null && nameLbl.offsetWidth === 0;
      var rowWidth = rowEl ? rowEl.getBoundingClientRect().width : 0;
      var isCompact = nameLblMissing || nameLblHidden || (rowWidth > 0 && rowWidth < 120);
      if (isCompact) {
        b.style.cssText = "display:none!important";
        b.setAttribute("data-lt-edit-replaced", "1");
        return;
      }
      var newBtn = document.createElement("button");
      newBtn.type = "button";
      newBtn.textContent = "Edit";
      newBtn.className = "lt-edit-button";
      newBtn.setAttribute("aria-label", "Edit");
      newBtn.setAttribute("data-lt-edit-replaced", "1");
      newBtn.addEventListener("click", function (orig) {
        return function (e) { e.stopPropagation(); orig.click(); };
      }(b));
      b.style.cssText = "display:none!important";
      b.setAttribute("data-lt-edit-replaced", "1");
      b.parentNode.insertBefore(newBtn, b);
    });
  }

  var _timeValueTimer = null;

  function updateSavedTimeValueCard() {
    var label = Array.prototype.slice.call(document.querySelectorAll("p,div,span"))
      .find(function (el) {
        return el.children.length === 0 && el.textContent.trim() === "Today's time value left";
      });
    if (!label) return;
    var card = label.parentElement;
    while (card && !card.classList.contains("bg-primary") && card !== document.body) {
      card = card.parentElement;
    }
    if (!card || card === document.body) card = label.parentElement;
    if (!card || card.getAttribute("data-lt-tv-enhanced") === "1") return;

    var stored = readJson("lt_time_value_v1", null);
    if (!stored || !Number(stored.perMinute)) return;
    var pm = Number(stored.perMinute);

    card.setAttribute("data-lt-tv-enhanced", "1");

    /* Find React's big rupee amount element (text-2xl) and mark it */
    function findBigEl() {
      var ps = card.querySelectorAll("p");
      for (var j = 0; j < ps.length; j++) {
        if (ps[j].className && String(ps[j].className).indexOf("text-2xl") !== -1) {
          ps[j].setAttribute("data-lt-tv-big", "1");
          return ps[j];
        }
      }
      return null;
    }
    findBigEl();

    /* Append small status row below React's progress bar */
    var labelRow = document.createElement("div");
    labelRow.id = "lt-tv-label-row";
    labelRow.style.cssText = "display:flex;justify-content:space-between;margin-top:4px;";
    labelRow.innerHTML =
      '<span id="lt-tv-elapsed" style="font-size:11px;color:rgba(255,255,255,.65);">--</span>' +
      '<span id="lt-tv-spent" style="font-size:11px;color:rgba(255,255,255,.65);text-align:right;"></span>';
    card.appendChild(labelRow);

    if (_timeValueTimer) clearInterval(_timeValueTimer);
    function tickTimeValue() {
      var elapsedEl = document.getElementById("lt-tv-elapsed");
      var spentEl   = document.getElementById("lt-tv-spent");
      if (!elapsedEl) { clearInterval(_timeValueTimer); _timeValueTimer = null; return; }

      var now      = new Date();
      var secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      var remSec   = 86400 - secOfDay;
      var dailyHours = Number(stored.hours) || 8;
      var dailyBudget = pm * 60 * dailyHours;
      var fracLeft = remSec / 86400;
      var baseValue = dailyBudget * fracLeft;
      var pct = (secOfDay / 86400) * 100;

      /* Sum today's budget spend (resets naturally at midnight via today()) */
      var todayStr = today();
      var budgetData = readJson(BUDGET_KEY, []);
      var todaySpent = 0;
      if (Array.isArray(budgetData)) {
        for (var i = 0; i < budgetData.length; i++) {
          var item = budgetData[i];
          if (String(item.purchaseDate || "").slice(0, 10) === todayStr) {
            todaySpent += Number(item.amount) || 0;
          }
        }
      }
      var adjusted = Math.max(0, baseValue - todaySpent);

      /* Override the React big number with the adjusted value */
      var bigElem = card.querySelector("p[data-lt-tv-big]");
      if (!bigElem) bigElem = findBigEl();
      if (bigElem) {
        var newText = money(adjusted);
        if (bigElem.textContent !== newText) bigElem.textContent = newText;
      }

      elapsedEl.textContent = pct.toFixed(1) + "% elapsed";
      if (spentEl) {
        spentEl.textContent = todaySpent > 0 ? ("\u2212" + money(todaySpent) + " spent") : "";
      }
    }
    tickTimeValue();
    _timeValueTimer = setInterval(tickTimeValue, 1000);
  }

  /* ── Styles ────────────────────────────────────────────────────────────── */

  function addStyle() {
    if (injectedStyle) return;
    injectedStyle = true;
    var s = document.createElement("style");
    s.textContent = [
      /* Our injected cards (life-progress, glance, Eat the Frog, etc.) sit
         as siblings BEFORE the native app's own root wrapper, which has a
         min-height of one full screen (100dvh) so its own nav bar stays
         pinned to the bottom of the screen when there's little content.
         Once our extra cards push total page height past one screen, that
         min-height became pure dead space below the real content and above
         the nav bar (a huge blank gap that looked like broken/endless
         scroll). Removing the min-height lets that wrapper size itself to
         its actual content — nav bar just follows directly after it. */
      ".lt-authed .max-w-\\[430px\\].min-h-\\[100dvh\\]{min-height:auto!important}",
      /* #root itself also carries a hard `min-h-screen` (100vh) from the
         base stylesheet (main.css), completely separate from the wrapper
         override right above. On every OTHER tab that's harmless — #root
         is the only thing in <body> so a full-screen minimum just fills
         the viewport. But our injected cards (life-progress, glance,
         Eat the Frog) are siblings placed BEFORE #root in <body>, not
         inside it, so their height stacks on top of #root's own forced
         100vh instead of sharing it. That guarantees roughly one extra
         full screen of blank scroll under the Timer tab no matter how
         short the real content is. Let #root size to its actual content
         too, same as the wrapper above. */
      ".lt-authed #root{min-height:auto!important}",
      /* ── New bottom-nav highlight system (replaces the old grey/bg-primary/5
         tap state, which stuck visibly on mobile after tapping a tab because
         it relied on a real CSS :hover rule that touch browsers keep applied
         until the next tap elsewhere). Active tab now gets a colored icon +
         label plus a small pill/dot under it — no background box, so there's
         nothing to "stick" after a tap. Tap highlight is also killed outright
         on every nav item so there is never a grey flash again. ── */
      "nav.flex.items-stretch, nav.flex.items-stretch *{-webkit-tap-highlight-color:transparent!important}",
      "nav.flex.items-stretch a, nav.flex.items-stretch button{background:transparent!important;position:relative}",
      "nav.flex.items-stretch a:active, nav.flex.items-stretch button:active{background:transparent!important}",
      ".lt-navtab-active{position:relative}",
      ".lt-navtab-active::after{content:'';position:absolute;bottom:2px;left:50%;transform:translateX(-50%);width:16px;height:3px;border-radius:3px;background:#111114}",
      "div.fixed.bottom-0.left-0.right-0.z-50{background:#fff!important;isolation:isolate;pointer-events:auto!important}",
      /* 6 Jars salary edit button + empty state + form */
      ".lt-jars-sum-empty{color:hsl(var(--muted-foreground))!important}",
      ".lt-jars-edit-salary-btn{border:none;cursor:pointer;font-family:inherit;font-weight:800;border-radius:999px;transition:all .15s ease}",
      ".lt-jars-edit-salary-btn--big{width:100%;padding:16px;font-size:15px;background:#111114;color:#fff}",
      ".lt-jars-edit-salary-btn--small{padding:7px 12px;font-size:12px;background:hsl(var(--secondary));color:hsl(var(--foreground));border:1px solid hsl(var(--border))}",
      ".lt-form-label{display:block;font-size:12px;font-weight:700;color:hsl(var(--muted-foreground));margin-bottom:6px}",
      ".lt-form-input{width:100%;box-sizing:border-box;padding:12px 14px;font-size:16px;font-weight:700;font-family:inherit;border:1px solid hsl(var(--border));border-radius:10px;background:hsl(var(--secondary));color:hsl(var(--foreground));outline:none}",
      ".lt-form-input:focus{border-color:#111114}",
      /* edit button */
      ".lt-edit-button{display:inline-flex;align-items:center;justify-content:center;-webkit-appearance:none;appearance:none;border:1px solid rgba(0,0,0,.1);outline:none;box-shadow:none;padding:0 16px;height:36px;border-radius:999px;font-size:13px;font-weight:800;color:#111114;background:#fff;cursor:pointer;font-family:inherit;line-height:1}",
      /* saved time-value card */
      "[data-lt-enhancement='saved-value']{background:#111114!important;color:white!important;padding:16px 20px!important}",
      ".lt-value-label{font-size:10px!important;font-weight:700!important;letter-spacing:.12em!important;color:rgba(255,255,255,.55)!important;margin:0 0 4px!important}",
      ".lt-value-title{font-size:16px!important;font-weight:700!important;margin:0 0 14px!important;color:white!important}",
      ".lt-value-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px!important}",
      ".lt-value-grid strong{display:block;font-size:20px!important;color:white!important}",
      ".lt-value-grid span{display:block;font-size:11px!important;color:rgba(255,255,255,.6)!important;margin-top:3px!important}",
      ".lt-value-day-bar-wrap{margin-top:14px!important}",
      ".lt-value-day-bar-track{width:100%;height:6px;background:rgba(255,255,255,.2);border-radius:3px;overflow:hidden}",
      ".lt-value-day-bar-fill{height:100%;background:#fff;border-radius:3px;transition:width .8s linear}",
      ".lt-value-day-bar-labels{display:flex;justify-content:space-between;margin-top:5px}",
      ".lt-value-day-bar-labels span{font-size:11px!important;color:rgba(255,255,255,.65)!important}",
      /* Life Hub grid visual override -- keeps the underlying inline
         repeat(3..) style untouched so the injector can keep finding the
         grid on every pass; this class just overrides how it PAINTS. */
      ".lt-hub-grid-2col{grid-template-columns:repeat(2,1fr)!important;gap:12px!important}",
      /* Life Hub search + category filter */
      ".lt-hub-search-wrap{margin:0 0 14px}",
      ".lt-hub-search-box{position:relative;display:flex;align-items:center}",
      ".lt-hub-search-icon{position:absolute;left:14px;font-size:14px;opacity:.55;pointer-events:none}",
      ".lt-hub-search-input{width:100%;box-sizing:border-box;border:1px solid hsl(var(--border));background:hsl(var(--card));padding:11px 40px 11px 38px;border-radius:999px;font:inherit;font-size:14px;color:hsl(var(--foreground));outline:none}",
      ".lt-hub-search-input:focus{border-color:#111114}",
      ".lt-hub-search-clear{position:absolute;right:6px;width:26px;height:26px;border-radius:50%;border:none;background:hsl(var(--secondary));color:hsl(var(--muted-foreground));font-size:11px;cursor:pointer;display:none;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}",
      ".lt-hub-filter-row{display:flex;gap:8px;overflow-x:auto;margin-top:10px;padding-bottom:2px;-webkit-overflow-scrolling:touch}",
      ".lt-hub-filter-row::-webkit-scrollbar{display:none}",
      ".lt-hub-filter-chip{flex-shrink:0;border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--foreground));font-size:12px;font-weight:700;padding:7px 14px;border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      ".lt-hub-filter-chip.lt-hub-filter-active{background:#111114;border-color:#111114;color:#fff}",
      ".lt-hub-empty{text-align:center;padding:32px 16px;color:hsl(var(--muted-foreground));font-size:13px;grid-column:1/-1}",
      ".lt-hub-grid-2col{transition:opacity .3s ease}",
      ".lt-hub-grid-2col.lt-hub-ready{opacity:1}",
      /* The enhancement's search/category filter must never hide the React
         Premium tiles -- that left the heading + divider with no cards. */
      "[data-lt-premium-section] [data-lt-tile-injected]{display:flex!important}",
      /* LifeHub tiles and search are now built in React - no CSS hacks needed. */
      "#lt-lifehub-scroll-arrow{position:fixed;bottom:72px;left:50%;transform:translateX(-50%);z-index:9999;background:#1a1a2e;color:#fff;border-radius:50%;width:42px;height:42px;display:none;align-items:center;justify-content:center;box-shadow:0 2px 12px rgba(0,0,0,.35);pointer-events:none;animation:lt-lh-bounce 1.4s ease-in-out infinite}",
      "@keyframes lt-lh-bounce{0%,100%{transform:translateX(-50%) translateY(0)}50%{transform:translateX(-50%) translateY(5px)}}",
      /* Activity's page (full design: title + date, 4 stat cards, section label) */
      ".lt-act-topline{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:16px 16px 4px;flex-wrap:wrap}",
      ".lt-act-title{font-size:26px;font-weight:900;margin:0;color:hsl(var(--foreground))}",
      ".lt-act-date{font-size:12px;color:hsl(var(--muted-foreground));font-weight:600;white-space:nowrap}",
      ".lt-act-stats-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:12px 16px 4px}",
      ".lt-act-stat-card{background:hsl(var(--card));border:1px solid rgba(0,0,0,0.06);border-radius:16px;padding:14px;box-shadow:0 1px 2px rgba(0,0,0,0.04)}",
      ".lt-act-stat-icon{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;font-size:14px;margin-bottom:8px}",
      ".lt-act-stat-label{font-size:12px;color:hsl(var(--muted-foreground));margin:0 0 2px}",
      ".lt-act-stat-value{font-size:20px;font-weight:800;margin:0;color:hsl(var(--foreground))}",
      ".lt-act-stat-suffix{font-size:12px;font-weight:600;color:hsl(var(--muted-foreground));margin-left:2px}",
      ".lt-add-time-value-label{font-size:11px;font-weight:700;color:hsl(var(--muted-foreground));margin-top:2px;line-height:1.3}",
      ".lt-act-section-label{font-size:16px;font-weight:800;margin:14px 16px 8px;color:hsl(var(--foreground))}",
      /* injected tiles */
      ".lt-injected-tile{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:6px!important;cursor:pointer!important;border:none!important;background:transparent!important;padding:0!important;margin:0!important;text-align:center!important;font-family:inherit!important;-webkit-tap-highlight-color:transparent}",
      ".lt-injected-tile:active .lt-tile-icon-wrap{opacity:.75}",
      ".lt-tile-icon-wrap{width:56px!important;height:56px!important;border-radius:14px!important;background:hsl(var(--secondary))!important;display:flex!important;align-items:center!important;justify-content:center!important;font-size:24px!important;color:hsl(var(--primary))!important;margin-bottom:2px!important}",
      ".lt-tile-label{font-size:11px!important;font-weight:600!important;color:hsl(var(--foreground))!important;line-height:1.3!important;max-width:68px!important}",
      /* overlay root */
      "#lt-overlay-root{position:fixed;inset:0;z-index:2147483647;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;background:hsl(var(--background));color:hsl(var(--foreground));box-sizing:border-box;font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;animation:lt-tool-in .3s cubic-bezier(.22,.61,.36,1)}",
      /* Tools slide in from the right instead of popping (the root node is
         recreated on every open, so the animation re-runs each time). */
      "@keyframes lt-tool-in{from{transform:translateX(100%)}to{transform:translateX(0)}}",
      "@keyframes lt-tool-out{from{transform:translateX(0);opacity:1}to{transform:translateX(100%);opacity:.7}}",
      /* Shared bottom-sheet / modal motion so EVERY sheet rises and fades in
         the same way instead of popping. The dim backdrop fades, the panel
         slides up from the bottom edge. */
      "@keyframes lt-bd-in{from{opacity:0}to{opacity:1}}",
      "@keyframes lt-bd-out{to{opacity:0}}",
      "@keyframes lt-rise{from{transform:translateY(100%)}to{transform:translateY(0)}}",
      "@keyframes lt-pop{from{opacity:0;transform:translateY(16px) scale(.97)}to{opacity:1;transform:none}}",
      /* Every in-tool page/panel is drawn into a .lt-tool-shell. Animating it
         here means every tool, sub-page, form and list transition slides up
         and fades in the same way, instead of popping instantly. This runs on
         each render because the shell node is rebuilt every time. */
      "@keyframes lt-shell-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}",
      ".lt-tool-shell{animation:lt-shell-in .26s cubic-bezier(.22,.61,.36,1) both}",
      /* Re-renders (ticking a routine, adding a task) rebuild the shell and
         replayed the slide-in every time — the "tapping + refreshes the
         whole tool" feel. Only the FIRST render per overlay open animates. */
      "#lt-overlay-root[data-rendered] .lt-tool-shell{animation:none}",
      /* The FAB must live OUTSIDE .lt-tool-shell: the shell's `both` fill
         keeps transform:translateY(0) on it, and a transformed ancestor
         becomes the containing block for position:fixed — pinning the +
         to the bottom of the scrolling CONTENT instead of the screen. */
      /* Closing mirror: tools and their shells slide out together. */
      "#lt-overlay-root[data-lt-closing] .lt-tool-shell{animation:lt-shell-out .2s ease-in forwards}",
      "@keyframes lt-shell-out{to{opacity:0;transform:translateY(10px)}}",
      ".lt-tool-shell{max-width:700px;margin:0 auto;padding:calc(18px + env(safe-area-inset-top, 0px)) 20px calc(100px + env(safe-area-inset-bottom, 0px));box-sizing:border-box;width:100%;overflow-x:clip}",
      /* Classic borderless header — Back link on top, plain kicker, title, description */
      ".lt-tool-top{display:flex;flex-direction:column;align-items:flex-start;gap:12px;margin:0 0 18px;color:#111114}",
      ".lt-tool-kicker{display:inline-flex;align-items:center;gap:7px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:hsl(var(--muted-foreground));font-weight:700;margin:0 0 7px}",
      ".lt-tool-kicker::before{content:'';width:5px;height:5px;border-radius:50%;background:#111114;flex-shrink:0}",
      ".lt-tool-heading{font-size:26px;line-height:1.18;font-weight:700;margin:0;letter-spacing:-.015em;color:#111114}",
      ".lt-tool-description{font-size:13.5px;line-height:1.55;color:hsl(var(--muted-foreground));margin:7px 0 0;max-width:460px}",
      ".lt-tool-close,.lt-tool-primary,.lt-tool-secondary,.lt-tool-danger{border:1px solid rgba(17,17,20,.14);padding:10px 16px;font-weight:700;font-size:13px;cursor:pointer;border-radius:999px;background:#fff;color:#111114;white-space:nowrap;transition:transform .1s,box-shadow .15s;-webkit-tap-highlight-color:transparent}",
      ".lt-tool-close{flex-shrink:0;align-self:flex-start;border:1px solid rgba(17,17,20,.16);background:#fff;color:#111114;padding:9px 16px;border-radius:999px;font-weight:700;font-size:13px;box-shadow:0 1px 3px rgba(0,0,0,.07);letter-spacing:.01em}",
      /* Clean circular back arrow — the old "← Back" pill read as a link. */
      ".lt-tool-close,.lt-rlib-back{width:46px!important;height:46px!important;min-height:0!important;padding:0!important;border-radius:50%!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;font-size:0!important;box-shadow:0 2px 6px rgba(0,0,0,.08)!important}",
      /* Arrow drawn as a stroked SVG so it is bold and optically CENTRED in
         the circle (a text arrow sits low and looks thin). */
      ".lt-tool-close::before,.lt-rlib-back::before{content:''!important;display:block!important;width:22px!important;height:22px!important;background:center/contain no-repeat url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111114' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12H5M11 18l-6-6 6-6'/%3E%3C/svg%3E\")!important}",
      ".lt-tool-close:active,.lt-rlib-back:active{transform:scale(.93)}",
      ".lt-tool-primary{background:#111114;color:#fff;border-color:#111114;box-shadow:0 2px 6px rgba(17,17,20,.22)}",
      ".lt-tool-secondary{background:#fff;box-shadow:0 1px 2px rgba(17,17,20,.07)}",
      ".lt-tool-danger{color:#DC2626;border-color:rgba(220,38,38,.35);background:#FEF2F2;box-shadow:0 1px 2px rgba(220,38,38,.1)}",
      ".lt-cancel-btn{background:#fff!important;border-color:#F1C7C7!important;color:#DC2626!important;box-shadow:none!important}",
      ".lt-tool-close:active,.lt-tool-primary:active,.lt-tool-secondary:active,.lt-tool-danger:active{transform:translateY(1px);box-shadow:none}",
      ".lt-tool-card{border:1px solid rgba(17,17,20,.2);background:#fff;padding:18px;border-radius:18px;margin-bottom:14px;box-shadow:0 1px 3px rgba(17,17,20,.05);word-break:break-word}",
      ".lt-card-title{font-weight:800;font-size:16px;margin:0 0 12px;letter-spacing:-.01em;color:#111114;display:flex;align-items:center;gap:9px}",
      ".lt-card-title::before{content:'';width:4px;height:15px;background:#111114;border-radius:2px;flex-shrink:0}",
      ".lt-card-subtitle{font-size:12px;line-height:1.5;color:hsl(var(--muted-foreground));margin:-6px 0 14px}",
      ".lt-summary-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px}",
      ".lt-summary-card{border:1px solid rgba(17,17,20,.2);background:#fff;padding:12px 10px;border-radius:14px;box-shadow:0 1px 3px rgba(17,17,20,.05)}",
      ".lt-summary-card small{display:block;text-transform:uppercase;letter-spacing:.07em;font-size:8.5px;color:hsl(var(--muted-foreground));font-weight:800;line-height:1.25}",
      /* Numbers shrink to fit and wrap to a second line if a value is too
         wide for its box, so the full money amount is always visible. */
      ".lt-summary-card strong{display:block;font-size:15px;margin-top:5px;font-weight:800;color:#111114;line-height:1.15;overflow-wrap:anywhere;word-break:break-word;font-variant-numeric:tabular-nums}",
      ".lt-summary-count strong{font-size:12px;color:hsl(var(--muted-foreground))}",
      ".lt-budget-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}",
      ".lt-budget-actions input{flex:1;min-width:140px;border:1px solid hsl(var(--border));background:#fff;padding:10px 12px;border-radius:12px;color:#111114;font:inherit;font-size:13px;font-weight:600;box-sizing:border-box;-webkit-tap-highlight-color:transparent}",
      /* Expense list — compact cards: name + amount on one line, then a
         meta line (date · category · payment), extra details, actions. */
      ".lt-budget-list{display:flex;flex-direction:column;gap:10px}",
      ".lt-eb-row{border:1px solid rgba(17,17,20,.1);background:#fff;border-radius:14px;padding:11px 13px;box-shadow:0 1px 3px rgba(17,17,20,.05)}",
      ".lt-eb-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px}",
      ".lt-eb-name{font-size:14px;font-weight:800;color:#111114;line-height:1.25;overflow-wrap:anywhere;flex:1;min-width:0}",
      ".lt-eb-amt{font-size:14px;font-weight:800;color:#111114;white-space:nowrap;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:right}",
      ".lt-eb-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:7px}",
      ".lt-eb-meta-bit{font-size:11px;font-weight:700;color:hsl(var(--muted-foreground));white-space:nowrap}",
      ".lt-eb-extra{margin-top:6px;font-size:11.5px;font-weight:600;color:hsl(var(--muted-foreground));line-height:1.45;overflow-wrap:anywhere}",
      ".lt-eb-actions{display:flex;gap:8px;margin-top:10px}",
      ".lt-eb-actions .lt-tool-secondary,.lt-eb-actions .lt-tool-danger{flex:1;padding:8px 10px;font-size:12px}",
      ".lt-tag{display:inline-block;padding:3px 9px;border:1px solid rgba(17,17,20,.1);border-radius:8px;background:#D1FAE5;color:#047857;font-size:10px;font-weight:800;white-space:nowrap}",
      ".lt-tag.blue{background:#DBEAFE;color:#1D4ED8}",
      ".lt-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}",
      ".lt-field{display:flex;flex-direction:column;gap:6px}",
      ".lt-field.full{grid-column:1/-1}",
      ".lt-field label{font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:hsl(var(--muted-foreground))}",
      ".lt-field input,.lt-field select,.lt-field textarea{width:100%;box-sizing:border-box;border:1px solid rgba(17,17,20,.28);background:#fff;padding:11px 13px;border-radius:12px;color:#111114;font:inherit;font-size:15px;font-weight:600;transition:box-shadow .12s,border-color .12s;-webkit-tap-highlight-color:transparent}",
      ".lt-field input:focus,.lt-field select:focus,.lt-field textarea:focus{outline:none;border-color:#111114;box-shadow:0 0 0 3px rgba(17,17,20,.07)}",
      ".lt-field textarea{min-height:70px;resize:vertical}",
      /* Real dropdown for Category — custom chevron so it reads as a picker. */
      ".lt-dropdown{appearance:none;-webkit-appearance:none;background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23111114' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>\");background-repeat:no-repeat;background-position:right 12px center;padding-right:36px}",
      /* Greyed-out + locked state when \"No validation\" is ticked. */
      ".lt-field.locked input{background:hsl(var(--secondary));color:hsl(var(--muted-foreground));border-color:rgba(17,17,20,.15);opacity:.75}",
      ".lt-check{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:#111114;padding:5px 0;grid-column:1/-1}",
      ".lt-form-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}",
      ".lt-calc-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}",
      ".lt-calc-result{background:linear-gradient(180deg,#fff 0%,hsl(var(--secondary)) 100%);color:#111114;border:1px solid rgba(17,17,20,.08);border-radius:20px;padding:20px;margin-bottom:16px;box-shadow:0 6px 20px rgba(17,17,20,.07)}",
      ".lt-calc-result small{display:block;color:hsl(var(--muted-foreground));font-size:10px;text-transform:uppercase;letter-spacing:.12em;font-weight:800}",
      ".lt-calc-result strong{display:block;font-size:32px;margin-top:6px;font-weight:800;color:#111114}",
      ".lt-calc-result p{font-size:12.5px;color:hsl(var(--muted-foreground));margin:8px 0 0;line-height:1.5}",
      ".lt-history-row{display:flex;justify-content:space-between;gap:12px;border-top:1.5px dashed rgba(17,17,20,.14);padding:11px 0;font-size:13px;font-weight:600}",
      ".lt-history-row:first-of-type{border-top:none;padding-top:0}",
      ".lt-empty{text-align:center;padding:30px 18px;color:hsl(var(--muted-foreground));font-size:13px;font-weight:700;border:1.5px dashed rgba(17,17,20,.16);border-radius:16px;background:hsl(var(--secondary))}",
      "@media(max-width:500px){.lt-summary-grid{grid-template-columns:1fr 1fr}.lt-form-grid,.lt-calc-grid{grid-template-columns:1fr}.lt-field.full{grid-column:auto}}",

      /* ── KnowledgeGram ──────────────────────────────────────────────────── */
      /* Overlay in gram mode: no inner scrollbar — feed handles its own */
      "#lt-overlay-root.lt-gram-mode{overflow:hidden!important;background:#000!important;padding:0!important}",
      /* Top bar */
      ".lt-gram-topbar{position:absolute;top:0;left:0;right:0;z-index:10;display:flex;align-items:center;justify-content:space-between;padding:env(safe-area-inset-top,14px) 16px 12px;background:linear-gradient(to bottom,rgba(0,0,0,.65) 0%,transparent 100%);pointer-events:none}",
      ".lt-gram-topbar *{pointer-events:auto}",
      ".lt-gram-back-btn{background:none;border:none;cursor:pointer;padding:6px;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}",
      ".lt-gram-topbar-title{color:#fff;font-size:17px;font-weight:700;letter-spacing:.01em}",
      /* Feed scroll-snap container */
      ".lt-gram-feed{height:100%;overflow-y:scroll;scroll-snap-type:y mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}",
      ".lt-gram-feed::-webkit-scrollbar{display:none}",
      /* Each slide */
      ".lt-gram-slide{height:100vh;scroll-snap-align:start;scroll-snap-stop:always;position:relative;background:#000;display:flex;align-items:center;justify-content:center;overflow:hidden}",
      ".lt-gram-img{width:100%;height:100%;object-fit:contain;display:block;-webkit-user-drag:none;user-select:none}",
      /* Right action bar */
      ".lt-gram-actions{position:absolute;right:12px;bottom:100px;display:flex;flex-direction:column;align-items:center;gap:22px;z-index:5}",
      ".lt-gram-action{display:flex;flex-direction:column;align-items:center;gap:4px}",
      ".lt-gram-action-btn{background:rgba(0,0,0,0.5);border:none;cursor:pointer;padding:10px;border-radius:50px;display:flex;flex-direction:column;align-items:center;gap:4px;-webkit-tap-highlight-color:transparent;min-width:52px}",
      ".lt-gram-action-btn:active{opacity:.7}",
      ".lt-gram-action-count{color:#fff;font-size:12px;font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,1)}",
      /* Share / Save buttons reuse the same round-button look above.
         The saving state just dims + disables the button briefly while
         the watermarked image is being generated on <canvas>. */
      ".lt-gram-action-btn.lt-gram-saving{opacity:.55;pointer-events:none}",
      /* Block the browser's own long-press "Save image"/"Copy image" menu
         (mainly iOS Safari) on the raw <img> so the only way to actually
         get the picture out of the app is through the Save/Share buttons
         below, which always burn the minutics.com watermark into the
         exported pixels first via canvas. Without this a long-press could
         save the original, un-watermarked file straight from the DOM. */
      ".lt-gram-img{-webkit-touch-callout:none}",

      /* ── Tasks ──────────────────────────────────────────────────────────── */
      ".lt-tasks-section{margin-bottom:8px}",
      ".lt-tasks-section-label{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;padding:16px 16px 6px;color:hsl(var(--muted-foreground))}",
      ".lt-task-item{display:flex;align-items:center;gap:12px;padding:13px 16px;border-bottom:1px solid hsl(var(--border));border-left:3px solid transparent;-webkit-tap-highlight-color:transparent;transition:background .15s}",
      ".lt-task-item:last-child{border-bottom:none}",
      ".lt-task-item.lt-task-overdue{background:rgba(255,59,48,.07);border-left-color:#ff3b30}",
      ".lt-task-check{width:24px;height:24px;border-radius:50%;border:2px solid hsl(var(--border));background:transparent;cursor:pointer;flex-shrink:0;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent;transition:all .15s}",
      ".lt-task-check.lt-task-checked{background:#34c759;border-color:#34c759}",
      ".lt-task-check.lt-task-check-overdue{border-color:#ff3b30}",
      ".lt-task-body{flex:1;min-width:0}",
      ".lt-task-title{display:block;font-size:15px;color:hsl(var(--foreground));line-height:1.35}",
      ".lt-task-title.lt-task-done{text-decoration:line-through;color:hsl(var(--muted-foreground))}",
      ".lt-task-date{display:block;font-size:12px;font-weight:700;margin-top:3px;color:#8e8e93;letter-spacing:.02em}",
      ".lt-task-date.lt-overdue{color:#ff3b30;font-weight:800}",
      ".lt-task-date-flag{display:inline-block;font-size:14px;margin-right:3px;vertical-align:middle;line-height:1}",
      ".lt-task-queued-badge{display:inline-block;font-size:10px;font-weight:700;color:#f5a623;background:rgba(245,166,35,.12);border:1px solid rgba(245,166,35,.25);border-radius:8px;padding:1px 7px;margin-top:3px;letter-spacing:.02em}",
      ".lt-task-notes{display:block;font-size:11px;color:hsl(var(--muted-foreground));margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".lt-task-expand{background:none;border:none;color:hsl(var(--muted-foreground));cursor:pointer;padding:4px;flex-shrink:0;display:flex;align-items:center;-webkit-tap-highlight-color:transparent}",
      ".lt-task-expand:active{color:hsl(var(--foreground))}",
      ".lt-task-item.lt-task-expanded .lt-task-title{white-space:normal;word-break:break-word}",
      ".lt-task-item.lt-task-expanded .lt-task-notes{white-space:normal;word-break:break-word;overflow:visible;text-overflow:unset}",
      ".lt-task-star{background:none;border:none;color:hsl(var(--muted-foreground));cursor:pointer;padding:6px;flex-shrink:0;display:flex;align-items:center;-webkit-tap-highlight-color:transparent}",
      ".lt-task-star.lt-task-starred{color:#f5a623}",
      ".lt-task-star:active{transform:scale(.9)}",
      ".lt-task-del{background:none;border:none;color:hsl(var(--muted-foreground));cursor:pointer;padding:6px;flex-shrink:0;display:flex;align-items:center;-webkit-tap-highlight-color:transparent}",
      ".lt-task-del:active{color:hsl(var(--destructive))}",
      ".lt-tasks-section-card{background:hsl(var(--card));border:1px solid hsl(var(--border));border-radius:14px;margin-bottom:12px;overflow:hidden}",
      ".lt-tasks-scroll-hint{text-align:center;padding:8px 0;color:hsl(var(--muted-foreground));opacity:.5;animation:lt-scroll-bounce 1.5s ease-in-out infinite}",
      "@keyframes lt-scroll-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(4px)}}",
      ".lt-tasks-completed-toggle{width:100%;text-align:left;background:none;border:none;cursor:pointer;padding:13px 16px;display:flex;align-items:center;justify-content:space-between;color:hsl(var(--muted-foreground));font-size:13px;font-weight:600;-webkit-tap-highlight-color:transparent}",
      ".lt-tasks-empty-state{text-align:center;padding:48px 24px;color:hsl(var(--muted-foreground))}",
      ".lt-tasks-empty-icon{font-size:48px;margin-bottom:12px;opacity:.35}",
      ".lt-tasks-empty-title{font-size:17px;font-weight:700;margin:0 0 6px;color:hsl(var(--foreground))}",
      ".lt-tasks-empty-sub{font-size:13px;margin:0}",
      /* FAB */
      ".lt-tasks-fab{position:fixed;bottom:calc(100px + env(safe-area-inset-bottom, 0px));right:20px;width:56px;height:56px;border-radius:50%;background:#111114;color:white;font-size:30px;font-weight:300;border:none;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;z-index:2147483000;-webkit-tap-highlight-color:transparent;line-height:1}",
      ".lt-routine-lib-fab{position:fixed;bottom:calc(28px + env(safe-area-inset-bottom, 0px));right:20px;width:56px;height:56px;border-radius:50%;background:#111114;color:#FCD34D;font-size:24px;border:none;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;z-index:2147483000;-webkit-tap-highlight-color:transparent;transition:transform .1s ease}",
      ".lt-routine-lib-fab:active{transform:scale(.92)}",
      /* ── Routine Library (premium preset page) ─────────────────────────────
         Full-screen sub-page inside the tool, themed like the rest of the
         app (light cream). Slides UP on open and DOWN on close — both
         directions animated (the closing class swaps the animation and JS
         removes the node on animationend). */
      ".lt-rlib{position:fixed;inset:0;z-index:2147483300;display:flex;flex-direction:column;background:linear-gradient(170deg,#fdfbf7 0%,#f7f2e8 55%,#f0e9db 100%);animation:lt-rlib-in .34s cubic-bezier(.22,.61,.36,1);overscroll-behavior:contain}",
      "@keyframes lt-rlib-in{from{transform:translateY(100%);opacity:.3}to{transform:translateY(0);opacity:1}}",
      ".lt-rlib.lt-rlib-closing{animation:lt-rlib-out .26s ease-in forwards}",
      "@keyframes lt-rlib-out{to{transform:translateY(100%);opacity:0}}",
      ".lt-rlib-head{display:flex;align-items:center;gap:12px;padding:calc(18px + env(safe-area-inset-top, 0px)) 18px 14px;border-bottom:1px solid hsl(var(--border))}",
      ".lt-rlib-back{flex-shrink:0;display:flex;align-items:center;gap:6px;background:hsl(var(--card));border:1px solid hsl(var(--border));color:hsl(var(--foreground));font:inherit;font-size:12px;font-weight:800;padding:9px 14px;border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      ".lt-rlib-back:active{background:hsl(var(--muted))}",
      ".lt-rlib-headmeta{flex:1;min-width:0}",
      ".lt-rlib-title{margin:0;font-size:16px;font-weight:900;color:hsl(var(--foreground));letter-spacing:.01em}",
      ".lt-rlib-sub{margin:2px 0 0;font-size:11px;color:hsl(var(--muted-foreground));font-weight:600}",
      ".lt-rlib-badge{flex-shrink:0;font-size:9px;font-weight:900;letter-spacing:.14em;color:#78350F;background:linear-gradient(135deg,#FCD34D,#F59E0B);padding:5px 10px;border-radius:999px}",
      ".lt-rlib-grid{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;padding:14px 14px calc(20px + env(safe-area-inset-bottom, 0px));display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;align-content:start}",
      ".lt-rlib-box{display:flex;flex-direction:column;background:hsl(var(--card));border:1px solid hsl(var(--border));border-radius:18px;padding:14px 14px 13px;box-shadow:0 6px 18px rgba(17,17,20,.06)}",
      ".lt-rlib-box.applied{border-color:rgba(245,158,11,.6);box-shadow:0 0 0 3px rgba(245,158,11,.14),0 6px 18px rgba(17,17,20,.08)}",
      ".lt-rlib-top{display:flex;align-items:flex-start;gap:10px}",
      ".lt-rlib-emoji{flex-shrink:0;width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:21px;background:linear-gradient(135deg,rgba(252,211,77,.42),rgba(245,158,11,.22));border:1px solid rgba(245,158,11,.4)}",
      ".lt-rlib-meta{flex:1;min-width:0}",
      ".lt-rlib-name{margin:0;font-size:14px;font-weight:800;color:hsl(var(--foreground))}",
      ".lt-rlib-desc{margin:3px 0 0;font-size:11px;line-height:1.45;color:hsl(var(--muted-foreground));font-weight:500}",
      ".lt-rlib-slots{margin:11px 0 10px;font-size:10px;font-weight:800;letter-spacing:.06em;color:#b45309;text-transform:uppercase}",
      ".lt-rlib-apply{margin-top:18px;border:none;border-radius:999px;padding:11px 18px;font:inherit;font-size:12.5px;font-weight:900;letter-spacing:.03em;color:#fff;background:#111114;cursor:pointer;-webkit-tap-highlight-color:transparent;box-shadow:0 8px 20px -8px rgba(0,0,0,.35);transition:transform .08s ease,background .15s ease}",
      ".lt-rlib-apply:active{transform:scale(.96)}",
      ".lt-rlib-apply.applied{background:hsl(var(--muted));color:hsl(var(--muted-foreground));box-shadow:none;cursor:default}",
      /* Toast (library apply confirmation) */
      ".lt-toast{position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top, 0px));transform:translate(-50%,-16px);background:#111114;color:#fff;font-size:13px;font-weight:700;padding:11px 18px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.28);opacity:0;transition:opacity .25s ease,transform .25s ease;z-index:2147483647;pointer-events:none;max-width:88vw;text-align:center}",
      ".lt-toast.show{opacity:1;transform:translate(-50%,0)}",
      ".lt-tasks-fab:active{opacity:.85;transform:scale(.96)}",
      /* Add-task bottom sheet — styled like the Activity edit bottom sheet:
         soft grabber, icon+title header, rounded inputs, Cancel/Save pills. */
      ".lt-tasks-sheet{position:fixed;bottom:0;left:0;right:0;background:hsl(var(--card));border-radius:26px 26px 0 0;padding:12px 20px calc(22px + env(safe-area-inset-bottom, 0px));box-shadow:0 -8px 34px rgba(0,0,0,.16);transform:translateY(110%);transition:transform .35s cubic-bezier(.32,.72,0,1);z-index:2147483100;box-sizing:border-box;max-width:480px;margin:0 auto;border:1.5px solid rgba(17,17,20,.55);border-bottom:none}",
      ".lt-tasks-sheet-handle{width:42px;height:5px;background:rgba(17,17,20,.16);border-radius:3px;margin:0 auto 14px;cursor:grab;touch-action:none;-webkit-tap-highlight-color:transparent}",
      ".lt-sheet-head{display:flex;align-items:center;gap:12px;padding:2px 2px 16px}",
      ".lt-sheet-head-icon{width:46px;height:46px;border-radius:50%;background:hsl(var(--secondary));border:1px solid hsl(var(--border));display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0}",
      ".lt-sheet-head-title{font-size:16px;font-weight:800;color:hsl(var(--foreground));margin:0;line-height:1.3}",
      ".lt-sheet-head-sub{font-size:12px;color:hsl(var(--muted-foreground));margin:2px 0 0}",
      ".lt-sheet-actions{display:flex;gap:10px;margin-top:16px}",
      ".lt-sheet-cancel{flex:1;background:hsl(var(--card));color:#DC2626;border:1px solid #FECACA;border-radius:999px;padding:13px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent;transition:background .15s}",
      ".lt-sheet-cancel:active{background:#FEF2F2}",
      ".lt-tasks-sheet-title{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:hsl(var(--muted-foreground));margin:0 0 12px}",
      ".lt-tasks-sheet-main{font-size:16px;width:100%;border:1.5px solid hsl(var(--border));background:hsl(var(--muted));color:hsl(var(--foreground));font-family:inherit;font-weight:600;padding:13px 14px;border-radius:14px;outline:none;caret-color:hsl(var(--primary));margin-bottom:14px;box-sizing:border-box;transition:border-color .15s}",
      ".lt-tasks-sheet-main:focus{border-color:#111114}",
      ".lt-tasks-sheet-main::placeholder{color:hsl(var(--muted-foreground));font-weight:500}",
      /* Groups a set of sheet-rows into one soft card (e.g. the whole
         Deadline block: an optional day + an optional time together). */
      ".lt-sheet-group{background:hsl(var(--muted));border:1px solid hsl(var(--border));border-radius:14px;padding:2px 12px;margin-bottom:14px}",
      ".lt-sheet-group-title{display:flex;align-items:center;justify-content:space-between;padding:10px 0 2px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:hsl(var(--muted-foreground))}",
      ".lt-sheet-group-clear{background:none;border:none;color:#0369A1;font-size:11px;font-weight:800;cursor:pointer;padding:2px 0;font-family:inherit;text-transform:none;letter-spacing:normal;-webkit-tap-highlight-color:transparent}",
      ".lt-sheet-group-hint{font-size:11px;color:hsl(var(--muted-foreground));margin:0 0 10px;font-weight:600}",
      ".lt-tasks-sheet-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid hsl(var(--border))}",
      ".lt-sheet-group .lt-tasks-sheet-row{border-top:1px solid hsl(var(--border));padding:11px 0}",
      ".lt-sheet-group .lt-tasks-sheet-row:first-child{border-top:none}",
      ".lt-tasks-sheet-row-label{font-size:12px;font-weight:700;color:hsl(var(--muted-foreground));flex-shrink:0;width:44px}",
      ".lt-tasks-sheet-date{flex:1;border:1.5px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--foreground));font:inherit;font-size:14px;font-weight:700;outline:none;padding:9px 12px;border-radius:12px;box-sizing:border-box}",
      ".lt-tasks-sheet-notes{font-size:14px;width:100%;border:1.5px solid hsl(var(--border));background:hsl(var(--muted));color:hsl(var(--foreground));font-family:inherit;font-weight:500;padding:12px 14px;border-radius:14px;outline:none;caret-color:hsl(var(--primary));box-sizing:border-box}",
      ".lt-tasks-sheet-notes::placeholder{color:hsl(var(--muted-foreground))}",
      ".lt-tasks-sheet-submit{margin-top:14px;width:100%;background:#111114;color:white;border:none;border-radius:999px;padding:14px;font-size:15px;font-weight:800;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent;box-shadow:0 6px 16px rgba(0,0,0,.15)}",
      ".lt-sheet-actions .lt-tasks-sheet-submit{flex:1;width:auto;margin-top:0}",
      ".lt-tasks-sheet-submit:active{opacity:.85;transform:scale(.99)}",
      ".lt-tasks-sheet-dismiss{position:absolute;top:0;left:0;right:0;bottom:0;z-index:29;background:rgba(0,0,0,.25)}",

      /* ── 6 Jars System ───────────────────────────────────────────────── */
      ".lt-jars-summary{display:flex;gap:10px;margin-bottom:12px}",
      ".lt-jars-sum-item{flex:1;background:#fff;border:1px solid rgba(0,0,0,.06);border-radius:14px;padding:13px;box-shadow:0 1px 3px rgba(0,0,0,.04)}",
      ".lt-jars-sum-label{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:hsl(var(--muted-foreground));margin:0 0 4px}",
      ".lt-jars-sum-val{display:block;font-size:18px;font-weight:900;color:hsl(var(--foreground));margin:0}",
      ".lt-jars-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-bottom:16px}",
      ".lt-jar-card{background:hsl(var(--card));border:1px solid hsl(var(--border));border-radius:16px;padding:14px 10px 12px;display:flex;flex-direction:column;align-items:center;gap:5px}",
      ".lt-jar-body-wrap{position:relative;width:64px;height:96px;background-image:url('assets/icons/jar-savings.png');background-size:contain;background-repeat:no-repeat;background-position:center}",
      /* Track marks the jar's actual glass interior — measured directly from
         the jar photo: lid/shoulder ends ~37% down, straight glass walls run
         to ~78% down before the bottom curves in, glass walls sit at ~17%/16%
         from the left/right edges. Using guessed numbers here previously let
         the liquid box spill out below the visible jar. */
      ".lt-jar-track{display:none}",
      ".lt-jar-liquid{position:absolute;bottom:0;left:0;right:0;height:0%;opacity:.78;transition:height 1.6s cubic-bezier(.4,0,.2,1)}",
      ".lt-jar-shine{position:absolute;top:6px;left:6px;width:5px;height:14px;background:rgba(255,255,255,.4);border-radius:3px;transform:rotate(-15deg);pointer-events:none}",
      ".lt-jar-bubble{position:absolute;bottom:8px;right:6px;width:4px;height:4px;background:rgba(255,255,255,.5);border-radius:50%;animation:lt-jar-bob 2.2s ease-in-out infinite}",
      "@keyframes lt-jar-bob{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(-7px);opacity:.1}}",
      ".lt-jar-pct-pill{display:inline-block;color:#fff;border-radius:20px;padding:2px 8px;font-size:10px;font-weight:800;margin-top:2px}",
      ".lt-jar-name{font-size:11px;font-weight:800;color:hsl(var(--foreground));text-align:center;margin:0;line-height:1.2}",
      ".lt-jar-saved{font-size:16px;font-weight:900;color:hsl(var(--foreground));margin:0}",
      ".lt-jar-monthly{font-size:10px;color:hsl(var(--muted-foreground));margin:0;font-weight:600}",
      ".lt-jars-settings-btn{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;background:hsl(var(--secondary));border:1px solid hsl(var(--border));border-radius:12px;padding:13px 16px;font-size:14px;font-weight:700;color:hsl(var(--foreground));cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent;margin-bottom:2px}",
      ".lt-jars-settings-btn:active{opacity:.8}",
      ".lt-jar-set-row{display:flex;align-items:center;gap:10px;padding:12px 2px;border-bottom:1px solid hsl(var(--border))}",
      ".lt-jar-set-row:last-child{border-bottom:none}",
      ".lt-jar-swatch{width:13px;height:13px;border-radius:50%;flex-shrink:0}",
      ".lt-jar-set-name{flex:1;border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));padding:8px 10px;border-radius:8px;font:inherit;font-size:13px}",
      ".lt-jar-set-pct{border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));padding:8px;border-radius:8px;font:inherit;font-size:13px;font-weight:700;width:56px;text-align:center}",

      /* ── Routine Trackers ────────────────────────────────────────────── */
      ".lt-routine-resetnote{font-size:11px;color:hsl(var(--muted-foreground));margin:-4px 0 14px;font-weight:600}",
      ".lt-routine-list{display:flex;flex-direction:column;gap:14px;margin-bottom:16px}",
      ".lt-routine-item{display:flex;flex-direction:column;gap:10px;background:hsl(var(--card));border:1px solid hsl(var(--border));border-radius:20px;padding:18px 18px 16px;min-height:96px;-webkit-tap-highlight-color:transparent;box-shadow:0 1px 2px rgba(0,0,0,.04)}",
      ".lt-routine-item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      ".lt-routine-timerange{display:inline-block;font-size:13px;font-weight:800;letter-spacing:.2px;color:#0369A1;background:#E0F2FE;padding:6px 12px;border-radius:999px;line-height:1.2}",
      ".lt-routine-circle{flex-shrink:0;width:34px;height:34px;border-radius:50%;border:2px solid hsl(var(--border));display:flex;align-items:center;justify-content:center;cursor:pointer;background:transparent;color:transparent;font-size:16px;font-weight:900;transition:background .15s,border-color .15s,color .15s}",
      ".lt-routine-circle.done{background:#0369A1;border-color:#0369A1;color:#fff}",
      ".lt-routine-body{flex:1;min-width:0;cursor:pointer}",
      ".lt-routine-name{font-size:19px;font-weight:800;color:hsl(var(--foreground));margin:0;line-height:1.3}",
      ".lt-routine-name.done{text-decoration:line-through;color:hsl(var(--muted-foreground))}",
      ".lt-routine-time{font-size:12px;font-weight:700;color:#0369A1;margin:2px 0 0}",
      ".lt-routine-edit-hint{flex-shrink:0;font-size:11px;color:hsl(var(--muted-foreground));font-weight:600;align-self:flex-end}",
      ".lt-routine-sheet-delete{margin-top:10px;width:100%;background:transparent;color:#dc2626;border:1px solid #dc2626;border-radius:12px;padding:12px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent}",
      ".lt-routine-sheet-delete:active{opacity:.8}",
      /* Routine poll-card look (WhatsApp-poll inspired) + multi-row add sheet + clock picker */
      ".lt-routine-poll{background:#e9fbe0;border:1px solid #cdeec0;border-radius:18px;padding:14px 14px 6px;margin-bottom:16px}",
      ".lt-routine-poll-q{font-size:15px;font-weight:800;color:#1a1a1a;margin:0 0 2px}",
      ".lt-routine-poll-sub{font-size:11px;color:#6b8f5c;font-weight:600;margin:0 0 12px;display:flex;align-items:center;gap:5px}",
      ".lt-routine-poll-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #d7ecc9}",
      ".lt-routine-poll-row:first-of-type{border-top:none}",
      ".lt-routine-poll-tick{flex-shrink:0;width:26px;height:26px;border-radius:50%;border:2px solid #9fc98a;display:flex;align-items:center;justify-content:center;cursor:pointer;background:#fff;color:transparent;font-size:14px;font-weight:900;transition:background .15s,border-color .15s,color .15s}",
      ".lt-routine-poll-tick.done{background:#25b356;border-color:#25b356;color:#fff}",
      ".lt-routine-poll-tick.locked{opacity:.45;cursor:not-allowed}",
      ".lt-routine-poll-body{flex:1;min-width:0;cursor:pointer}",
      ".lt-routine-poll-name{font-size:15px;font-weight:700;color:#1a1a1a;margin:0;line-height:1.3}",
      ".lt-routine-poll-name.done{text-decoration:line-through;color:#7c9a72}",
      ".lt-routine-poll-time{font-size:11.5px;font-weight:700;color:#3f8f2d;margin:2px 0 0}",
      /* Routine Edit now mirrors the My Tasks icon button (same transparent
         background, muted colour, tap scale) instead of a plain text link. */
      ".lt-routine-poll-edit{background:none;border:none;color:hsl(var(--muted-foreground));cursor:pointer;padding:6px;flex-shrink:0;display:flex;align-items:center;-webkit-tap-highlight-color:transparent}",
      ".lt-routine-poll-edit:active{color:hsl(var(--foreground));transform:scale(.9)}",
      ".lt-routine-draftlist{display:flex;flex-direction:column;gap:14px;max-height:48vh;overflow-y:auto;-webkit-overflow-scrolling:touch;margin-bottom:6px;padding:2px 2px 4px}",
      ".lt-routine-draftrow{border:1px solid hsl(var(--border));border-radius:18px;padding:16px 16px 15px;position:relative;background:hsl(var(--card));box-shadow:0 2px 10px rgba(0,0,0,.05)}",
      ".lt-routine-draftrow-remove{position:absolute;top:9px;right:9px;width:26px;height:26px;z-index:3;display:flex;align-items:center;justify-content:center;background:hsl(var(--muted));border:1px solid hsl(var(--border));border-radius:50%;color:hsl(var(--muted-foreground));font-size:12px;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent}",
      ".lt-routine-draftrow-remove:active{opacity:.65}",
      /* Name row: emoji slot + input. The input reserves room for the ✕
         button (top-right) so the cross never sits on top of the text. */
      ".lt-routine-namewrap{display:flex;align-items:center;gap:9px;margin-bottom:12px}",
      ".lt-routine-namewrap .lt-routine-name-input{flex:1;min-width:0;margin-bottom:0}",
      ".lt-routine-draftrow .lt-routine-name-input{padding-right:44px}",
      ".lt-routine-emoji{flex-shrink:0;width:46px;height:46px;border-radius:14px;border:1.5px dashed hsl(var(--border));background:hsl(var(--muted));color:hsl(var(--muted-foreground));font-size:19px;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;font-family:inherit;padding:0;-webkit-tap-highlight-color:transparent;transition:transform .1s ease,background .15s ease}",
      ".lt-routine-emoji:active{transform:scale(.93);background:hsl(var(--border))}",
      ".lt-sheet-head-icon-btn{cursor:pointer;font-family:inherit;padding:0;appearance:none;-webkit-appearance:none;-webkit-tap-highlight-color:transparent;transition:transform .1s ease}",
      ".lt-sheet-head-icon-btn:active{transform:scale(.93)}",
      /* Emoji picker dialog */
      /* The DEFAULT emoji bar (mirrors Home.js LTEmojiPicker: bottom sheet,
         search, category tab bar with recents, 8-col grid) — fed by the same
         LT_EMOJIS data and the same lt_recent_emojis recents store.
         z ties with #lt-overlay-root (both 2147483647 — higher values get
         clamped by the browser), so it MUST be appended to <html> after the
         panel (see openRoutineEmojiPicker) to win the DOM-order tie-break;
         a body-level append renders BEHIND the panel and the bar only
         "appears" after Back closes it. */
      ".lt-emoji-pop-overlay{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:0;animation:lt-emoji-pop-in .16s ease}",
      "@keyframes lt-emoji-pop-in{from{opacity:0}to{opacity:1}}",
      ".lt-emoji-pop{width:min(480px,100%);max-height:80vh;background:hsl(var(--card));border-radius:26px 26px 0 0;padding:8px 0 calc(14px + env(safe-area-inset-bottom, 0px));box-shadow:0 -8px 34px rgba(0,0,0,.25);box-sizing:border-box;display:flex;flex-direction:column}",
      ".lt-emoji-pop-handle{width:42px;height:5px;background:rgba(17,17,20,.16);border-radius:3px;margin:0 auto 10px;flex-shrink:0}",
      ".lt-emoji-pop-search{flex-shrink:0;width:calc(100% - 32px);margin:0 16px 8px;box-sizing:border-box;background:hsl(var(--muted));border:none;border-radius:999px;padding:10px 16px;font:inherit;font-size:14px;font-weight:600;outline:none;color:hsl(var(--foreground));caret-color:hsl(var(--primary))}",
      ".lt-emoji-pop-search::placeholder{color:hsl(var(--muted-foreground));font-weight:500}",
      ".lt-emoji-pop-tabs{flex-shrink:0;display:flex;gap:2px;overflow-x:auto;border-bottom:1px solid hsl(var(--border));padding:0 8px;white-space:nowrap;-webkit-overflow-scrolling:touch;scrollbar-width:none}",
      ".lt-emoji-pop-tabs::-webkit-scrollbar{display:none}",
      ".lt-emoji-pop-tab{flex:0 0 auto;width:42px;height:40px;font-size:18px;border:none;background:none;border-bottom:2px solid transparent;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;transition:border-color .12s ease}",
      ".lt-emoji-pop-tab.active{border-bottom-color:hsl(var(--primary))}",
      ".lt-emoji-pop-gridwrap{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 10px 6px;max-height:54vh}",
      ".lt-emoji-pop-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}",
      ".lt-emoji-pop-grid button{font-size:20px;height:36px;border:none;border-radius:9px;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent;font-family:inherit;padding:0;transition:transform .08s ease}",
      ".lt-emoji-pop-grid button.active{background:hsl(var(--muted))}",
      ".lt-emoji-pop-grid button:active{transform:scale(.88);background:hsl(var(--border))}",
      ".lt-emoji-pop-empty{text-align:center;font-size:13px;color:hsl(var(--muted-foreground));margin:0;padding:20px 0;font-weight:600}",
      "#lt-routine-sheet .lt-tasks-sheet-title{font-size:18px;letter-spacing:0;text-transform:none;font-weight:800;color:hsl(var(--foreground));margin-bottom:16px}",
      ".lt-routine-name-input{font-size:16px;width:100%;border:1.5px solid hsl(var(--border));background:hsl(var(--muted));color:hsl(var(--foreground));font-family:inherit;font-weight:700;padding:13px 14px;border-radius:14px;outline:none;caret-color:hsl(var(--primary));margin-bottom:12px;box-sizing:border-box;transition:border-color .15s}",
      ".lt-routine-name-input:focus{border-color:#111114}",
      ".lt-routine-name-input::placeholder{color:hsl(var(--muted-foreground));font-weight:600}",
      /* Start/End STACKED (up/down, full width) — side-by-side squeezed the
         time label into a truncating half-width box ("5:00 …"). */
      ".lt-routine-sheet-timerow{display:flex;flex-direction:column;align-items:stretch;gap:12px;margin:0}",
      ".lt-routine-timefield{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}",
      ".lt-routine-timefield-label{font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:hsl(var(--muted-foreground));padding-left:3px}",
      ".lt-routine-addanother{width:100%;display:flex;align-items:center;justify-content:center;gap:6px;background:hsl(var(--muted));border:1.5px dashed hsl(var(--border));color:#0369A1;border-radius:14px;padding:12px;font-size:13.5px;font-weight:800;cursor:pointer;font-family:inherit;margin:4px 0 14px;-webkit-tap-highlight-color:transparent;transition:opacity .15s}",
      ".lt-routine-addanother:active{opacity:.65}",
      ".lt-routine-sheet-done{width:100%;background:transparent;color:hsl(var(--muted-foreground));border:none;padding:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent}",
      ".lt-clock-field{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;flex-wrap:nowrap;border:1px solid rgba(17,17,20,.14);background:#fff;color:#111114;font:inherit;font-size:14.5px;font-weight:700;padding:11px 9px;border-radius:13px;cursor:pointer;-webkit-tap-highlight-color:transparent;text-align:center;box-sizing:border-box;transition:opacity .15s;white-space:nowrap;overflow:hidden}",
      ".lt-clock-field:active{opacity:.7}",
      ".lt-clock-field .lt-clock-icon{display:flex;align-items:center;color:#111114;flex-shrink:0}",
      ".lt-clock-field .lt-clock-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".lt-clock-field .lt-clock-caret{font-size:9px;color:hsl(var(--muted-foreground));margin-left:2px}",
      ".lt-clock-field .lt-clock-steppers{display:flex;flex-direction:column;gap:2px;margin-left:3px;flex-shrink:0}",
      ".lt-clock-step{display:flex;align-items:center;justify-content:center;width:21px;height:13px;font-size:7.5px;line-height:1;color:hsl(var(--muted-foreground));background:hsl(var(--muted));border:1px solid hsl(var(--border));border-radius:5px;-webkit-tap-highlight-color:transparent;user-select:none}",
      ".lt-clock-step:active{background:#111114;border-color:#111114;color:#fff}",
      ".lt-clock-field.lt-clock-empty{background:hsl(var(--muted));border-color:hsl(var(--border));color:hsl(var(--muted-foreground))}",
      ".lt-clock-field.lt-clock-empty .lt-clock-caret{color:hsl(var(--muted-foreground))}",
      ".lt-tasks-sheet-row:has(.lt-clock-field){border-top:none;padding:0;gap:8px}",
      /* Must sit ABOVE #lt-overlay-root (the full-screen Tasks/Routine panel,
         z-index:2147483647 — the max safe CSS z-index, can't go higher). Using
         the same value is fine: this element is always appended to <html>
         AFTER the panel already exists, and browsers break z-index ties by
         DOM order (later paints on top). Previously this was a lower value
         (2147483400), so the picker was rendered but sat BEHIND the panel —
         invisible until the panel was closed, which is exactly the bug where
         the time dialog only "appeared" after tapping Back. */
      "#lt-clockpicker-overlay{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.5);display:flex;align-items:flex-start;justify-content:center;padding:20px;overflow-y:auto}",
      ".lt-clockpicker{width:100%;max-width:320px;background:hsl(var(--card));color:hsl(var(--foreground));border-radius:22px;padding:22px 20px 16px;box-sizing:border-box;box-shadow:0 20px 50px rgba(0,0,0,.35);margin:auto}",
      ".lt-clockpicker-title{font-size:14px;font-weight:800;text-align:center;margin-bottom:18px;color:hsl(var(--muted-foreground))}",
      ".lt-clockpicker-digital{display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:14px}",
      ".lt-clockpicker-digital button{font-size:29px;font-weight:900;line-height:1;width:56px;height:56px;border:none;border-radius:50%;background:transparent;color:hsl(var(--muted-foreground));cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent;transition:background .12s,color .12s;display:flex;align-items:center;justify-content:center;box-sizing:border-box}",
      ".lt-clockpicker-digital button.on{background:#111114;color:#fff;box-shadow:0 6px 16px rgba(17,17,20,.3)}",
      ".lt-clockpicker-sep{font-size:30px;font-weight:900;padding:0 1px;color:hsl(var(--foreground))}",
      ".lt-clockpicker-amp{font-size:13px;font-weight:900;color:hsl(var(--muted-foreground));align-self:flex-start;margin-top:4px;margin-left:3px}",
      ".lt-clockpicker-face{position:relative;width:240px;height:240px;border-radius:50%;background:hsl(var(--muted));border:1px solid hsl(var(--border));margin:0 auto;cursor:pointer;user-select:none;touch-action:none;-webkit-tap-highlight-color:transparent}",
      ".lt-clockpicker-hand{position:absolute;left:50%;top:50%;width:2.5px;margin-left:-1.25px;background:#111114;border-radius:2px;transform-origin:50% 0%;pointer-events:none}",
      ".lt-clockpicker-hand::after{content:'';position:absolute;left:50%;bottom:-7px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#111114}",
      ".lt-clockpicker-center{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#111114;pointer-events:none}",
      ".lt-clockpicker-num{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13.5px;font-weight:700;color:hsl(var(--foreground));pointer-events:none;user-select:none}",
      ".lt-clockpicker-num.on{background:#111114;color:#fff;box-shadow:0 4px 10px rgba(0,0,0,.25)}",
      ".lt-clockpicker-ampm{display:flex;justify-content:center;gap:8px;margin-top:14px}",
      ".lt-clockpicker-ampm button{min-width:66px;padding:8px 14px;border-radius:999px;border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--muted-foreground));font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent}",
      ".lt-clockpicker-ampm button.on{background:#111114;color:#fff;border-color:#111114}",
      ".lt-clockpicker-actions{display:flex;justify-content:space-between;gap:14px;margin-top:16px}",
      /* Cancel / OK must read as BUTTONS, not bare text: pill shapes with
         clear fill/border, matching the app's other confirm dialogs. */
      ".lt-clockpicker-actions button{flex:1;background:#fff;border:1.5px solid #DC2626;color:#DC2626;font-size:13.5px;font-weight:800;cursor:pointer;padding:11px 10px;border-radius:999px;font-family:inherit;-webkit-tap-highlight-color:transparent;transition:transform .1s ease,opacity .12s ease}",
      ".lt-clockpicker-actions button:active{transform:scale(.97);opacity:.85}",
      ".lt-clockpicker-actions button:not(.lt-cancel){background:#111114;border-color:#111114;color:#fff}",
      ".lt-clockpicker-actions button.lt-cancel{color:#DC2626;border-color:#DC2626!important}",
      ".lt-clockpicker-face{touch-action:none}",
    ].join("");
    document.head.appendChild(s);
  }

  /* ── Styles: smart nudge, running-timer banner, streak badge, opp-cost ──── */

  var injectedStyle3 = false;
  function addStyle3() {
    if (injectedStyle3) return;
    injectedStyle3 = true;
    var s = document.createElement("style");
    s.textContent = [
      /* Persistent top status bar (replaces the old bottom slide-up banner).
         Always visible, on every tab — shows either idle state or the
         running activity, so it never appears/disappears unexpectedly. */
      "#lt-top-status-bar{position:fixed;top:0;left:0;right:0;z-index:9500;display:flex;align-items:center;gap:8px;background:#04091e;color:#fff;padding:8px 14px;padding-top:calc(8px + env(safe-area-inset-top,0px));font-size:12px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,.25)}",
      /* Reserve space at the top of the page for the bar (own height incl.
         safe-area) so it never overlaps the app's own header content. */
      "html.lt-has-top-status-bar body{padding-top:38px}",
      "html.lt-has-top-status-bar{scroll-padding-top:38px}",
      "#lt-top-status-bar .lt-ts-dot{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.3);flex-shrink:0;transition:background .2s}",
      /* Bigger, unmistakably-circular blinking dot while an activity is
         running, plus a soft expanding ring behind it (like a live
         recording indicator) so it reads as \"running\" at a glance
         instead of blending into the bar as a small static mark. */
      "#lt-top-status-bar.lt-ts-running .lt-ts-dot{width:11px;height:11px;background:#ff3b30;animation:lt-pulse 1.2s infinite;position:relative}",
      "#lt-top-status-bar.lt-ts-running .lt-ts-dot::after{content:'';position:absolute;inset:-6px;border-radius:50%;border:2px solid #ff3b30;animation:lt-ring-pulse 1.6s infinite}",
      "@keyframes lt-ring-pulse{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.6);opacity:0}}",
      /* The whole bar also blinks gently while running, and gets
         a pointer cursor + tap feedback. */
      "#lt-top-status-bar.lt-ts-running{animation:lt-bar-blink 1.6s ease-in-out infinite;cursor:pointer}",
      "@keyframes lt-bar-blink{0%,100%{background:#04091e}50%{background:#160b0b}}",
      "#lt-top-status-bar.lt-ts-running:active{opacity:.85}",
      "#lt-top-status-bar .lt-ts-time{font-size:13px;font-weight:900;font-variant-numeric:tabular-nums}",
      "#lt-top-status-bar .lt-ts-label{flex:1;opacity:.8;font-weight:500;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "#lt-top-status-bar .lt-ts-stop{background:rgba(255,255,255,.15);border:none;color:#fff;border-radius:16px;padding:4px 10px;font-size:10px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent;white-space:nowrap;display:none}",
      "#lt-top-status-bar.lt-ts-running .lt-ts-stop{display:inline-block}",
      /* Smart nudge toast */
      "#lt-nudge-toast{position:fixed;bottom:80px;left:16px;right:16px;z-index:9100;background:#1a2036;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:14px 16px;display:flex;align-items:flex-start;gap:12px;box-shadow:0 4px 20px rgba(0,0,0,.4);transform:translateY(120%);opacity:0;transition:transform .35s cubic-bezier(.4,0,.2,1),opacity .35s}",
      "#lt-nudge-toast.lt-show{transform:translateY(0);opacity:1}",
      "#lt-nudge-toast .lt-nudge-icon{font-size:22px;flex-shrink:0;margin-top:1px}",
      "#lt-nudge-toast .lt-nudge-body p:first-child{color:#fff;font-size:13px;font-weight:800;margin:0 0 4px}",
      "#lt-nudge-toast .lt-nudge-body p:last-child{color:rgba(255,255,255,.65);font-size:12px;margin:0;line-height:1.5}",
      "#lt-nudge-toast-close{position:absolute;top:8px;right:10px;background:none;border:none;color:rgba(255,255,255,.4);font-size:16px;cursor:pointer;padding:2px 6px}",
      /* Streak / badge modal */
      "#lt-badge-overlay{position:fixed;inset:0;z-index:9200;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:24px}",
      "#lt-badge-card{background:#111114;border:1px solid rgba(255,255,255,.1);border-radius:20px;padding:32px 24px;text-align:center;width:100%;max-width:340px}",
      "#lt-badge-card .lt-badge-trophy{font-size:56px;margin-bottom:12px}",
      "#lt-badge-card h2{color:#fff;font-size:20px;font-weight:900;margin:0 0 6px}",
      "#lt-badge-card p{color:rgba(255,255,255,.65);font-size:13px;line-height:1.6;margin:0 0 20px}",
      "#lt-badge-card .lt-badge-name{display:inline-block;background:linear-gradient(135deg,#ffd700,#ff9500);-webkit-background-clip:text;-webkit-text-fill-color:transparent;font-size:22px;font-weight:900;margin:4px 0 16px}",
      "#lt-badge-card button{background:#fff;color:#111114;border:none;border-radius:12px;padding:12px 28px;font-size:14px;font-weight:800;cursor:pointer;width:100%;-webkit-tap-highlight-color:transparent}",
      /* Opportunity cost tool (inside Life Hub) */
      ".lt-opp-card{background:#fff;border:1px solid rgba(17,17,20,.08);border-radius:18px;padding:18px;margin-top:16px;box-shadow:0 1px 3px rgba(17,17,20,.05)}",
      ".lt-opp-card h4{color:#111114;font-size:14px;font-weight:800;margin:0 0 12px;display:flex;align-items:center;gap:7px}",
      ".lt-opp-row{display:flex;align-items:center;gap:8px;margin-bottom:10px}",
      ".lt-opp-row label{color:hsl(var(--muted-foreground));font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;min-width:110px}",
      ".lt-opp-row input{flex:1;background:#fff;border:1px solid hsl(var(--border));border-radius:10px;color:#111114;padding:8px 11px;font-size:13px;font-weight:600;-webkit-tap-highlight-color:transparent}",
      ".lt-opp-row input:focus{outline:none;border-color:#111114;box-shadow:0 0 0 3px rgba(17,17,20,.07)}",
      ".lt-opp-calc-btn{width:100%;background:#111114;color:#fff;border:none;border-radius:999px;padding:11px;font-size:13px;font-weight:800;cursor:pointer;margin-top:4px;-webkit-tap-highlight-color:transparent}",
      ".lt-opp-result{background:hsl(var(--secondary));border:1px solid rgba(17,17,20,.06);border-radius:12px;padding:14px;margin-top:12px;display:none}",
      ".lt-opp-result.lt-show{display:block}",
      ".lt-opp-result-num{color:#111114;font-size:26px;font-weight:900;margin:0 0 4px}",
      ".lt-opp-result-label{color:hsl(var(--muted-foreground));font-size:12px;line-height:1.5;margin:0}",
      "@keyframes lt-pulse{0%,100%{opacity:1}50%{opacity:.3}}",
      /* Currency picker sheet */
      "#lt-curr-sheet{position:fixed;inset:0;z-index:9500;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(0,0,0,.55)}",
      "#lt-curr-sheet-card{background:#111114;border-radius:20px 20px 0 0;padding:20px 16px 36px;width:100%;max-width:480px;margin:0 auto;box-sizing:border-box;max-height:80vh;display:flex;flex-direction:column}",
      "#lt-curr-sheet-card h3{color:#fff;font-size:16px;font-weight:900;margin:0 0 4px;display:flex;justify-content:space-between;align-items:center;flex-shrink:0}",
      "#lt-curr-sheet-card h3 button{background:rgba(255,255,255,.12);border:none;color:#fff;width:28px;height:28px;border-radius:50%;font-size:14px;cursor:pointer}",
      "#lt-curr-grip::before{background:rgba(255,255,255,.28)}",
      "#lt-curr-grip{margin:-8px auto 2px}",
      "#lt-curr-search{width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:10px;color:#fff;padding:9px 12px;font-size:13px;margin-bottom:10px;margin-top:10px;box-sizing:border-box;flex-shrink:0}",
      "#lt-curr-search:focus{outline:none;border-color:rgba(255,255,255,.4)}",
      "#lt-curr-list{overflow-y:auto;flex:1;-webkit-overflow-scrolling:touch}",
      ".lt-curr-option{display:flex;align-items:center;gap:12px;padding:14px 12px;border-radius:12px;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .15s}",
      ".lt-curr-option:active,.lt-curr-option.lt-selected{background:rgba(255,255,255,.1)}",
      ".lt-curr-option .lt-curr-flag{font-size:22px;width:36px;height:36px;flex-shrink:0;text-align:center;color:#fff;background:rgba(255,255,255,.1);border-radius:50%;display:flex;align-items:center;justify-content:center;line-height:1;overflow:hidden}",
      ".lt-curr-option .lt-curr-info{flex:1}",
      ".lt-curr-option .lt-curr-name{color:#fff;font-size:14px;font-weight:700}",
      ".lt-curr-option .lt-curr-sub{color:rgba(255,255,255,.5);font-size:11px;margin-top:1px}",
      ".lt-curr-option .lt-curr-check{color:#34c759;font-size:18px;opacity:0}",
      ".lt-curr-option.lt-selected .lt-curr-check{opacity:1}",
      /* Life Progress + Goal Reach Countdown card (Timer tab) */
      "#lt-life-progress{margin:12px 16px 0;box-sizing:border-box}",
      "#lt-life-progress *{box-sizing:border-box}",
      "#lt-life-progress .lt-lp-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;background:hsl(var(--background));border:1px solid hsl(var(--border));border-radius:16px;padding:16px}",
      "#lt-life-progress .lt-lp-greet{margin:0;font-size:14px;font-weight:600;color:hsl(var(--foreground)/.55)}",
      "#lt-life-progress .lt-lp-name{margin:4px 0 8px;font-size:26px;font-weight:900;color:hsl(var(--primary))}",
      "#lt-life-progress .lt-lp-sub{margin:0;font-size:13px;line-height:1.5;color:hsl(var(--foreground)/.6);max-width:180px}",
      "#lt-life-progress .lt-lp-ringbox{flex-shrink:0;display:flex;flex-direction:column;align-items:center;background:#fff;border:1px solid hsl(var(--border));border-radius:14px;padding:10px 12px}",
      "#lt-life-progress .lt-lp-ringlabel{margin:0 0 4px;font-size:9px;font-weight:800;letter-spacing:.06em;color:hsl(var(--foreground)/.4);white-space:nowrap}",
      "#lt-life-progress .lt-lp-ringwrap{position:relative;width:88px;height:88px;display:flex;align-items:center;justify-content:center}",
      "#lt-life-progress .lt-lp-ring{transform:rotate(-90deg);display:block}",
      "#lt-life-progress .lt-lp-track{fill:none;stroke:hsl(var(--border));stroke-width:8}",
      "#lt-life-progress .lt-lp-fill{fill:none;stroke:hsl(var(--accent));stroke-width:8;stroke-linecap:round;stroke-dasharray:276.5;transition:stroke-dashoffset .4s ease}",
      "#lt-life-progress .lt-lp-ringtext{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}",
      "#lt-life-progress .lt-lp-pct{font-size:19px;font-weight:900;color:hsl(var(--primary))}",
      "#lt-life-progress .lt-lp-ringsub{margin:4px 0 0;font-size:9px;font-weight:600;color:hsl(var(--foreground)/.45);text-align:center;white-space:nowrap}",
      "#lt-life-progress .lt-lp-countdown{margin-top:10px;background:hsl(var(--primary));border-radius:16px;padding:16px}",
      "#lt-life-progress .lt-lp-cdhead{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px}" +
      "#lt-life-progress .lt-lp-cdhead>div:first-child{flex:1;min-width:0}",
      "#lt-life-progress .lt-lp-cdtitle{margin:0;font-size:14px;font-weight:800;color:#fff}",
      "#lt-life-progress .lt-lp-cddate{margin:3px 0 0;font-size:13px;font-weight:700;color:rgba(255,255,255,.85)}",
      "#lt-life-progress #lt-lp-viewplan{flex-shrink:0;background:rgba(255,255,255,.12);color:#fff;border:none;border-radius:10px;padding:7px 12px;font-size:11px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#lt-life-progress .lt-lp-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}",
      "#lt-life-progress .lt-lp-box{display:flex;flex-direction:column;align-items:center;background:rgba(255,255,255,.08);border-radius:10px;padding:8px 2px}",
      "#lt-life-progress .lt-lp-num{font-size:17px;font-weight:900;color:#fff;font-variant-numeric:tabular-nums}",
      "#lt-life-progress .lt-lp-box.lt-lp-accent .lt-lp-num{color:hsl(var(--accent))}",
      "#lt-life-progress .lt-lp-lbl{margin-top:2px;font-size:8px;font-weight:800;letter-spacing:.05em;color:rgba(255,255,255,.4)}",
      "#lt-life-progress .lt-lp-tv{margin-top:10px;background:hsl(var(--accent)/.1);border:1px solid hsl(var(--accent)/.3);border-radius:16px;padding:16px;display:flex;align-items:center;justify-content:space-between;gap:10px}",
      "#lt-life-progress .lt-lp-tv-title{margin:0;font-size:13px;font-weight:800;color:hsl(var(--primary))}",
      "#lt-life-progress .lt-lp-tv-sub{margin:1px 0 6px;font-size:11px;color:hsl(var(--foreground)/.5)}",
      "#lt-life-progress .lt-lp-tv-amt{margin:0;font-size:22px;font-weight:900;color:hsl(var(--accent))}",
      "#lt-life-progress .lt-lp-tv-left{margin:2px 0 0;font-size:11px;color:hsl(var(--foreground)/.5)}",
      "#lt-life-progress .lt-lp-tv-rate{flex-shrink:0;background:hsl(var(--accent)/.15);color:hsl(var(--accent));border-radius:20px;padding:6px 10px;font-size:10px;font-weight:800;text-align:center;max-width:96px;line-height:1.3}",

      /* Currency chip — shown in overlays */
      ".lt-curr-chip{display:inline-flex;align-items:center;gap:5px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);border-radius:20px;padding:4px 10px;font-size:11px;font-weight:800;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent;vertical-align:middle;margin-left:8px}",
      ".lt-curr-chip:active{opacity:.75}",
      /* Ensure overlay content never overflows horizontally */
      "#lt-overlay-root *{max-width:100%;box-sizing:border-box}",
      ".lt-tool-card{word-break:break-word}"
    ].join("");
    document.head.appendChild(s);
  }

  /* ── Extra styles: productivity toast + category modal + life value ─────── */

  var injectedStyle2 = false;

  function addStyle2() {
    if (injectedStyle2) return;
    injectedStyle2 = true;
    var s = document.createElement("style");
    s.textContent = [
      /* Productivity toast — ABOVE the bottom nav (bottom:80px, the same
         offset as the nudge toast) and pointer-through: at bottom:18px this
         full-width toast covered the nav pill for ~8s after every activity
         start, swallowing nav taps ("Life Hub doesn't open"). Only the ✕
         receives pointer events. */
      "#lt-prod-toast{position:fixed;left:14px;right:14px;bottom:80px;z-index:2147483000;background:#1c1c1e;color:#fff;border-radius:16px;padding:14px;display:flex;align-items:center;gap:12px;box-shadow:0 8px 26px rgba(0,0,0,.35);opacity:0;transform:translateY(12px);transition:opacity .25s,transform .25s;pointer-events:none}",
      "#lt-prod-toast.lt-show{opacity:1;transform:translateY(0)}",
      ".lt-prod-toast-body{flex:1;min-width:0}",
      ".lt-prod-toast-title{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.55);margin:0 0 3px}",
      ".lt-prod-toast-msg{font-size:13px;line-height:1.35;margin:0;color:#fff}",
      ".lt-prod-toast-close{background:none;border:none;color:rgba(255,255,255,.5);font-size:16px;cursor:pointer;padding:4px;flex-shrink:0;-webkit-tap-highlight-color:transparent;pointer-events:auto}",
      /* Category selection modal */
      "#lt-cat-modal-overlay{position:fixed;inset:0;z-index:2147483100;background:rgba(0,0,0,.55);backdrop-filter:blur(2px);display:flex;align-items:flex-end;justify-content:center;animation:lt-bd-in .2s ease}",
      ".lt-cat-modal{width:100%;max-width:480px;background:#fff;color:hsl(var(--foreground));border-radius:28px 28px 0 0;box-sizing:border-box;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -24px 64px rgba(15,23,42,.28);position:relative;animation:lt-rise .28s cubic-bezier(.22,.61,.36,1)}",
      ".lt-sheet-grip{display:flex;align-items:center;justify-content:center;flex:0 0 auto;padding:10px 0 6px;cursor:grab;touch-action:none;-webkit-tap-highlight-color:transparent}",
      ".lt-sheet-grip:active{cursor:grabbing}",
      ".lt-sheet-grip::before{content:'';display:block;width:40px;height:5px;border-radius:99px;background:rgba(15,23,42,.15)}",
      ".lt-cat-modal-scroll{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 18px 10px;flex:1 1 auto;min-height:0}",
      ".lt-cat-modal-head{display:flex;align-items:flex-start;gap:12px;margin:0 0 14px}",
      ".lt-cat-modal-head>div{flex:1;min-width:0}",
      ".lt-cat-modal-title{font-size:18px;font-weight:900;letter-spacing:-.01em;margin:0 0 4px;color:#0f172a}",
      ".lt-cat-modal-sub{font-size:12.5px;line-height:1.45;color:hsl(var(--muted-foreground));margin:0}",
      ".lt-cat-modal-close{flex:0 0 auto;width:32px;height:32px;border:none;background:rgba(15,23,42,.05);color:#64748b;border-radius:50%;font-size:20px;line-height:1;font-weight:700;padding:0;cursor:pointer;transition:background .15s;-webkit-tap-highlight-color:transparent}",
      ".lt-cat-modal-close:hover{background:rgba(15,23,42,.1);color:#0f172a}",
      ".lt-cat-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}",
      ".lt-cat-chip{border:1.5px solid rgba(17,17,17,.3);background:#Fdfbf7;color:#0f172a;border-radius:14px;padding:12px 8px;font-size:12.5px;font-weight:800;text-align:center;cursor:pointer;transition:all .15s;-webkit-tap-highlight-color:transparent}",
      ".lt-cat-chip:hover{border-color:rgba(17,17,17,.55);transform:translateY(-1px)}",
      ".lt-cat-chip.lt-cat-selected{background:#000;border-color:#000;color:#fff;box-shadow:0 10px 22px rgba(0,0,0,.28)}",
      ".lt-cat-reason{width:100%;min-height:70px;resize:vertical;border:1.5px solid rgba(15,23,42,.38);background:#Fdfbf7;color:hsl(var(--foreground));border-radius:14px;padding:11px 12px;font:inherit;font-size:13px;box-sizing:border-box;outline:none}",
      ".lt-cat-reason:focus{border-color:rgba(15,23,42,.62)}",
      ".lt-cat-field-row{display:flex;gap:10px;margin-bottom:10px}",
      ".lt-cat-field-row .lt-field{flex:1}",
      ".lt-cat-modal-actions{display:flex;gap:8px;justify-content:flex-end;padding:12px 18px calc(16px + env(safe-area-inset-bottom, 0px));background:#fff;border-top:1.5px solid rgba(15,23,42,.22);flex:0 0 auto}",
      ".lt-cat-modal-actions #lt-cat-save{background:#000!important;border-color:#000!important;color:#fff!important;border-radius:999px!important;font-weight:900!important;letter-spacing:.01em;padding:12px 26px!important;box-shadow:0 12px 26px rgba(0,0,0,.3)}",
      ".lt-cat-modal-actions #lt-cat-save:hover{opacity:.88}",
      /* Keep user-selected activity emoji in the platform's color emoji
         font. The WebView was inheriting the row's dark text color and
         rendering some emoji as black glyphs. */
      "main span,main div{font-family:inherit}",
      "main [data-emoji],main .emoji,main [class*='emoji']{font-family:'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif!important;color:initial!important;-webkit-text-fill-color:initial!important}",
      "main span.text-lg.leading-none.shrink-0.w-5.text-center,main button.text-2xl{font-family:'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif!important;color:initial!important;-webkit-text-fill-color:initial!important}",
      /* Life Value app */
      ".lt-lv-hero{background:#fff;color:#111114;border:1px solid rgba(17,17,20,.08);border-radius:20px;padding:20px;margin-bottom:16px;box-shadow:0 6px 20px rgba(17,17,20,.07)}",
      ".lt-lv-hero small{display:block;font-size:10px;letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:hsl(var(--muted-foreground))}",
      ".lt-lv-hero strong{display:block;font-size:32px;margin-top:6px;color:#111114}",
      ".lt-lv-hero p{font-size:12.5px;color:hsl(var(--muted-foreground));margin:8px 0 0}",
      ".lt-lv-adjusted{background:hsl(var(--secondary));border:1px solid rgba(17,17,20,.06);border-radius:12px;padding:10px 12px;margin-top:12px}",
      ".lt-lv-adjusted small{color:hsl(var(--muted-foreground))}",
      ".lt-lv-adjusted strong{font-size:20px;margin-top:2px;color:#111114}",
      ".lt-lv-row{display:flex;justify-content:space-between;align-items:center;border-top:1px solid hsl(var(--border));padding:11px 2px;font-size:13.5px}",
      ".lt-lv-row:first-child{border-top:none}",
      ".lt-lv-row-cat{display:flex;align-items:center;gap:8px}",
      ".lt-lv-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}",
      ".lt-lv-row-wrap{border-top:1px solid hsl(var(--border))}",
      ".lt-lv-row-wrap:first-child{border-top:none}",
      ".lt-lv-row-wrap .lt-lv-row{border-top:none;padding:11px 2px 4px}",
      ".lt-lv-items{padding:0 2px 10px 17px}",
      ".lt-lv-item{display:flex;justify-content:space-between;font-size:12px;color:hsl(var(--muted-foreground));padding:3px 0}",
      /* Journal "Full view" — a cream, Screen-Time-style tab: no grey
         anywhere; the theme colour (indigo #3730A3) is deliberately NOT one
         of the activity colours, so it can never appear on an activity. */
      ".lt-fv-btn{display:inline-flex;align-items:center;gap:4px;border:1px solid hsl(var(--primary));color:#fff;background:hsl(var(--primary));border-radius:999px;padding:5px 11px;font-size:11px;font-weight:800;letter-spacing:.02em;cursor:pointer;-webkit-tap-highlight-color:transparent;white-space:nowrap;flex-shrink:0;box-shadow:0 1px 3px rgba(17,17,20,.18)}",
      ".lt-fv-btn:active{opacity:.75;transform:scale(.97)}",
      "#lt-fv-modal-overlay,#lt-fv-report-overlay,#lt-fv-share-overlay{position:fixed;inset:0;z-index:2147483200;background:#FDFBF7;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;overflow-y:auto;padding:0 0 40px;-webkit-overflow-scrolling:touch}",
      "#lt-fv-modal-overlay,#lt-fv-share-overlay,#lt-fv-report-overlay{animation:lt-tool-in .3s cubic-bezier(.22,.61,.36,1)}",
      "#lt-fv-modal-overlay.lt-fv-out,#lt-fv-report-overlay.lt-fv-out,#lt-fv-share-overlay.lt-fv-out{animation:lt-tool-out .24s ease-in forwards;pointer-events:none}",
      ".lt-fv-modal-head{position:sticky;top:0;z-index:2;width:100%;max-width:480px;display:flex;align-items:center;gap:10px;padding:14px 16px 10px;background:#FDFBF7;box-sizing:border-box}",
      ".lt-fv-back{flex:0 0 auto;width:36px;height:36px;border-radius:50%;border:none;background:#111114;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.18);-webkit-tap-highlight-color:transparent}",
      ".lt-fv-back:active{opacity:.7}",
      ".lt-fv-modal-head h3{color:#1E1B4B;font-size:15.5px;font-weight:800;margin:0}",
      ".lt-fv-modal-head p{color:rgba(55,48,163,.6);font-size:11.5px;font-weight:700;margin:1px 0 0}",
      ".lt-fv-modal-close{margin-left:auto;background:#fff;border:1px solid rgba(55,48,163,.18);color:#3730A3;width:30px;height:30px;border-radius:50%;font-size:14px;cursor:pointer}",
      ".lt-fv-card-wrap{width:calc(100% - 32px);max-width:480px;background:#fff;border:1.4px solid rgba(55,48,163,.22);border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(55,48,163,.10);box-sizing:border-box}",
      ".lt-fv-card-wrap img{display:block;width:100%;height:auto}",
      ".lt-fv-modal-actions{width:calc(100% - 32px);max-width:480px;display:flex;gap:10px;margin-top:14px;box-sizing:border-box}",
      ".lt-fv-modal-actions button{flex:1;border:none;border-radius:999px;padding:14px;font-size:14px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#lt-fv-share-btn,#lt-fv-report-share-btn{background:#3730A3;color:#fff;box-shadow:0 8px 20px rgba(55,48,163,.30)}",
      "#lt-fv-report-share-btn:active,#lt-fv-share-btn:active{transform:translateY(1px);opacity:.92}",
      "#lt-fv-save-btn{background:#fff;color:#3730A3;border:1.5px solid rgba(55,48,163,.30)}",
      ".lt-fv-hint{width:calc(100% - 32px);max-width:480px;color:rgba(55,48,163,.55);font-size:11.5px;text-align:center;margin-top:10px;line-height:1.4;box-sizing:border-box}",
      ".lt-fv-loading{color:rgba(55,48,163,.6);font-size:13px;padding:40px 0}",
      /* Report tab (stage 1) */
      ".lt-fv-report-card{width:calc(100% - 32px);max-width:480px;background:#fff;border:1.4px solid rgba(55,48,163,.22);border-radius:18px;padding:16px;box-sizing:border-box;margin:0 0 12px;box-shadow:0 6px 20px rgba(55,48,163,.07)}",
      "#lt-fv-report-body{width:100%;display:flex;flex-direction:column;align-items:center}",
      ".lt-fv-donut{width:180px;height:180px;border-radius:50%;position:relative;margin:4px auto 14px}",
      ".lt-fv-donut-hole{position:absolute;inset:26px;background:#fff;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-shadow:inset 0 0 0 1px rgba(55,48,163,.06)}",
      ".lt-fv-donut-hole strong{color:#1E1B4B;font-size:19px;font-weight:800}",
      ".lt-fv-donut-hole span{color:rgba(55,48,163,.55);font-size:10px;font-weight:700;letter-spacing:.08em;margin-top:2px}",
      ".lt-fv-legend{display:flex;flex-direction:column}",
      ".lt-fv-row{display:flex;align-items:center;justify-content:space-between;font-size:13.5px}",
      ".lt-fv-row-left{display:flex;align-items:center;gap:9px;color:#1F1B36;font-weight:700}",
      ".lt-fv-row-right{color:rgba(55,48,163,.7);font-weight:700;font-variant-numeric:tabular-nums}",
      ".lt-fv-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}",
      ".lt-fv-emo{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;font-family:'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif}",
      ".lt-fv-pill{background:rgba(55,48,163,.08);color:#3730A3;border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0}",
      ".lt-fv-bar{height:10px;border-radius:99px;background:rgba(55,48,163,.08);overflow:hidden;margin-top:6px}",
      ".lt-fv-bar>i{display:block;height:100%;border-radius:99px}",
      ".lt-fv-sec-title{font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:rgba(55,48,163,.55);margin:0 0 10px}",
    ].join("");
    document.head.appendChild(s);
  }

  /* ── Productivity balloon nudge ───────────────────────────────────────── */

  function currentProductivityScore() {
    return PRODUCTIVITY_CURVE[new Date().getHours()];
  }

  function balloonSVG(score) {
    var fillColor = score >= 70 ? "#34c759" : score >= 40 ? "#ff9500" : "#ff3b30";
    var h = Math.max(6, Math.round(score * 0.44));
    return (
      '<svg width="40" height="54" viewBox="0 0 46 60" style="flex-shrink:0">' +
        '<defs><clipPath id="lt-balloon-clip"><path d="M23 4 C36 4 42 16 42 26 C42 38 33 46 27 48 L27 50 L19 50 L19 48 C13 46 4 38 4 26 C4 16 10 4 23 4 Z"/></clipPath></defs>' +
        '<path d="M23 4 C36 4 42 16 42 26 C42 38 33 46 27 48 L27 50 L19 50 L19 48 C13 46 4 38 4 26 C4 16 10 4 23 4 Z" fill="rgba(255,255,255,.10)" stroke="rgba(255,255,255,.3)"/>' +
        '<rect x="0" y="' + (50 - h) + '" width="46" height="' + h + '" fill="' + fillColor + '" clip-path="url(#lt-balloon-clip)"/>' +
        '<line x1="23" y1="50" x2="23" y2="58" stroke="rgba(255,255,255,.5)"/>' +
      '</svg>'
    );
  }

  function productivityMessage(score) {
    if (score >= 70) return "Great focus window \u2014 a good time to tackle your hardest task.";
    if (score >= 40) return "Moderate energy right now \u2014 fine for routine or medium-effort work.";
    return "Your productivity tends to be low at this hour \u2014 good time for light, low-effort tasks.";
  }

  /* ── Popup positioning system ──────────────────────────────────────────
     Rules (same for every floating popup):
     • Bottom free (full tabs like Life Hub / Tools) → bottom:80px.
     • A bottom sheet is open AND there's space above it → the popup sits
       just above the sheet's top edge.
     • No space → the popup is hidden and shown again after the sheet
       closes; the countdown PAUSES while hidden and RESUMES from the
       remaining time (never restarts).
     Detection is geometric: any fixed/absolute element anchored to the
     viewport bottom, OR a relative panel inside a full-screen fixed
     overlay (the Journal's "Edit time block" sheet renders exactly like
     that — a full-screen fixed wrapper with a relative panel — which is
     why position-only filters never detected it). */
  var _popupDeferred = null; /* { fn, args } popup waiting for space */
  var _popupHidden = false;  /* shown popup parked because a sheet covered it */

  function sheetOverlayTop() {
    /* Highest top edge of any visible bottom-anchored sheet, or null
       when the bottom of the screen is free. */
    var vh = window.innerHeight;
    var minTop = Infinity;
    var els = document.querySelectorAll("div, section, form, aside");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest && (el.closest("[data-lt-bottomnav]") ||
          el.closest("#lt-prod-toast") || el.closest("#lt-simple-toast"))) continue;
      var style = window.getComputedStyle(el);
      var anchored = style.position === "fixed" || style.position === "absolute";
      if (!anchored) {
        /* relative panel inside a full-screen fixed overlay */
        var p = el.parentElement, depth = 0;
        while (p && depth < 3) {
          var ps = window.getComputedStyle(p);
          if (ps.position === "fixed" && p.getBoundingClientRect().height >= vh - 8) { anchored = true; break; }
          p = p.parentElement; depth++;
        }
      }
      if (!anchored) continue;
      var rect = el.getBoundingClientRect();
      if (rect.height < 90 || rect.width < 120) continue; /* real sheets are big */
      if (rect.height > vh * 0.96) continue;              /* full-screen wrappers/pages */
      if (rect.bottom < vh - 24) continue;                /* must touch the bottom */
      if (rect.top < minTop) minTop = rect.top;
    }
    return minTop === Infinity ? null : minTop;
  }

  /* px offset that lifts the popup just above the sheet's top edge,
     "80px" when the bottom is free, or null when there is NO space
     (less than the popup's own height, ~80px + 12px gap, above it). */
  function getPopupBottom() {
    var vh = window.innerHeight;
    var top = sheetOverlayTop();
    if (top === null) return "80px";
    if (top < 96) return null; /* no space above the sheet for the popup */
    return (vh - top + 12) + "px";
  }
  function popupCanShow() { return getPopupBottom() !== null; }
  function deferredShowPopup(fn, args) {
    _popupDeferred = { fn: fn, args: args || [] };
  }
  function flushDeferredPopup() {
    if (!_popupDeferred) return;
    var d = _popupDeferred; _popupDeferred = null;
    d.fn.apply(null, d.args);
  }
  /* Sheets close by tap OR by drag-down; re-check shortly after either. */
  function schedulePopupFlush() {
    setTimeout(function () {
      if (_popupDeferred && popupCanShow()) flushDeferredPopup();
    }, 400);
  }
  document.body.addEventListener("click", schedulePopupFlush);
  document.body.addEventListener("pointerup", schedulePopupFlush);

  function activePopupEl() {
    return document.getElementById("lt-prod-toast") || document.getElementById("lt-simple-toast");
  }
  /* Popup already on screen but a sheet with NO space opened over it:
     hide it and pause the countdown; re-show with the remaining time
     once the sheet closes. */
  function hideActivePopup() {
    var el = activePopupEl();
    if (!el || _popupHidden) return;
    _popupHidden = true;
    pauseCountdown();
    if (el._ltDismissTimer) { clearTimeout(el._ltDismissTimer); el._ltDismissTimer = null; }
    el.style.display = "none";
  }
  function unhideActivePopup() {
    var el = activePopupEl();
    if (!el || !_popupHidden) return;
    _popupHidden = false;
    el.style.display = "";
    el.style.bottom = getPopupBottom() || "80px";
    var remain = _countdownState ? Math.max(500, _countdownState.endAt - Date.now()) : 0;
    if (remain > 0) {
      resumeCountdown(remain);
      armPopupDismiss(el, remain);
    }
  }
  function armPopupDismiss(el, durationMs) {
    if (el._ltDismissTimer) clearTimeout(el._ltDismissTimer);
    el._ltDismissTimer = setTimeout(function () {
      el._ltDismissTimer = null;
      dismissActivePopup(el);
    }, durationMs);
  }
  function dismissActivePopup(el) {
    if (!el) return;
    el.classList.remove("lt-show");
    el.style.opacity = "0"; el.style.transform = "translateY(12px)";
    _countdownState = null;
    _popupHidden = false;
    setTimeout(function () { if (el.parentNode) el.remove(); }, 260);
  }
  /* Watch continuously until the popup is gone: relocate above any sheet
     that opens (countdown keeps running), or hide+pause when a sheet
     leaves no space, and restore when it closes. */
  function watchPopupPosition() {
    var timer = setInterval(function () {
      var el = activePopupEl();
      if (!el) return;
      var target = getPopupBottom();
      if (target === null) { hideActivePopup(); return; }
      if (_popupHidden) { unhideActivePopup(); return; }
      el.style.bottom = target;
    }, 250);
    var checkTimer = setInterval(function () {
      if (!activePopupEl()) { clearInterval(timer); clearInterval(checkTimer); }
    }, 500);
  }

  /* Countdown bar: green (full) → orange (~half) → red (near end). */
  function countdownBarHtml() {
    return '<div class="lt-popup-countdown" style="position:absolute;bottom:0;left:0;right:0;height:3px;border-radius:0 0 16px 16px;overflow:hidden;background:rgba(255,255,255,.15)">' +
      '<div class="lt-popup-countdown-fill" id="lt-popup-countdown-fill" style="height:100%;width:100%;background:#22C55E;transition:width .2s linear,background .3s linear"></div></div>';
  }
  /* Persistent countdown: pauses when the popup is hidden/deferred and
     resumes from the REMAINING time — never resets to full. */
  var _countdownState = null; /* { endAt, durationMs, tickId } */
  function startCountdown(durationMs) {
    if (_countdownState && Date.now() < _countdownState.endAt) {
      /* resume: keep the original endAt + full duration for the % math */
    } else {
      if (_countdownState && _countdownState.tickId) cancelAnimationFrame(_countdownState.tickId);
      _countdownState = { endAt: Date.now() + durationMs, durationMs: durationMs, tickId: null };
    }
    var fill = document.getElementById("lt-popup-countdown-fill");
    if (!fill) return;
    if (_countdownState.tickId) cancelAnimationFrame(_countdownState.tickId);
    var full = _countdownState.durationMs;
    function tick() {
      if (!_countdownState) return;
      var left = Math.max(0, _countdownState.endAt - Date.now());
      var pct = Math.max(0, (left / full) * 100);
      fill.style.width = pct.toFixed(1) + "%";
      fill.style.background = left <= full * 0.25 ? "#EF4444" : (left <= full * 0.55 ? "#F59E0B" : "#22C55E");
      if (left > 0) {
        _countdownState.tickId = requestAnimationFrame(tick);
      } else {
        _countdownState = null;
      }
    }
    tick();
  }
  function pauseCountdown() {
    if (_countdownState && _countdownState.tickId) {
      cancelAnimationFrame(_countdownState.tickId);
      _countdownState.tickId = null;
    }
  }
  function resumeCountdown(durationMs) {
    if (!_countdownState) return;
    startCountdown(durationMs);
  }
  /* Debug/verification hook (matches the other window.__lt* hooks). */
  window.__ltPopup = {
    show: function () { showProductivityToast(); },
    showSimple: function (t, m) { showSimpleToast(t || "Test", m || "Popup message"); },
    bottom: function () { return getPopupBottom(); },
    state: function () {
      return { deferred: !!_popupDeferred, hidden: _popupHidden,
               endAt: _countdownState ? _countdownState.endAt : 0 };
    }
  };

  function showProductivityToast() {
    addStyle2();
    if (!popupCanShow()) { deferredShowPopup(showProductivityToast, []); return; }
    var existing = document.getElementById("lt-prod-toast");
    if (existing) existing.remove();
    if (_countdownState && _countdownState.tickId) cancelAnimationFrame(_countdownState.tickId);
    _countdownState = null;
    _popupHidden = false;

    var score = currentProductivityScore();
    var durationMs = 8000;
    var el = document.createElement("div");
    el.id = "lt-prod-toast";
    el.innerHTML =
      balloonSVG(score) +
      '<div class="lt-prod-toast-body">' +
        '<p class="lt-prod-toast-title">Energy check · ' + score + '%</p>' +
        '<p class="lt-prod-toast-msg">' + escapeHtml(productivityMessage(score)) + '</p>' +
      '</div>' +
      '<button class="lt-prod-toast-close" id="lt-prod-toast-close">✕</button>' +
      countdownBarHtml();
    document.body.appendChild(el);
    el.style.bottom = getPopupBottom();
    requestAnimationFrame(function () { el.classList.add("lt-show"); });
    startCountdown(durationMs);
    armPopupDismiss(el, durationMs);
    watchPopupPosition();

    var closeBtn = document.getElementById("lt-prod-toast-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { dismissActivePopup(el); });
  }
  /* ── Category selection modal (optional tag shown when a new timer starts) ─ */

  function catLogEntries() {
    var items = readJson(CATLOG_KEY, []);
    return Array.isArray(items) ? items : [];
  }

  /* Generic bottom-sheet grabber drag: pull the sheet DOWN past the
     threshold to close it, pull UP to expand toward the tall size.
     Engages only for gestures that start on the sheet's grabber line. */
  function ltSheetDragAttach(overlay, panel, onClose) {
    var st = null;
    overlay.addEventListener("pointerdown", function (e) {
      var grip = e.target && e.target.closest ? e.target.closest(".lt-sheet-grip") : null;
      if (!grip || !panel.contains(grip)) return;
      st = { y: e.clientY, dy: 0 };
      panel.style.transition = "none";
    });
    overlay.addEventListener("pointermove", function (e) {
      if (!st) return;
      st.dy = e.clientY - st.y;
      if (st.dy > 0) {
        /* Follow the finger down; slight resistance past 120px. */
        panel.style.transform = "translateY(" + (st.dy > 120 ? 120 + (st.dy - 120) * 0.3 : st.dy) + "px)";
      } else {
        /* Drag up → expand toward the tall size. */
        panel.style.transform = "";
        panel.style.maxHeight = Math.min(92, 82 + Math.min(10, -st.dy / 18)).toFixed(1) + "vh";
      }
    });
    var end = function () {
      if (!st) return;
      var dy = st.dy;
      st = null;
      panel.style.transition = "transform .2s ease";
      panel.style.transform = "";
      if (dy > 90 && typeof onClose === "function") onClose();
    };
    overlay.addEventListener("pointerup", end);
    overlay.addEventListener("pointercancel", end);
  }

  /* ── Universal top-grabber drag-to-close ─────────────────────────────────
     Every bottom sheet shows the little grabber line at its top. This single
     delegated handler makes that line draggable on ALL of them (category
     modal, routine sheet, new-task sheet, share sheet,
     currency sheet). Drag down past ~90px and the sheet dismisses itself
     through the SAME mechanism it normally uses, so state stays consistent. */
  /* Opens a bottom sheet (.lt-tasks-sheet family) WITH its slide-up.
     The sheets are re-created fresh by their render functions (innerHTML
     swap), so setting transform:"translateY(0)" on the same frame the node
     is inserted means the browser never renders the initial off-screen
     (110%) frame — with nothing to animate from, the sheet just popped in
     with no animation. Force one off-screen frame first (double rAF), then
     apply 0 so the transition runs. */
  function ltOpenSheetPanel(panel) {
    if (!panel) return;
    panel.style.transform = "translateY(110%)";
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        panel.style.transform = "translateY(0)";
      });
    });
  }

  function ltCloseSheetPanel(panel) {
    if (!panel) return;
    var id = panel.id || "";
    if (id === "lt-routine-sheet") {
      panel.style.transform = "translateY(110%)";
      panel.style.maxHeight = "";
      routineEditingId = null;
      routineDraftRows = null;
      return;
    }
    if (id === "lt-tasks-sheet") { panel.style.transform = "translateY(110%)"; return; }
    if (panel.closest("#lt-curr-sheet")) {
      var cb = document.querySelector("#lt-curr-sheet-card h3 button");
      if (cb) { cb.click(); return; }
    }
    if (panel.classList.contains("lt-share-sheet")) {
      var sc = document.getElementById("lt-share-sheet-cancel");
      if (sc) { sc.click(); return; }
    }
    if (panel.classList.contains("lt-cat-modal")) {
      var cc = document.getElementById("lt-cat-close");
      if (cc) { cc.click(); return; }
    }
    panel.style.transition = "";
    panel.style.transform = "translateY(110%)";
  }

  var _gripDrag = null;
  function ltUniversalGripDrag() {
    var GRIPS = ".lt-sheet-grip, .lt-tasks-sheet-handle, #lt-curr-grip, .lt-share-grip";
    var PANELS = ".lt-tasks-sheet, #lt-curr-sheet-card, .lt-share-sheet, .lt-cat-modal";
    document.addEventListener("pointerdown", function (e) {
      var grip = e.target && e.target.closest ? e.target.closest(GRIPS) : null;
      if (!grip) return;
      var panel = grip.closest(PANELS);
      if (!panel) return;
      /* Snapshot the panel's CURRENT (rest) transform. The old code cleared
         the inline transform instead, which falls back to the stylesheet
         default — translateY(110%) — so holding the handle line and pulling
         UP, or releasing after a short drag, snapped the sheet off-screen:
         "it just disappears". */
      var cs = getComputedStyle(panel).transform;
      _gripDrag = { panel: panel, y: e.clientY, dy: 0, rest: cs === "none" ? "" : cs };
      panel.style.transition = "none";
      try { if (grip.setPointerCapture) grip.setPointerCapture(e.pointerId); } catch (err) {}
    }, true);
    document.addEventListener("pointermove", function (e) {
      if (!_gripDrag) return;
      _gripDrag.dy = e.clientY - _gripDrag.y;
      if (_gripDrag.dy > 0) {
        _gripDrag.panel.style.transform = "translateY(" + (_gripDrag.dy > 120 ? 120 + (_gripDrag.dy - 120) * 0.3 : _gripDrag.dy) + "px)";
      } else {
        /* Up-drag: pin at the rest position — never clear the transform. */
        _gripDrag.panel.style.transform = _gripDrag.rest;
      }
    }, true);
    var end = function () {
      if (!_gripDrag) return;
      var d = _gripDrag; _gripDrag = null;
      d.panel.style.transition = "";
      if (d.dy > 90) { ltCloseSheetPanel(d.panel); }
      else { d.panel.style.transform = d.rest; }
    };
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
  }

  function closeCategoryModal(reason) {
    if (catModalRoot) {
      var root = catModalRoot;
      catModalRoot = null;
      /* Slide the sheet back DOWN before removing (mirror of the open),
         so the modal doesn't just vanish. */
      var panel = root.querySelector(".lt-cat-modal");
      var removed = false;
      var doRemove = function () {
        if (removed) return;
        removed = true;
        if (root.parentNode) root.remove();
      };
      if (panel) {
        root.style.pointerEvents = "none";
        panel.style.transition = "transform .22s ease-in";
        panel.style.transform = "translateY(100%)";
        root.style.transition = "background .22s ease";
        root.style.background = "rgba(0,0,0,0)";
        setTimeout(doRemove, 240);
      } else {
        doRemove();
      }
      /* Closing the optional picker must never cancel the activity start. */
      if (reason !== "saved" && typeof root.__ltOnCancel === "function") {
        var onCancel = root.__ltOnCancel;
        root.__ltOnCancel = null;
        onCancel();
      }
    }
    /* Drop the history entry we pushed when the modal was opened, except
       when close was itself caused by popstate (back already consumed it). */
    if (catModalPushedHistory && reason !== "popstate") {
      catModalPushedHistory = false;
      try { history.back(); } catch (e) {}
    } else if (reason === "popstate") {
      catModalPushedHistory = false;
    }
  }

  /* Finds the <input> that sits next to a label with exact text labelText
     (e.g. "Start time" / "End time"). Used for the *Journal's* "Edit time
     block" sheet, which really does use <input type="datetime-local">. */
  /* ── Replace native <input type="date"> with a simple Day/Month/Year
     picker — the OS/WebView native calendar requires tapping the year
     label to switch modes, which is a common source of confusion.
     This intercepts taps and shows three plain dropdowns instead. ──────── */
  function hijackDateInputs() {
    var inputs = document.querySelectorAll('input[type="date"]:not([data-lt-date-hijacked])');
    inputs.forEach(function (input) {
      input.setAttribute("data-lt-date-hijacked", "1");
      input.setAttribute("readonly", "readonly");
      input.addEventListener("click", function (e) {
        e.preventDefault();
        openSimpleDatePicker(input);
      });
      input.addEventListener("focus", function (e) {
        input.blur();
        openSimpleDatePicker(input);
      });
    });
  }

  function openSimpleDatePicker(input) {
    addStyle3();
    var existing = document.getElementById("lt-date-sheet");
    if (existing) existing.remove();

    var sel = input.value ? new Date(input.value + "T00:00:00") : new Date();
    if (isNaN(sel.getTime())) sel = new Date();
    var maxDate = input.getAttribute("max") ? new Date(input.getAttribute("max") + "T00:00:00") : null;
    if (maxDate && isNaN(maxDate.getTime())) maxDate = null;
    var minYear = 1920;
    var now = new Date();

    var months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    var dows = ["S","M","T","W","T","F","S"];

    /* Selection + the month being VIEWED are separate: flipping months in
       the header must not lose the picked day until Confirm. */
    var selY = sel.getFullYear(), selM = sel.getMonth(), selD = sel.getDate();
    var viewY = selY, viewM = selM;

    var sheet = document.createElement("div");
    sheet.id = "lt-date-sheet";
    sheet.style.cssText = "position:fixed;inset:0;z-index:999997;background:rgba(20,24,45,.55);display:flex;align-items:flex-end;justify-content:center;font-family:'Inter',sans-serif;animation:lt-bd-in .2s ease";
    /* App bottom-sheet language: 28px top corners, grabber bar, pill
       buttons, dark-ink filled circles for the selected day and a gold
       ring for today — the same tokens as the category modal & tool
       sheets. The old version was a bare white box with three <select>s. */
    sheet.innerHTML =
      '<div style="width:100%;max-width:420px;background:#fff;border-radius:28px 28px 0 0;box-sizing:border-box;padding:10px 18px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -24px 64px rgba(15,23,42,.28);animation:lt-rise .28s cubic-bezier(.22,.61,.36,1);-webkit-user-select:none;user-select:none">' +
        '<div style="width:40px;height:4px;border-radius:99px;background:hsl(220 13% 88%);margin:2px auto 12px"></div>' +
        '<p style="color:hsl(230 40% 16%);font-size:15px;font-weight:800;margin:0 0 10px">Select date</p>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
          '<button id="lt-date-prev" type="button" aria-label="Previous month" style="width:36px;height:36px;border-radius:50%;border:none;background:hsl(220 15% 94%);color:hsl(230 40% 16%);font-size:18px;font-weight:800;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent">&#8249;</button>' +
          '<p id="lt-date-title" style="margin:0;color:hsl(230 40% 16%);font-size:16px;font-weight:800;letter-spacing:-.01em"></p>' +
          '<button id="lt-date-next" type="button" aria-label="Next month" style="width:36px;height:36px;border-radius:50%;border:none;background:hsl(220 15% 94%);color:hsl(230 40% 16%);font-size:18px;font-weight:800;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent">&#8250;</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(7,1fr);margin-bottom:2px">' +
          dowRow() +
        '</div>' +
        '<div id="lt-date-grid" style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px 0;justify-items:center;margin-bottom:16px"></div>' +
        '<button id="lt-date-confirm" type="button" style="width:100%;background:#111114;border:none;color:#fff;border-radius:999px;padding:14px;font-size:15px;font-weight:800;cursor:pointer;font-family:inherit;margin-bottom:6px;touch-action:manipulation;-webkit-tap-highlight-color:transparent">Confirm</button>' +
        '<button id="lt-date-cancel" type="button" style="width:100%;background:transparent;border:none;color:hsl(220 10% 45%);padding:12px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent">Cancel</button>' +
      '</div>';
    document.body.appendChild(sheet);

    function dowRow() {
      var out = "";
      for (var i = 0; i < 7; i++) {
        out += '<span style="text-align:center;font-size:10px;font-weight:800;letter-spacing:.08em;color:hsl(220 10% 62%)">' + dows[i] + "</span>";
      }
      return out;
    }

    var grid = document.getElementById("lt-date-grid");
    var titleEl = document.getElementById("lt-date-title");

    function sameDay(y, m, d) { return y === selY && m === selM && d === selD; }
    function isToday(y, m, d) { return y === now.getFullYear() && m === now.getMonth() && d === now.getDate(); }
    function beyondMax(y, m, d) { return !!maxDate && new Date(y, m, d) > maxDate; }

    function render() {
      titleEl.textContent = months[viewM] + " " + viewY;
      /* Never navigate past the allowed ceiling; never before 1920. */
      /* Ceiling only when the field has one (max attr): without it any
         month/year is reachable — a year-only fallback wrongly froze
         forward navigation for the whole current year. */
      var atMax = !!maxDate && (viewY > maxDate.getFullYear() || (viewY === maxDate.getFullYear() && viewM >= maxDate.getMonth()));
      document.getElementById("lt-date-next").style.opacity = atMax ? ".3" : "1";
      document.getElementById("lt-date-next").disabled = atMax;
      var atMin = viewY <= minYear && viewM === 0;
      document.getElementById("lt-date-prev").style.opacity = atMin ? ".3" : "1";
      document.getElementById("lt-date-prev").disabled = atMin;

      var firstDow = new Date(viewY, viewM, 1).getDay();
      var daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
      var html = "";
      for (var b = 0; b < firstDow; b++) html += "<span></span>";
      for (var d = 1; d <= daysInMonth; d++) {
        var selDay = sameDay(viewY, viewM, d);
        var today = isToday(viewY, viewM, d);
        var blocked = beyondMax(viewY, viewM, d);
        var style = "width:38px;height:38px;box-sizing:border-box;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13.5px;font-weight:700;border:2px solid transparent;font-family:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent;cursor:" + (blocked ? "default" : "pointer") + ";";
        /* The today ring is a BORDER, not a box-shadow: the app's global
           tap-highlight reset (killHighlighting) nukes every box-shadow
           with !important — a box-shadow ring silently never renders. */
        if (selDay) {
          style += "background:hsl(230 40% 16%);color:#fff;" + (today ? "border-color:#F59E0B;" : "");
        } else if (today) {
          style += "background:transparent;color:hsl(230 40% 16%);border-color:#F59E0B;";
        } else {
          style += "background:transparent;color:hsl(230 40% 22%);";
        }
        if (blocked) style += "opacity:.28;";
        html += '<button type="button" data-lt-d="' + d + '" ' + (blocked ? "disabled " : "") + 'style="' + style + '">' + d + "</button>";
      }
      grid.innerHTML = html;
    }

    grid.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-lt-d]") : null;
      if (!btn) return;
      selY = viewY; selM = viewM; selD = parseInt(btn.getAttribute("data-lt-d"), 10);
      render();
    });
    document.getElementById("lt-date-prev").addEventListener("click", function () {
      viewM -= 1; if (viewM < 0) { viewM = 11; viewY -= 1; } render();
    });
    document.getElementById("lt-date-next").addEventListener("click", function () {
      viewM += 1; if (viewM > 11) { viewM = 0; viewY += 1; } render();
    });

    render();

    document.getElementById("lt-date-cancel").addEventListener("click", function () { sheet.remove(); });
    sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.remove(); });
    document.getElementById("lt-date-confirm").addEventListener("click", function () {
      var y = selY, m = String(selM + 1).padStart(2, "0"), d = String(selD).padStart(2, "0");
      var iso = y + "-" + m + "-" + d;
      var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      nativeSetter.call(input, iso);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      sheet.remove();
    });
  }

  function findLabeledInput(labelText) {
    var labels = Array.prototype.slice.call(document.querySelectorAll("label"));
    for (var i = 0; i < labels.length; i++) {
      if ((labels[i].textContent || "").trim() === labelText) {
        var scope = labels[i].parentElement || document;
        var input = scope.querySelector("input");
        if (input) return input;
      }
    }
    return null;
  }

  /* The quick "Log a time block" sheet (opened from the Timer tab) is a
     totally different form from the Journal's "Edit time block" sheet —
     it has NO <input> elements at all. "From" / "To" are each an hour
     <select>, a minute <select>, and a plain AM/PM toggle <button>. This
     reads that trio next to a given label and returns minutes-since-
     midnight, converting 12-hour + AM/PM to 24-hour the same way the app
     itself does (hour % 12, +12 for PM). */
  /* React Log-block modal: TimePicker renders <label>From/To</label> with a
     sibling button showing "HH:MM AM" — no <select>s at all, so the native
     sheet reader below never matches it. Read that button text instead. */
  function readReactTimeLabelMinutes(labelText) {
    var labels = Array.prototype.slice.call(document.querySelectorAll("label"));
    for (var i = 0; i < labels.length; i++) {
      if ((labels[i].textContent || "").trim() !== labelText) continue;
      var scope = labels[i].parentElement;
      if (!scope) continue;
      var btn = scope.querySelector("button");
      if (!btn) continue;
      var m = (btn.textContent || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (!m) continue;
      var h = parseInt(m[1], 10) % 12;
      if (m[3].toUpperCase() === "PM") h += 12;
      return h * 60 + parseInt(m[2], 10);
    }
    return null;
  }

  function readFromToSelectMinutes(labelText) {
    var labels = Array.prototype.slice.call(document.querySelectorAll("label"));
    for (var i = 0; i < labels.length; i++) {
      if ((labels[i].textContent || "").trim() === labelText) {
        var scope = labels[i].parentElement || document;
        var selects = scope.querySelectorAll("select");
        var btn = scope.querySelector("button");
        if (selects.length >= 2 && btn) {
          var hour = parseInt(selects[0].value, 10);
          var minute = parseInt(selects[1].value, 10);
          if (isNaN(hour) || isNaN(minute)) return null;
          var ampm = (btn.textContent || "").trim().toUpperCase();
          var h24 = hour % 12;
          if (ampm === "PM") h24 += 12;
          return h24 * 60 + minute;
        }
      }
    }
    return null;
  }

  /* Secondary check: the same quick-add sheet also shows a live duration
     preview badge (e.g. "45m" or "1h 20m") the moment both From and To
     are set — read that as a cross-check / fallback since the app has
     already computed it for us. */
  function parseDurationBadgeText(t) {
    t = (t || "").trim();
    var mh = t.match(/(\d+)\s*h/);
    var mm = t.match(/(\d+)\s*m/);
    if (!mh && !mm) return null;
    return (mh ? parseInt(mh[1], 10) : 0) * 60 + (mm ? parseInt(mm[1], 10) : 0);
  }

  function getTimeBlockMinutesFromDom() {
    /* 0) The React "Log a time block" modal: From/To TimePicker buttons
        ("HH:MM AM") plus two date inputs. Read times + day difference. */
    var rFrom = readReactTimeLabelMinutes("From");
    var rTo = readReactTimeLabelMinutes("To");
    if (rFrom != null && rTo != null) {
      var rDiff = rTo - rFrom;
      if (rDiff < 0) rDiff += 24 * 60; /* crossed midnight */
      var dts = document.querySelectorAll('input[type="date"]');
      if (dts.length >= 2 && dts[0].value && dts[1].value) {
        var d0 = new Date(dts[0].value + "T00:00:00");
        var d1 = new Date(dts[1].value + "T00:00:00");
        if (!isNaN(d0.getTime()) && !isNaN(d1.getTime())) {
          rDiff += Math.round((d1 - d0) / 86400000) * 24 * 60;
        }
      }
      if (rDiff > 0) return rDiff;
    }

    /* 1) The real quick-add "Log a time block" sheet: From/To hour+minute
       selects with an AM/PM button. */
    var fromMin = readFromToSelectMinutes("From");
    var toMin = readFromToSelectMinutes("To");
    if (fromMin != null && toMin != null) {
      var diff1 = toMin - fromMin;
      if (diff1 < 0) diff1 += 24 * 60; /* crossed midnight */
      if (diff1 > 0) return diff1;
    }

    /* 2) Fallback: read the app's own live duration preview badge next to
       the From/To selects, in case the label text ever changes. */
    var badges = document.querySelectorAll('[class*="bg-primary/5"]');
    for (var i = 0; i < badges.length; i++) {
      var p = badges[i].querySelector("p");
      if (p) {
        var badgeMin = parseDurationBadgeText(p.textContent);
        if (badgeMin != null && badgeMin > 0) return badgeMin;
      }
    }

    /* 3) The Journal's separate "Edit time block" sheet uses real
       <input type="datetime-local"> Start time / End time fields
       instead of selects — cover that case too. */
    var startInput = findLabeledInput("Start time");
    var endInput = findLabeledInput("End time");
    var a, b;
    if (startInput && endInput) {
      a = startInput.value;
      b = endInput.value;
    } else {
      var inputs = Array.prototype.slice.call(document.querySelectorAll('input[type="datetime-local"]'));
      if (inputs.length < 2) {
        inputs = Array.prototype.slice.call(document.querySelectorAll('input[type="time"]'));
      }
      if (inputs.length < 2) return null;
      a = inputs[0].value;
      b = inputs[1].value;
    }
    if (!a || !b) return null;

    if (a.indexOf("T") !== -1) {
      var startMs = new Date(a).getTime();
      var endMs = new Date(b).getTime();
      if (isNaN(startMs) || isNaN(endMs)) return null;
      var diffMs = endMs - startMs;
      if (diffMs <= 0) return null;
      var diffMin = Math.round(diffMs / 60000);
      return diffMin > 0 ? diffMin : 1;
    }

    var pa = a.split(":"), pb = b.split(":");
    var startMin = (parseInt(pa[0], 10) * 60) + parseInt(pa[1], 10);
    var endMin   = (parseInt(pb[0], 10) * 60) + parseInt(pb[1], 10);
    var diff = endMin - startMin;
    if (diff < 0) diff += 24 * 60; /* crossed midnight */
    return diff || null;
  }

  /* Generic small toast (distinct from the Energy check one above) used
     for quick warnings, e.g. when a time block couldn't be measured. */
  function showSimpleToast(title, msg) {
    addStyle2();
    if (!popupCanShow()) { deferredShowPopup(showSimpleToast, [title, msg]); return; }
    var existing = document.getElementById("lt-simple-toast");
    if (existing) existing.remove();
    if (_countdownState && _countdownState.tickId) cancelAnimationFrame(_countdownState.tickId);
    _countdownState = null;
    _popupHidden = false;
    var durationMs = 6000;
    var el = document.createElement("div");
    el.id = "lt-simple-toast";
    /* Above the bottom nav (80px) + pointer-through container: this toast
       sat at bottom:18px full-width over the nav pill — invisible at
       opacity:0 before its first rAF, yet swallowing every tap on it
       ("the Life Hub tab doesn't open"). Only the ✕ takes pointers. */
    el.setAttribute("style", "position:fixed;left:14px;right:14px;bottom:80px;z-index:2147483000;background:#1c1c1e;color:#fff;border-radius:16px;padding:14px;display:flex;align-items:center;gap:12px;box-shadow:0 8px 26px rgba(0,0,0,.35);opacity:0;transform:translateY(12px);transition:opacity .25s,transform .25s;pointer-events:none");
    el.innerHTML =
      '<div style="flex:1;min-width:0">' +
        '<p style="font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.55);margin:0 0 3px">' + escapeHtml(title) + '</p>' +
        '<p style="font-size:13px;line-height:1.35;margin:0;color:#fff">' + escapeHtml(msg) + '</p>' +
      '</div>' +
      '<button style="background:none;border:none;color:rgba(255,255,255,.5);font-size:16px;cursor:pointer;padding:4px;flex-shrink:0;pointer-events:auto" id="lt-simple-toast-close">✕</button>' +
      countdownBarHtml();
    document.body.appendChild(el);
    el.style.bottom = getPopupBottom();
    requestAnimationFrame(function () { el.style.opacity = "1"; el.style.transform = "translateY(0)"; });
    startCountdown(durationMs);
    armPopupDismiss(el, durationMs);
    watchPopupPosition();
    var closeBtn = document.getElementById("lt-simple-toast-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { dismissActivePopup(el); });
  }

  /* ── Shared in-app confirm dialog ──────────────────────────────────────
     Replaces the grey native confirm() for destructive actions (it looked
     like a grey text box, and because a blocking dialog freezes the tap-
     restore queue, the cancelled tap's late click escaped the swallower and
     REOPENED it — "click Cancel and it shows again, twice"). One instance
     only: a second open-REQUEST while one is showing (double-fired taps)
     is ignored, and a 700ms cooldown after close stops any queued re-open.
     Appends into the active tool overlay when one is open so it stacks
     above tool sheets. */
  var _ltConfirmOpen = false;
  var _ltConfirmClosedAt = 0;
  window.__ltConfirm = function (opts) {
    opts = opts || {};
    if (_ltConfirmOpen) return;
    if (Date.now() - _ltConfirmClosedAt < 700) return;
    var old = document.getElementById("lt-confirm-dialog");
    if (old) old.remove();
    _ltConfirmOpen = true;
    var danger = opts.danger !== false;
    var root = document.createElement("div");
    root.id = "lt-confirm-dialog";
    root.className = "lt-confirm-modal";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(16,18,35,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:24px;font-family:'Inter',system-ui,sans-serif;animation:ltCfIn .18s ease";
    root.innerHTML =
      '<style>' +
        '@keyframes ltCfIn{from{opacity:0}to{opacity:1}}' +
        '@keyframes ltCfPop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}' +
        '#lt-confirm-card{animation:ltCfPop .2s cubic-bezier(.2,.9,.3,1.1)}' +
        '@media (prefers-reduced-motion:reduce){#lt-confirm-card{animation:none}}' +
      '</style>' +
      '<div id="lt-confirm-card" style="width:100%;max-width:330px;background:#fff;border-radius:26px;padding:24px 22px 18px;text-align:center;box-shadow:0 24px 60px rgba(8,10,25,.4)">' +
        '<div style="width:56px;height:56px;margin:0 auto 13px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:' + (danger ? '#FEE2E2' : '#EEF2FF') + '">' +
          '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="' + (danger ? '#DC2626' : '#4F46E5') + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6M19 6l-1 13.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5L5 6"/><path d="M10 11v5.5M14 11v5.5"/></svg>' +
        '</div>' +
        '<p style="color:#111;font-size:17px;font-weight:900;margin:0 0 7px">' + escapeHtml(opts.title || "Are you sure?") + '</p>' +
        '<p style="color:#6E6A5E;font-size:13.5px;line-height:1.5;margin:0 auto 18px">' + escapeHtml(opts.message || "") + '</p>' +
        '<button type="button" id="lt-confirm-yes" style="width:100%;background:' + (danger ? '#DC2626' : '#1F2937') + ';color:#fff;border:none;border-radius:999px;padding:13.5px;font-size:14.5px;font-weight:800;cursor:pointer;font-family:inherit">' + escapeHtml(opts.confirmLabel || "Delete") + '</button>' +
        '<button type="button" id="lt-confirm-no" style="width:100%;background:transparent;color:#8A8578;border:none;padding:13px 0 2px;font-size:13.5px;font-weight:700;cursor:pointer;font-family:inherit">' + escapeHtml(opts.cancelLabel || "Cancel") + '</button>' +
      '</div>';
    /* Always attach to <html>, never inside the full-screen tool overlay.
       #lt-overlay-root creates its own stacking context at the max z-index,
       so a dialog appended inside it rendered BEHIND tool content — you had
       to close the tool before the confirm became visible. */
    document.documentElement.appendChild(root);
    var openedAt = Date.now();
    var keyHandler = function (e) {
      if (e.key === "Escape") { e.stopPropagation(); close(false); }
    };
    function close(runConfirm) {
      if (!root.parentNode) return;
      document.removeEventListener("keydown", keyHandler, true);
      root.remove();
      _ltConfirmOpen = false;
      _ltConfirmClosedAt = Date.now();
      if (runConfirm && typeof opts.onConfirm === "function") opts.onConfirm();
      if (typeof opts.onClose === "function") opts.onClose();
    }
    root.addEventListener("click", function (e) {
      e.stopPropagation(); /* tool-overlay sheets/documents must not react to dialog taps */
      /* 300ms post-open guard: a ghost/queued click landing right after open
         can't cancel it or double-fire the confirm. */
      var t = e.target;
      /* The 300ms ghost-click guard must NOT swallow a real fast tap on the
         Delete button — that was the "delete does nothing" bug. */
      if (Date.now() - openedAt < 300 && t !== root
          && (!t || (t.id !== "lt-confirm-yes" && t.id !== "lt-confirm-no"))) return;
      if (t === root || (t && t.id === "lt-confirm-no")) { close(false); return; }
      if (t && t.id === "lt-confirm-yes") { close(true); }
    });
    document.addEventListener("keydown", keyHandler, true);
  };

  /* Reads the name of the activity currently open in the "How do you want
     to track this?" picker sheet, so the category log can remember which
     activity it was for — even if the user never types anything into the
     optional Label field. */
  function getPickerActivityName(target) {
    var cur = target, depth = 0;
    while (cur && depth < 12) {
      if (cur.querySelector) {
        var header = cur.querySelector(".font-bold.text-foreground.leading-tight");
        if (header) return (header.textContent || "").trim();
      }
      cur = cur.parentElement;
      depth++;
    }
    return "";
  }

  /**
    * Category selection is optional and is offered when an activity STARTS.
    * The timer is allowed to start even if the picker is closed or ignored.
   *
   * opts:
   *   showDuration  — if false, the "Duration (minutes)" field is hidden
   *                    (used when we're asking at start-time and the
   *                    duration isn't known yet).
   *   onSave(result) — called with {category, label, minutes} instead of
   *                    the default behaviour of writing straight to the
   *                    category log. If omitted, defaults to logging
   *                    immediately (original behaviour), used for the
   *                    rare fallback case where we ask after the fact.
   */
  var SOCIAL_MEDIA_SUBS = [
    { id: "sm_useful",    label: "Useful / Knowledge",    penalty: false },
    { id: "sm_waste",     label: "Time Waste / Scrolling", penalty: true  }
  ];

  function openCategoryModal(prefillMinutes, activityLabel, opts) {
    addStyle2();
    closeCategoryModal();
    opts = opts || {};
    var showDuration = opts.showDuration !== false;
    catModalMinutes = prefillMinutes || 0;
    catModalLabel = activityLabel || "";

    var selected = null;
    var selectedSub = null; /* for Social Media */
    var root = document.createElement("div");
    root.id = "lt-cat-modal-overlay";
    root.innerHTML =
      '<div class="lt-cat-modal">' +
      '<div class="lt-sheet-grip" id="lt-cat-grip" aria-hidden="true"></div>' +
      '<div class="lt-cat-modal-scroll">' +
        '<div class="lt-cat-modal-head">' +
          '<div>' +
            '<p class="lt-cat-modal-title">What type of activity is this?</p>' +
            '<p class="lt-cat-modal-sub">Add an optional tag so Life Value can track where your time goes. You can close this and keep tracking. Saved only on this device.</p>' +
          '</div>' +
          '<button type="button" class="lt-cat-modal-close" id="lt-cat-close" aria-label="Close">\u00D7</button>' +
        '</div>' +
        (showDuration ?
        '<div class="lt-cat-field-row">' +
          '<div class="lt-field"><label>Duration</label>' +
            '<div style="display:flex;gap:6px">' +
              '<input id="lt-cat-minutes" type="number" min="0" style="flex:1" value="' + (catModalMinutes || "") + '">' +
              '<select id="lt-cat-unit" style="flex:0 0 auto;border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));border-radius:6px;padding:0 6px;font-size:13px">' +
                '<option value="1">min</option>' +
                '<option value="60">hr</option>' +
                '<option value="1440">day</option>' +
                '<option value="43200">month</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="lt-field"><label>Label (optional)</label><input id="lt-cat-label" type="text" placeholder="e.g. Instagram" value="' + escapeHtml(catModalLabel) + '"></div>' +
        '</div>'
        :
        '<div class="lt-cat-field-row">' +
          '<div class="lt-field" style="flex:1"><label>Label (optional)</label><input id="lt-cat-label" type="text" placeholder="e.g. Instagram" value="' + escapeHtml(catModalLabel) + '"></div>' +
        '</div>') +
        '<div class="lt-cat-grid" id="lt-cat-grid">' +
          CATEGORIES.map(function (c) {
            return '<button type="button" class="lt-cat-chip" data-cat="' + escapeHtml(c) + '">' + escapeHtml(c) + '</button>';
          }).join("") +
        '</div>' +
        '<div id="lt-cat-reason-wrap" style="display:none;margin:0 0 14px">' +
          '<label style="display:block;font-size:11px;font-weight:800;color:hsl(var(--muted-foreground));margin:0 0 6px">Why was this time wasted? (optional)</label>' +
          '<textarea id="lt-cat-reason" class="lt-cat-reason" rows="2" placeholder="Write a short note about what happened..."></textarea>' +
        '</div>' +
        /* Social Media sub-picker — hidden until Social Media is selected */
        '<div id="lt-sm-subpicker" style="display:none;margin:10px 0 0">' +
          '<p style="font-size:12px;font-weight:700;color:hsl(var(--muted-foreground));margin:0 0 8px">What kind of Social Media?</p>' +
          '<div style="display:flex;flex-direction:column;gap:6px">' +
            SOCIAL_MEDIA_SUBS.map(function (s) {
              return '<button type="button" class="lt-sm-sub" data-sub="' + s.id + '" data-penalty="' + s.penalty + '" style="text-align:left;padding:10px 14px;border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));border-radius:10px;font-size:13px;font-weight:600;cursor:pointer">' + escapeHtml(s.label) + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
      '</div>' +
        '<div class="lt-cat-modal-actions">' +
          '<button class="lt-tool-primary" id="lt-cat-save" style="width:100%">Save tag &amp; continue</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    catModalRoot = root;
    root.__ltOnCancel = opts.onCancel;
    /* Grabber line is draggable: pull down to dismiss, pull up to expand. */
    ltSheetDragAttach(root, root.querySelector(".lt-cat-modal"), function () {
      closeCategoryModal("cancel");
    });
    /* Push a history state so Android back closes this modal instead of
       navigating the SPA (or appearing to "open" it via a ghost click). */
    if (!catModalPushedHistory) {
      try {
        history.pushState({ ltCatModal: true }, "");
        catModalPushedHistory = true;
      } catch (e) {}
    }

    /* Selecting "Time Waste" (or a penalised Social Media sub) reveals the
       Reason / Description fields below — bring them into view so the user
       actually discovers them instead of thinking the selection did nothing. */
    var scrollCatModalTo = function (el) {
      if (!el) return;
      try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
    };

    root.addEventListener("click", function (e) {
      /* Tapping the dimmed backdrop dismisses — before this, a tap OUTSIDE
         the sheet did NOTHING at all (no close, no feedback), which reads
         as the whole screen being frozen: the backdrop covers the bottom
         nav and every page control while it sits there. */
      if (e.target === root) {
        closeCategoryModal("cancel");
        return;
      }
      if (e.target.id === "lt-cat-close") {
        closeCategoryModal("cancel");
        return;
      }
      var chip = e.target.closest("[data-cat]");
      if (chip) {
        selected = chip.getAttribute("data-cat");
        selectedSub = null;
        root.querySelectorAll(".lt-cat-chip").forEach(function (c) { c.classList.remove("lt-cat-selected"); });
        chip.classList.add("lt-cat-selected");
        root.querySelectorAll(".lt-sm-sub").forEach(function (b) { b.style.background = "hsl(var(--background))"; });
        /* Show/hide sub-picker */
        var subPicker = document.getElementById("lt-sm-subpicker");
        if (subPicker) subPicker.style.display = selected === "Social Media" ? "block" : "none";
        var reasonWrap = document.getElementById("lt-cat-reason-wrap");
        if (reasonWrap) reasonWrap.style.display = selected === "Time Waste" ? "block" : "none";
        if (selected === "Time Waste") scrollCatModalTo(reasonWrap);
        else if (selected === "Social Media" && subPicker) scrollCatModalTo(subPicker);
        return;
      }
      var subBtn = e.target.closest("[data-sub]");
      if (subBtn) {
        selectedSub = subBtn.getAttribute("data-sub");
        root.querySelectorAll(".lt-sm-sub").forEach(function (b) { b.style.background = "hsl(var(--background))"; });
        subBtn.style.background = "hsl(var(--accent)/.15)";
        subBtn.style.borderColor = "hsl(var(--primary))";
        var reasonWrap2 = document.getElementById("lt-cat-reason-wrap");
        if (reasonWrap2) reasonWrap2.style.display =
          selected === "Social Media" && subBtn.getAttribute("data-penalty") === "true" ? "block" : "none";
        if (reasonWrap2 && reasonWrap2.style.display === "block") scrollCatModalTo(reasonWrap2);
        return;
      }
      if (e.target.id === "lt-cat-save") {
        var minutesInput = document.getElementById("lt-cat-minutes");
        var unitInput    = document.getElementById("lt-cat-unit");
        var labelInput   = document.getElementById("lt-cat-label");
        var reasonInput  = document.getElementById("lt-cat-reason");
        var rawVal  = Number(minutesInput && minutesInput.value) || 0;
        var unitMul = Number(unitInput && unitInput.value) || 1;
        var minutes = showDuration ? Math.round(rawVal * unitMul) : 0;
        var label   = (labelInput && labelInput.value.trim()) || "";
        var reason  = (reasonInput && reasonInput.value.trim()) || "";
        /* For Social Media, override category based on sub-choice */
        var finalCategory = selected || "";
        if (selected === "Social Media" && selectedSub) {
          var subInfo = SOCIAL_MEDIA_SUBS.filter(function (s) { return s.id === selectedSub; })[0];
          if (subInfo && subInfo.penalty) {
            finalCategory = "Time Waste"; /* counts as waste in focus/value */
          } else {
            finalCategory = "Study / Learning"; /* counts as productive */
          }
          label = label || (subInfo ? subInfo.label : "Social Media");
        }
        var result = { category: finalCategory, label: label, reason: reason, minutes: minutes };
        if (typeof opts.onSave === "function") {
          opts.onSave(result);
        } else {
          if (result.category) logCategoryEntry(result.category, result.label, result.minutes, result.reason);
        }
        closeCategoryModal("saved");
      }
    });
  }

  function logCategoryEntry(category, label, minutes, reason) {
    var entries = catLogEntries();
    entries.unshift({
      id: genId(), category: category, minutes: minutes || 0, label: label || "", reason: reason || "",
      date: today(), ldate: localDayKey(), savedAt: new Date().toISOString()
    });
    writeJson(CATLOG_KEY, entries);
  }

  /* ── Tile injection ────────────────────────────────────────────────────── */

  /* Something unique to the real Life Hub screen (a native tile that only
     exists there) — used to make sure findTileGrid() never mistakes some
     other page's 3-column grid for the Life Hub grid. Without this check,
     a Timer-page grid that briefly matched the same CSS shape (e.g. right
     after deleting an activity, mid re-render) would get all 13 tool tiles
     injected into it. */
  function isActuallyOnLifeHubScreen() {
    var spans = document.querySelectorAll("button span");
    for (var i = 0; i < spans.length; i++) {
      var t = (spans[i].textContent || "").trim();
      if (t === "Time Value" || t === "Screen Time") return true;
    }
    return false;
  }

  function findTileGrid() {
    if (!isActuallyOnLifeHubScreen()) return null;
    /* Strategy 1: find the grid container by walking up from the native
       "Time Value" or "Screen Time" button — the grid is the nearest
       ancestor whose computed display is "grid", "inline-grid", or "flex". */
    var spans = document.querySelectorAll("button span");
    for (var i = 0; i < spans.length; i++) {
      var t = (spans[i].textContent || "").trim();
      if (t !== "Time Value" && t !== "Screen Time") continue;
      var btn = spans[i].closest("button");
      if (!btn) continue;
      var cur = btn.parentElement;
      while (cur && cur !== document.body) {
        try {
          var ds = window.getComputedStyle(cur).display;
          if (ds === "grid" || ds === "inline-grid" || ds === "flex" || ds === "inline-flex") {
            if (cur.children.length >= 1
                && !cur.closest("[data-lt-enhancement],[data-lt-tile-injected],[data-lt-premium-section]")) {
              return cur;
            }
          }
        } catch (e) {}
        cur = cur.parentElement;
      }
    }
    /* Strategy 2: fallback — look for any grid/flex div on the page */
    var all = Array.prototype.slice.call(document.querySelectorAll("div"));
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.closest("[data-lt-enhancement],[data-lt-tile-injected]")) continue;
      try {
        var ds = window.getComputedStyle(el).display;
        if ((ds === "grid" || ds === "inline-grid" || ds === "flex" || ds === "inline-flex") && el.children.length >= 1) return el;
      } catch (e) {}
    }
    return null;
  }

  /* Time Value is a NATIVE app tile (not injected by makeTile), so we find
     it by its label text and swap its icon in-place. */
  function replaceNativeTileIcon(labelText, imgSrc) {
    var spans = document.querySelectorAll("button span.truncate, button span");
    for (var i = 0; i < spans.length; i++) {
      if ((spans[i].textContent || "").trim() !== labelText) continue;
      var btn = spans[i].closest("button");
      if (!btn) continue;
      var iconDiv = btn.querySelector("div");
      if (!iconDiv || iconDiv.getAttribute("data-lt-logo-swapped") === "1") continue;
      iconDiv.setAttribute("data-lt-logo-swapped", "1");
      iconDiv.style.overflow = "hidden";
      iconDiv.innerHTML = "";
      var img = document.createElement("img");
      img.src = imgSrc;
      img.style.cssText = "width:100%;height:100%;object-fit:cover;display:block;";
      iconDiv.appendChild(img);
      return;
    }
  }

  var TILE_LOGOS = {
    timevalue:   "./assets/icons/time-value.png",
    budget:      "./assets/icons/budget-tracker.png",
    emi:         "./assets/icons/emi-calculator.png",
    compound:    "./assets/icons/compound-interest.png",
    gram:        "./assets/icons/knowledge-gram.png",
    tasks:       "./assets/icons/tasks.png",
    lifevalue:   "./assets/icons/life-value.png",
    opp:         "./assets/icons/opportunity-cost.png",
    achievements: "./assets/icons/achievements.png",
  };

  var LT_NATIVE_META = {
    "Time Value":  { desc: "Track the value of your time every minute.", bg: "#DBEAFE", fg: "#2563EB", category: "time" },
    "Screen Time": { desc: "Monitor your screen time and digital balance.", bg: "#EDE9FE", fg: "#7C3AED", category: "time" }
  };
  var LT_CARD_STYLE = "width:100%;min-width:0;box-sizing:border-box;position:relative;padding:16px;border-radius:16px;background:#fff;border:1px solid rgba(0,0,0,0.06);box-shadow:0 1px 2px rgba(0,0,0,0.04);gap:8px;display:flex;";
  var LT_ICON_STYLE = "width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;";
  var LT_LABEL_STYLE = "font-weight:700;font-size:14px;margin-top:4px;color:hsl(var(--foreground));";
  var LT_DESC_STYLE = "font-size:12px;color:hsl(var(--muted-foreground));line-height:1.3;";

  function makeTile(tool, symbol, label, desc, bg, fg, locked, category, imgSrc) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-lifetime-tool", tool);
    btn.setAttribute("data-lt-tile-injected", "1");
    btn.setAttribute("data-lt-enh-tile", "1");
    btn.setAttribute("data-lt-category", category || "");
    btn.className = "flex flex-col items-start text-left";
    btn.style.cssText = LT_CARD_STYLE;
    var iconDiv = document.createElement("div");
    iconDiv.style.cssText = LT_ICON_STYLE + "background:" + bg + ";color:" + fg + ";";
    if (imgSrc) {
      var img = document.createElement("img");
      img.src = imgSrc;
      img.alt = "";
      img.style.cssText = "width:70%;height:70%;object-fit:contain;display:block";
      iconDiv.appendChild(img);
    } else {
      iconDiv.textContent = symbol;
    }
    if (locked) {
      iconDiv.style.opacity = ".55";
      var lock = document.createElement("span");
      lock.textContent = "\uD83D\uDD12";
      lock.style.cssText = "position:absolute;top:10px;right:10px;font-size:12px;";
      btn.appendChild(lock);
    }
    var labelDiv = document.createElement("div");
    labelDiv.style.cssText = LT_LABEL_STYLE;
    labelDiv.textContent = label;
    var descDiv = document.createElement("div");
    descDiv.style.cssText = LT_DESC_STYLE;
    descDiv.textContent = desc;
    btn.appendChild(iconDiv);
    btn.appendChild(labelDiv);
    btn.appendChild(descDiv);
    return btn;
  }

  /* Restyle the two native tiles (Time Value, Screen Time) into the same
     card look as the injected ones. Idempotent via data-lt-native-restyled. */
  function restyleNativeTiles(grid) {
    var spans = grid.querySelectorAll("button span");
    for (var i = 0; i < spans.length; i++) {
      var label = (spans[i].textContent || "").trim();
      var meta = LT_NATIVE_META[label];
      if (!meta) continue;
      var btn = spans[i].closest("button");
      if (!btn || btn.getAttribute("data-lt-native-restyled") === "1") continue;
      btn.setAttribute("data-lt-native-restyled", "1");
      btn.setAttribute("data-lt-category", meta.category || "");
      btn.className = "flex flex-col items-start text-left";
      btn.style.cssText = LT_CARD_STYLE;
      var iconDiv = btn.querySelector("div");
      if (iconDiv) {
        iconDiv.innerHTML = "";
        iconDiv.textContent = label === "Time Value" ? getCurrency().symbol : "\u23F1";
        iconDiv.style.cssText = LT_ICON_STYLE + "background:" + meta.bg + ";color:" + meta.fg + ";";
      }
      spans[i].style.cssText = LT_LABEL_STYLE;
      if (!btn.querySelector("[data-lt-native-desc]")) {
        var desc = document.createElement("div");
        desc.setAttribute("data-lt-native-desc", "1");
        desc.style.cssText = LT_DESC_STYLE;
        desc.textContent = meta.desc;
        btn.appendChild(desc);
      }
    }
  }

  /* Hide native Screen Time and native Time Value tiles. The native
     tiles have a different look from our injected card-style tiles.
     We hide both and inject our own Time Value card with overlay. */
  var _ltHideNativeStarted = false;
  function _applyHideNativeTiles() {
    try {
      var spans = document.querySelectorAll("button span");
      for (var i = 0; i < spans.length; i++) {
        var txt = (spans[i].textContent || "").trim();
        if (txt === "Screen Time" || txt === "Time Value") {
          var btn = spans[i].closest("button");
          if (btn && !btn.classList.contains("lt-hide-native-st")) {
            btn.classList.add("lt-hide-native-st");
          }
        }
      }
    } catch (e) {}
  }
  function hideNativeScreenTime() {
    if (_ltHideNativeStarted) return;
    _ltHideNativeStarted = true;
    _applyHideNativeTiles();
    try {
      var observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].addedNodes.length) { _applyHideNativeTiles(); break; }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  function mountLifeHubTools() {
    if (activeOverlay) return;
    var grid = findTileGrid();
    if (!grid) {
      var stray = document.querySelectorAll("[data-lt-enh-tile]");
      for (var i = 0; i < stray.length; i++) stray[i].remove();
      var searchWrap = document.getElementById("lt-hub-search-wrap");
      if (searchWrap) searchWrap.remove();
      return;
    }
    grid.classList.add("lt-hub-grid-2col");
    if (!grid.querySelector("[data-lt-tile-injected]")) {
      grid.appendChild(makeTile("timevalue", getCurrency().symbol, "Time Value Calculator", "Set your salary and know the value of every minute.", "#DBEAFE", "#2563EB", false, "time"));
      grid.appendChild(makeTile("budget",   "\uD83D\uDCB3", "Budget Tracker",     "Manage income, expenses and your balance.",         "#FEF3C7", "#B45309", !isPro(), "finance"));
      grid.appendChild(makeTile("emi",      "\uD83E\uDDEE", "EMI Calculator",     "Plan your loans and calculate EMI smartly.",        "#E0E7FF", "#4338CA", false, "finance"));
      grid.appendChild(makeTile("compound", "\uD83D\uDCC8", "Compound Interest",  "See how your money grows when compounding.",         "#FCE7F3", "#BE185D", false, "finance"));
      grid.appendChild(makeTile("gram",     "\uD83D\uDCD6", "Knowledge Gram",     "Track what you learn and grow every day.",           "#D1FAE5", "#047857", false, "productivity"));
      grid.appendChild(makeTile("tasks",    "\u2705",       "My Tasks",           "Organize your tasks and things to do.",              "#DCFCE7", "#15803D", false, "productivity"));
      grid.appendChild(makeTile("routine",  "\uD83D\uDD52", "Routine Trackers",   "Build your daily time table and tick off each slot.", "#E0F2FE", "#0369A1", false, "time"));
      grid.appendChild(makeTile("lifevalue","\u2764\uFE0F", "Life Value",         "Calculate and improve your overall life value.",     "#FEE2E2", "#B91C1C", !isPro(), "time"));
      grid.appendChild(makeTile("opp",      "\u25C6",       "Opportunity Cost",   "See what else your time or money could do.",         "#E0F2FE", "#0369A1", false, "finance"));
      grid.appendChild(makeTile("itemcost", "\uD83D\uDED2", "Item Time Cost Calculator", "See how many hours of work an item really costs.", "#FFEDD5", "#C2410C", false, "finance"));
      grid.appendChild(makeTile("prodscore", "\uD83D\uDCCA", "Productivity Score", "Your 0-100 score for today, from real logged time.", "#EEF2FF", "#4F46E5", false, "productivity"));
      grid.appendChild(makeTile("focus",    "\uD83C\uDFA7", "Focus Mode",         "25-min focus timer with ambient sounds.",             "#ECFDF5", "#059669", false, "time"));
      grid.appendChild(makeTile("wastebudget", "\u26A0\uFE0F", "Time Waste Budget", "Set a daily waste limit and get a red alert.",       "#FEF2F2", "#DC2626", false, "time"));
      grid.appendChild(makeTile("doomscroll", "\uD83D\uDCF1", "Doom scroll stopper", "See how many reels and shorts you watched today.", "#EDE9FE", "#6D28D9", false, "time"));
      grid.appendChild(makeTile("achievements", "\uD83C\uDFC1", "Achievements",   "Milestones and badges you've unlocked.",             "#FFF7ED", "#C2410C", false, "productivity"));
      grid.appendChild(makeTile("bucketlist",   "\uD83C\uDF1F", "Bucket List",    "Your dreams and goals — check them off for life.",   "#F5F3FF", "#6D28D9", false, "productivity"));
      grid.appendChild(makeTile("sixjars",     "\uD83E\uDEB4", "6 Jars",         "Split your salary into 6 purposeful money jars.",    "#F0FDF4", "#166534", false, "finance", "assets/icons/jar-savings.png"));
    }
    /* ADDITIVE: six psychology-based productivity formulas (always re-applied) */
    if (!grid.querySelector('[data-lifetime-tool="formulas"]')) {
      grid.appendChild(makeTile("formulas",   "\uD83E\uDDE0", "Focus Formulas",    "Switch Tax, Hemingway, Parkinson, Buffett, Ultradian, 10-10-10.", "#EEF2FF", "#4F46E5", false, "productivity"));
    }
    hideNativeScreenTime();
    ensureLifeHubSearch(grid);
  }

  /* ── Life Hub search + category filter ───────────────────────────────── */

  var LT_HUB_FILTERS = [
    { id: "all",          label: "All" },
    { id: "time",         label: "Time" },
    { id: "finance",      label: "Finance" },
    { id: "productivity", label: "Productivity" }
  ];

  function ensureLifeHubSearch(grid) {
    var wrap = document.getElementById("lt-hub-search-wrap");
    if (wrap) {
      /* React can re-render the page and drop our node from the tree
         even though the id lookup above still finds a detached element
         on some builds — guard by checking it's actually attached. */
      if (wrap.isConnected && grid.parentElement && grid.parentElement.contains(wrap)) {
        applyLifeHubFilter();
        return;
      }
      wrap.remove();
    }
    wrap = document.createElement("div");
    wrap.id = "lt-hub-search-wrap";
    wrap.className = "lt-hub-search-wrap";
    wrap.innerHTML =
      '<div class="lt-hub-search-box">' +
        '<span class="lt-hub-search-icon">\uD83D\uDD0D</span>' +
        '<input id="lt-hub-search-input" class="lt-hub-search-input" type="text" placeholder="Search tools...">' +
        '<button type="button" id="lt-hub-search-clear" class="lt-hub-search-clear" aria-label="Clear search">\u2715</button>' +
      '</div>' +
      '<div class="lt-hub-filter-row" id="lt-hub-filter-row">' +
        LT_HUB_FILTERS.map(function (f) {
          return '<button type="button" class="lt-hub-filter-chip' + (f.id === "all" ? " lt-hub-filter-active" : "") + '" data-cat="' + f.id + '">' + escapeHtml(f.label) + '</button>';
        }).join("") +
      '</div>';
    grid.parentElement.insertBefore(wrap, grid);

    var input = wrap.querySelector("#lt-hub-search-input");
    var clearBtn = wrap.querySelector("#lt-hub-search-clear");
    input.addEventListener("input", applyLifeHubFilter);
    clearBtn.addEventListener("click", function () {
      input.value = "";
      applyLifeHubFilter();
      input.focus();
    });
    Array.prototype.slice.call(wrap.querySelectorAll(".lt-hub-filter-chip")).forEach(function (chip) {
      chip.addEventListener("click", function () {
        Array.prototype.slice.call(wrap.querySelectorAll(".lt-hub-filter-chip")).forEach(function (c) {
          c.classList.remove("lt-hub-filter-active");
        });
        chip.classList.add("lt-hub-filter-active");
        applyLifeHubFilter();
      });
    });
    applyLifeHubFilter();
  }

  function applyLifeHubFilter() {
    var grid = findTileGrid();
    var wrap = document.getElementById("lt-hub-search-wrap");
    if (!grid || !wrap) return;
    var input = wrap.querySelector("#lt-hub-search-input");
    var q = ((input && input.value) || "").trim().toLowerCase();
    var clearBtn = wrap.querySelector("#lt-hub-search-clear");
    if (clearBtn) clearBtn.style.display = q ? "" : "none";
    var activeChip = wrap.querySelector(".lt-hub-filter-active");
    var cat = activeChip ? activeChip.getAttribute("data-cat") : "all";
    var visibleCount = 0;
    Array.prototype.slice.call(grid.children).forEach(function (tile) {
      /* Never let the filter hide React's Premium cards. */
      if (tile.closest("[data-lt-premium-section]")) return;
      var text = (tile.textContent || "").toLowerCase();
      var tcat = tile.getAttribute("data-lt-category") || "";
      var matchesQ = !q || text.indexOf(q) !== -1;
      var matchesCat = cat === "all" || tcat === cat;
      var show = matchesQ && matchesCat;
      tile.style.display = show ? "" : "none";
      if (show) visibleCount++;
    });
    var empty = document.getElementById("lt-hub-empty");
    if (!visibleCount) {
      if (!empty) {
        empty = document.createElement("div");
        empty.id = "lt-hub-empty";
        empty.className = "lt-hub-empty";
        empty.textContent = "No tools match your search.";
        grid.parentElement.insertBefore(empty, grid.nextSibling);
      }
    } else if (empty) {
      empty.remove();
    }
  }

  function ensureLifeHubScrollIndicator(grid) {
    if (!isActuallyOnLifeHubScreen()) return;
    var arrow = document.getElementById("lt-lifehub-scroll-arrow");
    if (!arrow) {
      arrow = document.createElement("div");
      arrow.id = "lt-lifehub-scroll-arrow";
      arrow.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
      (document.body || document.documentElement).appendChild(arrow);
    }
    var scrollParent = grid.closest("[style*='overflow']") || grid.parentElement;
    function check() {
      if (!isActuallyOnLifeHubScreen() || activeOverlay) { arrow.style.display = "none"; return; }
      var s = scrollParent || grid.parentElement;
      if (!s) return;
      var atBottom = s.scrollTop + s.clientHeight >= s.scrollHeight - 8;
      arrow.style.display = atBottom ? "none" : "flex";
    }
    if (scrollParent) {
      scrollParent.removeEventListener("checklh", check);
      scrollParent.addEventListener("scroll", check, { passive: true });
    }
    check();
  }

  /* ── Overlay management ────────────────────────────────────────────────── */

  function getOverlayRoot() {
    var r = document.getElementById("lt-overlay-root");
    /* A root that is animating out must never be reused — remove it now. */
    if (r && r.getAttribute("data-lt-closing")) { r.remove(); r = null; }
    if (!r) {
      r = document.createElement("div");
      r.id = "lt-overlay-root";
      document.documentElement.appendChild(r);
    }
    return r;
  }

  /* Track whether openOverlay() pushed a history entry that closeOverlay()
     must pop. Without this, each opened tool left a dead entry and the user
     had to press Android Back ~20 times to get past Life Hub. */
  var overlayHistoryPushed = false;

  function closeOverlay(fromPopstateOrReopen) {
    setDoomToolOpenNative(false);
    /* Clear the alert→tool deep-link markers on ANY close so the 600ms
       watchOverlayOpenTool tick can't re-open the tool ~1s after Back. */
    try {
      localStorage.removeItem("lt_overlay_open_tool");
      localStorage.removeItem("lt_overlay_open_tool_at");
    } catch (e) {}
    window.__ltDeepLinkOpen = false;
    /* If WE pushed a history entry and the close was user-initiated (a tap
       on Back / ✕, not a popstate already consumed by Back), pop that entry
       so the history stack doesn't accumulate one dead state per tool. */
    if (overlayHistoryPushed && !fromPopstateOrReopen) {
      overlayHistoryPushed = false;
      try { history.back(); } catch (e) {}
    } else if (fromPopstateOrReopen) {
      overlayHistoryPushed = false;
    }
    var r = document.getElementById("lt-overlay-root");
    if (r && !r.getAttribute("data-lt-closing")) {
      /* Slide OUT to the right (mirrors the slide-in) before teardown, so
         closing a Life Hub tool plays the same animation backwards. */
      r.setAttribute("data-lt-closing", "1");
      r.style.pointerEvents = "none";
      r.style.animation = "lt-tool-out .24s ease-in forwards";
      var dead = r;
      setTimeout(function () { if (dead.parentNode) dead.remove(); }, 250);
    } else if (r) {
      r.remove();
    }
    activeOverlay   = null;
    budgetEditingId = null;
    budgetAddingNew = false;
      routineEditingId = null;
    /* Kill any stale modals that were appended to document.body and would
       otherwise persist over the newly-visible screen after the overlay
       is torn down (e.g. upgrade prompt, plans screen, checkout). */
    ["lt-upgrade-modal", "lt-plans-modal", "lt-checkout-modal"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    if (_routineMidnightTimer) { clearInterval(_routineMidnightTimer); _routineMidnightTimer = null; }
    /* These per-tool background tickers must be killed here, not just left
       to self-detect a missing DOM node — otherwise closing a tool with
       Back (instead of Stop) leaves a 1s interval running forever, and
       opening/closing tools repeatedly stacks these up, causing exactly
       the "everything feels delayed" lag from many timers firing every
       second in the background. */
    if (_wasteBudgetTimer) { clearInterval(_wasteBudgetTimer); _wasteBudgetTimer = null; }
    if (_tvCalcTimer) { clearInterval(_tvCalcTimer); _tvCalcTimer = null; }
    if (_focusInterval && !(readJson(FOCUS_STATE_KEY, {}).endsAt > Date.now())) {
      /* Only kill the focus ticker if a focus session isn't actually
         still running — an active focus timer should keep counting down
         in the background so it's correct when you come back to it. */
      clearInterval(_focusInterval); _focusInterval = null;
    }
    document.body.style.overflow = "";
    /* Hard safety net: the Knowledge Gram tool forces a solid black
       background on the overlay while open. If that class/style ever
       leaked onto <html>/<body> instead of staying scoped to the
       (now-removed) overlay node, scrub it here so no black background
       can persist over the app after closing. */
    document.documentElement.classList.remove("lt-gram-mode");
    document.body.classList.remove("lt-gram-mode");
    if (document.body.style.background === "#000" || document.body.style.backgroundColor === "#000") {
      document.body.style.background = "";
      document.body.style.backgroundColor = "";
    }
    if (document.documentElement.style.background === "#000" || document.documentElement.style.backgroundColor === "#000") {
      document.documentElement.style.background = "";
      document.documentElement.style.backgroundColor = "";
    }
    /* Achievement slots removed from timer home — no refresh needed */
  }

  function openOverlay(renderer) {
    closeOverlay(true); /* silently drop any previous tool's history entry */
    /* Push a history state so the Android back button fires popstate and
       closes the overlay instead of closing the app or going back in SPA. */
    history.pushState({ ltOverlay: true }, "");
    overlayHistoryPushed = true;
    var root = getOverlayRoot();
    /* Mobile browsers/WebViews sometimes replay a "ghost click" ~300ms
       after the tap that opened this overlay, landing on whatever now
       sits at the same screen coordinates. If that happens to be the
       Tasks FAB (bottom-right, a common spot for a Life Hub tile too),
       the "New Task" sheet appears to open on its own. Tools can check
       this timestamp to ignore clicks that land suspiciously soon after
       opening. */
    root.dataset.openedAt = String(Date.now());
    document.body.style.overflow = "hidden";
    activeOverlay = root;
    /* First render plays the entrance (.lt-tool-shell slide/fade). Every
       tool then re-renders by wiping activeOverlay.innerHTML — which used
       to REPLAY that entrance on EVERY button click (Focus Mode play/
       start/stop, Routine tabs, 6 Jars…): the whole panel faded and slid
       in again, reading as "the page refreshed". The CSS guard
       #lt-overlay-root[data-rendered] .lt-tool-shell{animation:none}
       existed for exactly this but was never switched on — set it right
       after the first render so later rebuilds are silent. */
    root.removeAttribute("data-rendered");
    root.addEventListener("click", function (e) {
      var action = e.target.closest("[data-lt-action]");
      if (!action) return;
      var name = action.getAttribute("data-lt-action");
      if (name === "close")          { closeOverlay(); }
      if (name === "budget-new")     { budgetEditingId = null; budgetAddingNew = true; renderBudget(); }
      if (name === "budget-edit")    { budgetEditingId = action.getAttribute("data-id"); budgetAddingNew = false; renderBudget(); }
      if (name === "budget-delete")  {
        var delItemId = action.getAttribute("data-id");
        window.__ltConfirm({
          title: "Delete entry?",
          message: "This budget entry will be removed permanently.",
          confirmLabel: "Delete",
          onConfirm: function () {
            var items = readJson(BUDGET_KEY, []);
            writeJson(BUDGET_KEY, items.filter(function (i) { return i.id !== delItemId; }));
            renderBudget();
          }
        });
      }
      if (name === "budget-cancel")  { budgetEditingId = null; budgetAddingNew = false; renderBudget(); }
      if (name === "emi-again")      { renderEmi(); }
      if (name === "compound-again") { renderCompound(); }
    });
    renderer();
    root.dataset.rendered = "1";
  }

  /* ── Shared helpers ────────────────────────────────────────────────────── */

  /* Safety net for "sometimes the whole app stops scrolling / is stuck".
     Every vanilla overlay and scroll lock is paired with a state flag, but
     one missed close (a fast back press, a navigation racing a modal) can
     leave a fixed layer or body overflow:hidden behind with no way to
     dismiss it. Run on every enhancement pass: anything whose owner says
     it should not exist gets force-cleared. */
  function sweepStuckUi() {
    try {
      if (activeOverlay && !document.getElementById("lt-overlay-root")) {
        activeOverlay = null; /* root vanished — drop the stale flag so
                                  enhancements + scroll restore resume */
        document.body.style.overflow = "";
      }
      if (!activeOverlay) {
        if (document.body.style.overflow === "hidden") document.body.style.overflow = "";
        var strayRoot = document.getElementById("lt-overlay-root");
        if (strayRoot) strayRoot.remove();
      }
      if (!catModalRoot) {
        var strayCat = document.getElementById("lt-cat-modal-overlay");
        if (strayCat) strayCat.remove();
      }
      if (!_clockPickerState) {
        var strayClock = document.getElementById("lt-clockpicker-overlay");
        if (strayClock) strayClock.remove();
      }
    } catch (e) {}
  }

  function toolHeader(title, description, backId) {
    /* backId: optional. Sub-pages (e.g. 6 Jars → Monthly Salary / Jar
       Settings) pass an id here so their ← Back steps back ONE level instead
       of the default data-lt-action="close" which tears down the whole tool.
       Passing backId === false hides the Back button entirely. */
    var backAttrs = backId === false
      ? null
      : (backId ? 'id="' + backId + '"' : 'data-lt-action="close"');
    var backHtml = backAttrs ? '<button class="lt-tool-close" ' + backAttrs + '>\u2190 Back</button>' : '';
    return (
      '<div class="lt-tool-top">' +
        backHtml +
        '<div>' +
          '<p class="lt-tool-kicker">Life Hub</p>' +
          '<h1 class="lt-tool-heading">' + escapeHtml(title) + '</h1>' +
          '<p class="lt-tool-description">' + escapeHtml(description) + '</p>' +
        '</div>' +
      '</div>'
    );
  }

  function field(label, name, value, placeholder, type, size, element) {
    var tag = element === "textarea" ? "textarea" : "input";
    var cls = "lt-field" + (size === "full" ? " full" : "");
    var attrs = 'name="' + name + '" placeholder="' + escapeHtml(placeholder || "") + '"';
    if (tag === "input") attrs += ' type="' + (type || "text") + '" value="' + escapeHtml(value || "") + '"';
    return '<div class="' + cls + '"><label>' + escapeHtml(label) + '</label><' + tag + ' ' + attrs + '>' +
      (tag === "textarea" ? escapeHtml(value || "") : "") + '</' + tag + '></div>';
  }

  /* ── Budget Tracker ────────────────────────────────────────────────────── */

  function budgetItems() {
    var items = readJson(BUDGET_KEY, []);
    return Array.isArray(items) ? items : [];
  }

  function datalistField(label, name, value, placeholder, listId, options) {
    var opts = options.map(function (o) { return '<option value="' + escapeHtml(o) + '">'; }).join("");
    return (
      '<div class="lt-field">' +
        '<label>' + escapeHtml(label) + '</label>' +
        '<input name="' + name + '" list="' + listId + '" value="' + escapeHtml(value || "") + '" placeholder="' + escapeHtml(placeholder) + '">' +
        '<datalist id="' + listId + '">' + opts + '</datalist>' +
      '</div>'
    );
  }

  function renderBudgetForm(item, categories, payments) {
    item = item || {};
    categories = categories || [];
    payments   = payments   || [];
    var isEdit = !!budgetEditingId;
    /* Category = a real dropdown (not a free-text datalist). Existing used
       categories first, then a few sensible defaults so it's never empty. */
    var DEFAULT_CATS = ["Food", "Groceries", "Travel", "Transport", "Bills", "Rent", "Shopping", "Health", "Medical", "Education", "Entertainment", "Subscriptions", "Dining Out", "Coffee", "Fuel", "Insurance", "Investments", "Savings", "Gifts", "Charity", "Repairs", "Utilities", "Internet", "Phone", "Electronics", "Mobile", "Laptop", "Appliances", "Furniture", "Clothing", "Fashion", "Beauty", "Books", "Sports", "Fitness", "Hobbies", "Gaming", "Tools", "Software", "Events", "Wedding", "Vacation", "Hotel", "Flights", "Taxes", "Fees", "Services", "Maintenance", "Cleaning", "Laundry", "Salon", "Dental", "Eyewear", "Pet", "Kids", "Baby", "Other"];
    var catOpts = Array.from(new Set(categories.concat(DEFAULT_CATS)));
    var catSelect =
      '<div class="lt-field">' +
        '<label>Category</label>' +
        '<select name="category" class="lt-dropdown">' +
          '<option value="">Select category</option>' +
          catOpts.map(function (c) {
            return '<option' + (item.category === c ? " selected" : "") + '>' + escapeHtml(c) + '</option>';
          }).join("") +
        '</select>' +
      '</div>';
    var locked = item.noValidation ? " locked" : "";
    /* Back must step back to the expense LIST, not tear down the whole
       Budget Tracker (the header's default action is close-overlay). */
    return (
      '<form class="lt-tool-card" data-lt-budget-form>' +
        '<p class="lt-card-title">' + (isEdit ? "Edit expense" : "New expense") + '</p>' +
        '<p class="lt-card-subtitle">Stored privately on this device only.</p>' +
        '<div class="lt-form-grid">' +
          field("Name", "name", item.name, "e.g. Electricity bill") +
          field("Amount paid (" + getCurrency().symbol + ")", "amount", item.amount, "0", "number") +
          field("Purchase date", "purchaseDate", item.purchaseDate || today(), "", "date") +
          catSelect +
          datalistField("Payment method", "paymentMethod", item.paymentMethod, "e.g. UPI", "lt-dl-payment", payments) +
          field("Payment details", "paymentDetails", item.paymentDetails, "Bank, UPI app, card") +
          '<div class="lt-field' + locked + '" data-lt-valid-wrap>' +
            '<label>Valid until</label>' +
            '<input name="validUntil" data-lt-valid-input type="date" value="' + escapeHtml(item.validUntil || "") + '"' + (item.noValidation ? " disabled" : "") + '>' +
          '</div>' +
          '<label class="lt-check"><input type="checkbox" name="noValidation" data-lt-noval' + (item.noValidation ? " checked" : "") + '> No validation</label>' +
          field("Seller phone number", "phone", item.phone, "Optional") +
          field("Seller email", "email", item.email, "Optional", "email") +
          field("Notes", "notes", item.notes, "Optional notes", "text", "full", "textarea") +
        '</div>' +
        '<div class="lt-form-actions">' +
          '<button type="button" class="lt-tool-secondary lt-cancel-btn" data-lt-action="budget-cancel">Cancel</button>' +
          '<button class="lt-tool-primary" type="submit">' + (isEdit ? "Save changes" : "Add expense") + '</button>' +
        '</div>' +
      '</form>'
    );
  }

  function renderBudget() {
    var items = budgetItems();
    var editing = budgetEditingId ? items.find(function (i) { return i.id === budgetEditingId; }) : null;
    var showForm = budgetAddingNew || !!budgetEditingId;

    var filtered = items.filter(function (i) {
      return (!budgetQuery || (i.name + " " + (i.notes || "") + " " + (i.paymentDetails || "")).toLowerCase().indexOf(budgetQuery.toLowerCase()) !== -1) &&
             (!budgetCategory || i.category === budgetCategory) &&
             (!budgetPayment  || i.paymentMethod === budgetPayment);
    });
    var total      = items.reduce(function (s, i) { return s + (Number(i.amount) || 0); }, 0);
    var month      = new Date().toISOString().slice(0, 7);
    var monthTotal = items.filter(function (i) { return String(i.purchaseDate || "").slice(0, 7) === month; })
                         .reduce(function (s, i) { return s + (Number(i.amount) || 0); }, 0);
    var categories = Array.from(new Set(items.map(function (i) { return i.category; }).filter(Boolean)));
    var payments   = Array.from(new Set(items.map(function (i) { return i.paymentMethod; }).filter(Boolean)));

    var rows = filtered.map(function (i) {
      var name = escapeHtml(i.name || "Untitled");
      var amt  = escapeHtml(money(i.amount));
      var metaBits = [];
      if (i.purchaseDate) metaBits.push('<span class="lt-eb-meta-bit">' + escapeHtml(formatDate(i.purchaseDate)) + '</span>');
      metaBits.push('<span class="lt-tag">' + escapeHtml(i.category || "Uncategorized") + '</span>');
      if (i.paymentMethod) metaBits.push('<span class="lt-tag blue">' + escapeHtml(i.paymentMethod) + '</span>');
      if (i.noValidation) metaBits.push('<span class="lt-eb-meta-bit">No validation</span>');
      else if (i.validUntil) metaBits.push('<span class="lt-eb-meta-bit">Valid until ' + escapeHtml(formatDate(i.validUntil)) + '</span>');
      var extraBits = [];
      if (i.paymentDetails) extraBits.push(escapeHtml(i.paymentDetails));
      if (i.phone) extraBits.push('Seller phone: ' + escapeHtml(i.phone));
      if (i.email) extraBits.push('Seller email: ' + escapeHtml(i.email));
      if (i.notes) extraBits.push(escapeHtml(i.notes));
      return '' +
        '<div class="lt-eb-row">' +
          '<div class="lt-eb-top">' +
            '<span class="lt-eb-name" title="' + name + '">' + name + '</span>' +
            '<span class="lt-eb-amt">' + amt + '</span>' +
          '</div>' +
          '<div class="lt-eb-meta">' + metaBits.join("") + '</div>' +
          (extraBits.length ? '<div class="lt-eb-extra">' + extraBits.join(" \u00b7 ") + '</div>' : "") +
          '<div class="lt-eb-actions">' +
            '<button class="lt-tool-secondary" data-lt-action="budget-edit" data-id="' + escapeHtml(i.id) + '">Edit</button>' +
            '<button class="lt-tool-danger" data-lt-action="budget-delete" data-id="' + escapeHtml(i.id) + '">Delete</button>' +
          '</div>' +
        '</div>';
    }).join("");

    /* While the add/edit form is open, show ONLY the form: the 3 summary
       boxes, the search/filters row and the expense list are hidden so the
       user isn't distracted (per feedback). */
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Budget Tracker", "Private expense tracking \u2014 stored only on this device.",
                   showForm ? "lt-budget-back" : null) +
        (showForm ? "" :
          '<div class="lt-summary-grid">' +
            '<div class="lt-summary-card lt-summary-count"><small>Expenses</small><strong>' + items.length + '</strong></div>' +
            '<div class="lt-summary-card"><small>Total paid</small><strong>' + escapeHtml(money(total)) + '</strong></div>' +
            '<div class="lt-summary-card"><small>This month</small><strong>' + escapeHtml(money(monthTotal)) + '</strong></div>' +
          '</div>') +
        (showForm ? renderBudgetForm(editing || {}, categories, payments) : "") +
        (showForm ? "" :
        '<div class="lt-budget-actions">' +
          '<input data-lt-budget-search placeholder="Search expenses" value="' + escapeHtml(budgetQuery) + '">' +
          '<button class="lt-tool-primary" data-lt-action="budget-new">+ New expense</button>' +
        '</div>') +
        (showForm ? "" :
        '<div class="lt-budget-list">' +
          (rows || '<div class="lt-empty">No expenses yet. Tap \u201C+ New expense\u201D to add one.</div>') +
        '</div>') +
      '</div>';

    var search = activeOverlay.querySelector("[data-lt-budget-search]");
    if (search) search.addEventListener("input", function () { budgetQuery = this.value; renderBudget(); });

    /* ← Back on the add/edit sub-page steps back to the expense list
       instead of closing the whole Budget Tracker tool. Mirrors the 6 Jars
       back wiring (lt-jars-salary-back). */
    var budgetBack = activeOverlay.querySelector("#lt-budget-back");
    if (budgetBack) budgetBack.addEventListener("click", function () {
      budgetEditingId = null; budgetAddingNew = false; renderBudget();
    });

    /* No-validation checkbox: greys out + locks the "Valid until" date. */
    var noval = activeOverlay.querySelector("[data-lt-noval]");
    if (noval) noval.addEventListener("change", function () {
      var wrap = activeOverlay.querySelector("[data-lt-valid-wrap]");
      var inp  = activeOverlay.querySelector("[data-lt-valid-input]");
      if (!wrap || !inp) return;
      if (this.checked) {
        wrap.classList.add("locked");
        inp.setAttribute("disabled", "disabled");
      } else {
        wrap.classList.remove("locked");
        inp.removeAttribute("disabled");
      }
    });

    var form = activeOverlay.querySelector("[data-lt-budget-form]");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      function val(n) { return ((form.querySelector('[name="' + n + '"]') || {}).value || "").trim(); }
      var name = val("name");
      if (!name) { ltToolActionFail(); return; }
      var entry = {
        id: budgetEditingId || String(Date.now()),
        name: name,
        amount: Number(val("amount")) || 0,
        purchaseDate: val("purchaseDate") || today(),
        category: val("category"),
        paymentMethod: val("paymentMethod"),
        paymentDetails: val("paymentDetails"),
        validUntil: val("validUntil"),
        noValidation: !!((form.querySelector('[name="noValidation"]') || {}).checked),
        phone: val("phone"),
        email: val("email"),
        notes: val("notes"),
        savedAt: new Date().toISOString()
      };
      var saved = budgetItems();
      var idx = saved.findIndex(function (i) { return i.id === entry.id; });
      if (idx === -1) saved.unshift(entry); else saved[idx] = entry;
      writeJson(BUDGET_KEY, saved);
      budgetEditingId = null; budgetAddingNew = false;
      renderBudget();
    });
  }

  /* ── EMI Calculator ────────────────────────────────────────────────────── */

  function renderEmi() {
    var saved = ltFreshHistory(readJson(EMI_KEY, []));
    var d = saved[0] || { principal: "", rate: "", months: "" };
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("EMI Calculator", "Estimate monthly payments and total interest for a loan.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Loan details</p>' +
          '<form data-lt-emi-form>' +
            '<div class="lt-calc-grid">' +
              field("Loan amount (" + getCurrency().symbol + ")", "principal", d.principal, "e.g. 500000", "number") +
              field("Annual interest rate (%)", "rate", d.rate, "e.g. 10.5", "number") +
              field("Tenure (months)", "months", d.months, "e.g. 60", "number") +
            '</div>' +
            '<div class="lt-form-actions"><button class="lt-tool-primary" type="submit">Calculate</button></div>' +
          '</form>' +
        '</div>' +
        '<div data-lt-emi-result class="lt-tool-card lt-empty">Enter loan details above to see your EMI.</div>' +
      '</div>';
    var form = activeOverlay.querySelector("[data-lt-emi-form]");
    var result = activeOverlay.querySelector("[data-lt-emi-result]");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      function val(n) { return Number((form.querySelector('[name="' + n + '"]') || {}).value) || 0; }
      var principal = val("principal"), annual = val("rate"), months = val("months");
      if (!principal || !months) { ltToolActionFail(); result.textContent = "Please enter loan amount and tenure."; return; }
      var r = annual / 1200;
      var emi = r ? principal * r * Math.pow(1 + r, months) / (Math.pow(1 + r, months) - 1) : principal / months;
      var total = emi * months, interest = total - principal;
      saved.unshift({ principal: principal, rate: annual, months: months, emi: emi, total: total, interest: interest, savedAt: new Date().toISOString() });
      writeJson(EMI_KEY, ltFreshHistory(saved).slice(0, 10));
      result.className = "lt-tool-card";
      result.innerHTML =
        '<div class="lt-calc-result">' +
          '<small>Monthly EMI</small>' +
          '<strong>' + escapeHtml(money(emi)) + '</strong>' +
          '<p>Total: ' + escapeHtml(money(total)) + ' \u00B7 Interest: ' + escapeHtml(money(interest)) + '</p>' +
        '</div>' +
        '<div class="lt-history-row"><span>Loan amount</span><strong>' + escapeHtml(money(principal)) + '</strong></div>' +
        '<div class="lt-history-row"><span>Interest rate</span><strong>' + escapeHtml(annual + "% p.a.") + '</strong></div>' +
        '<div class="lt-history-row"><span>Tenure</span><strong>' + escapeHtml(months + " months") + '</strong></div>';
    });
  }

  /* ── Compound Interest ─────────────────────────────────────────────────── */

  function renderCompound() {
    var saved = ltFreshHistory(readJson(COMPOUND_KEY, []));
    var d = saved[0] || { principal: "", contribution: "", rate: "", years: "", frequency: "12" };
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Compound Interest", "See how consistent saving grows over time.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Savings plan</p>' +
          '<form data-lt-compound-form>' +
            '<div class="lt-calc-grid">' +
              field("Starting amount (" + getCurrency().symbol + ")", "principal", d.principal, "e.g. 10000", "number") +
              field("Monthly contribution (" + getCurrency().symbol + ")", "contribution", d.contribution, "e.g. 5000", "number") +
              field("Annual interest rate (%)", "rate", d.rate, "e.g. 12", "number") +
              field("Years", "years", d.years, "e.g. 10", "number") +
              '<div class="lt-field"><label>Compounds per year</label>' +
                '<select name="frequency">' +
                  '<option value="1"'  + (String(d.frequency) === "1"  ? " selected" : "") + '>Yearly</option>' +
                  '<option value="4"'  + (String(d.frequency) === "4"  ? " selected" : "") + '>Quarterly</option>' +
                  '<option value="12"' + (String(d.frequency) !== "1" && String(d.frequency) !== "4" ? " selected" : "") + '>Monthly</option>' +
                '</select></div>' +
            '</div>' +
            '<div class="lt-form-actions"><button class="lt-tool-primary" type="submit">Calculate</button></div>' +
          '</form>' +
        '</div>' +
        '<div data-lt-compound-result class="lt-tool-card lt-empty">Enter your savings plan above to calculate future value.</div>' +
      '</div>';
    var form = activeOverlay.querySelector("[data-lt-compound-form]");
    var result = activeOverlay.querySelector("[data-lt-compound-result]");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      function val(n) { return Number((form.querySelector('[name="' + n + '"]') || {}).value) || 0; }
      var principal = val("principal"), contribution = val("contribution"),
          annual = val("rate"), years = val("years"),
          frequency = Number((form.querySelector('[name="frequency"]') || {}).value) || 12;
      if (!years) { ltToolActionFail(); result.textContent = "Please enter the number of years."; return; }
      var periods = years * frequency, r = annual / 100 / frequency;
      var fp = principal * Math.pow(1 + r, periods);
      var fc = r ? (contribution * 12 / frequency) * ((Math.pow(1 + r, periods) - 1) / r) : contribution * 12 * years;
      var future = r ? fp + fc : principal + contribution * 12 * years;
      var invested = principal + contribution * 12 * years;
      var growth = future - invested;
      saved.unshift({ principal: principal, contribution: contribution, rate: annual, years: years, frequency: frequency, future: future, invested: invested, growth: growth, savedAt: new Date().toISOString() });
      writeJson(COMPOUND_KEY, ltFreshHistory(saved).slice(0, 10));
      result.className = "lt-tool-card";
      result.innerHTML =
        '<div class="lt-calc-result">' +
          '<small>Future value after ' + escapeHtml(String(years)) + ' years</small>' +
          '<strong>' + escapeHtml(money(future)) + '</strong>' +
          '<p>Invested: ' + escapeHtml(money(invested)) + ' \u00B7 Growth: ' + escapeHtml(money(growth)) + '</p>' +
        '</div>' +
        '<div class="lt-history-row"><span>Starting amount</span><strong>' + escapeHtml(money(principal)) + '</strong></div>' +
        '<div class="lt-history-row"><span>Monthly contribution</span><strong>' + escapeHtml(money(contribution)) + '</strong></div>' +
        '<div class="lt-history-row"><span>Rate \u00B7 Duration</span><strong>' + escapeHtml(annual + "% \u00B7 " + years + " years") + '</strong></div>';
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * LIFE VALUE
   * Puts a rupee value on the user's 24 hours (based on their own inputs),
   * shows today's categorized activity log, and can subtract the cost of
   * wasted time (Time Waste / Social Media / Entertainment) from that value.
   * Everything reads/writes only to localStorage on this device.
   * ══════════════════════════════════════════════════════════════════════════ */

  /* Life Value never has its own copy of the time-value form — the app
     already has a dedicated "Time Value Calculator" tool in Life Hub
     (native React screen) that writes {salary,hours,days,perMinute} to
     TIMEVALUE_KEY ("lt_time_value_v1"). Life Value only ever reads that
     same key and, if it isn't set yet, sends the user to that tool. */
  function getTimeValue() { return readJson(TIMEVALUE_KEY, null); }

  function goToTimeValueTool() {
    closeOverlay();

    function findLeaf(text) {
      return Array.prototype.slice.call(document.querySelectorAll("*")).find(function (el) {
        return el.children.length === 0 && el.textContent.trim() === text;
      });
    }
    function clickCalculator(attemptsLeft) {
      var calculator = findLeaf("Time Value Calculator");
      if (calculator) {
        var direct = calculator.closest("button,[role='button'],a");
        if (direct) {
          direct.click();
          setTimeout(function () { runEnhancementsImmediate(); }, 120);
          setTimeout(function () { runEnhancementsImmediate(); }, 280);
          return;
        }
      }
      var timeTile = findLeaf("Time Value");
      if (timeTile) {
        var tileButton = timeTile.closest("button,[role='button'],a") || timeTile.parentElement;
        if (tileButton) { tileButton.click(); }
      }
      if (attemptsLeft > 0) {
        setTimeout(function () { clickCalculator(attemptsLeft - 1); }, 120);
      }
    }

    var hubLink = document.querySelector('nav a[href="/timeline"]') ||
      Array.prototype.slice.call(document.querySelectorAll("nav a,nav button")).find(function (el) {
        return /^Life Hub$/i.test((el.textContent || "").trim());
      });
    if (location.pathname !== "/timeline" && hubLink) hubLink.click();
    setTimeout(function () { clickCalculator(20); }, 180);
  }

  function renderLifeValueGate() {
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Life Value", "Required: set up your time value first.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Time value not set up yet</p>' +
          '<p class="lt-card-subtitle">Life Value prices your day using the same numbers as the Time Value Calculator tool in Life Hub. Set it up there first, then reopen Life Value.</p>' +
          '<div class="lt-form-actions"><button class="lt-tool-primary" id="lt-lv-goto-tv">Go to Time Value Calculator</button></div>' +
        '</div>' +
      '</div>';
    var goBtn = document.getElementById("lt-lv-goto-tv");
    if (goBtn) goBtn.addEventListener("click", goToTimeValueTool);
  }

  function renderLifeValue() {
    var tv = getTimeValue();
    if (!tv || !Number(tv.perMinute)) { renderLifeValueGate(); return; }

    var perMinute = Number(tv.perMinute);
    var dailyHours = Number(tv.hours) || 8;
    var dayValue = perMinute * 60 * dailyHours; /* the same "/day" figure the Time Value Calculator shows */

    var runningStart = Number(readJson(RUNNING_TIMER_KEY, 0));
    var isRunning = runningStart > 0;
    var liveMinutes = isRunning ? Math.max(0, Math.round((Date.now() - runningStart) / 60000)) : 0;

    var entries = catLogEntries().filter(function (e) { return e.date === today(); });
    var byCat = {};
    entries.forEach(function (e) {
      var cat = e.category;
      if (!byCat[cat]) byCat[cat] = { minutes: 0, items: [] };
      byCat[cat].minutes += (Number(e.minutes) || 0);
      byCat[cat].items.push({ label: (e.label || "").trim(), minutes: Number(e.minutes) || 0 });
    });
    var catNames = Object.keys(byCat).sort(function (a, b) { return byCat[b].minutes - byCat[a].minutes; });

    var wasteMinutes = 0;
    catNames.forEach(function (c) {
      if (WASTE_CATEGORIES.indexOf(c) !== -1) wasteMinutes += byCat[c].minutes;
    });
    var wasteCost = wasteMinutes * perMinute;
    var adjusted = dayValue - wasteCost;

    /* Subtract today's budget spend from the main day value */
    var budgetData = readJson(BUDGET_KEY, []);
    var todayStr = today();
    var todaySpent = 0;
    if (Array.isArray(budgetData)) {
      for (var bi = 0; bi < budgetData.length; bi++) {
        var bitem = budgetData[bi];
        if (String(bitem.purchaseDate || "").slice(0, 10) === todayStr) {
          todaySpent += Number(bitem.amount) || 0;
        }
      }
    }
    var dayValueAdjusted = Math.max(0, dayValue - todaySpent);
    adjusted = Math.max(0, adjusted - todaySpent);

    var liveRow = isRunning
      ? '<div class="lt-lv-row"><span class="lt-lv-row-cat"><span class="lt-lv-dot" style="background:#ff9500"></span>Currently running \u2014 not yet categorized</span><span>' + liveMinutes + ' min so far</span></div>'
      : '';

    var rows = catNames.length
      ? catNames.map(function (c) {
          var mins = byCat[c].minutes;
          var isWaste = WASTE_CATEGORIES.indexOf(c) !== -1;
          var labeledItems = byCat[c].items.filter(function (it) { return it.label || it.reason; });
          var itemsHtml = labeledItems.length
            ? '<div class="lt-lv-items">' + labeledItems.map(function (it) {
                var itemText = it.label || "Activity";
                if (it.reason) itemText += " \u00B7 " + it.reason;
                return '<div class="lt-lv-item"><span>' + escapeHtml(itemText) + '</span><span>' + Math.round(it.minutes) + ' min</span></div>';
              }).join("") + '</div>'
            : "";
          return (
            '<div class="lt-lv-row-wrap">' +
              '<div class="lt-lv-row">' +
                '<span class="lt-lv-row-cat"><span class="lt-lv-dot" style="background:' + (isWaste ? "#ff3b30" : "#34c759") + '"></span>' + escapeHtml(c || "Uncategorized") + '</span>' +
                '<span>' + mins + ' min \u00b7 ' + escapeHtml(money(mins * perMinute)) + '</span>' +
              '</div>' +
              itemsHtml +
            '</div>'
          );
        }).join("")
      : "";

    var listBody = (liveRow + rows) || '<div class="lt-empty">No activity tagged yet today. Categorize a stopped timer or logged block to see it here.</div>';

    var heroExtra = "";
    if (lifeValueShowCalc === "blocked") {
      heroExtra = '<div class="lt-lv-adjusted"><small>Calculation paused</small><strong style="font-size:15px">Stop your activity to calculate</strong></div>';
    } else if (lifeValueShowCalc === true) {
      heroExtra = wasteMinutes > 0
        ? '<div class="lt-lv-adjusted"><small>After removing wasted time (' + wasteMinutes + ' min)</small><strong>' + escapeHtml(money(adjusted)) + '</strong></div>'
        : '<div class="lt-lv-adjusted"><strong>\uD83C\uDF89 No wasted time logged today</strong></div>';
    }

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Life Value", "The rupee value of your day, based on what you told Life Value.") +
        '<div class="lt-lv-hero">' +
          '<small>Value of your day</small>' +
          '<strong>' + escapeHtml(money(dayValueAdjusted)) + '</strong>' +
          '<p>Based on ' + escapeHtml(money(perMinute)) + '/min \u00b7 ' + dailyHours + ' working hrs/day' +
          (todaySpent > 0 ? ' \u00b7 \u2212' + escapeHtml(money(todaySpent)) + ' spent' : '') + '</p>' +
          heroExtra +
        '</div>' +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Today\u2019s activity</p>' +
          '<p class="lt-card-subtitle">Tagged automatically when you stop a timer or log a time block.</p>' +
          listBody +
        '</div>' +
        '<div class="lt-form-actions">' +
          '<button class="lt-tool-primary" id="lt-lv-calc">Calculate</button>' +
        '</div>' +
      '</div>';

    var calcBtn = document.getElementById("lt-lv-calc");
    if (calcBtn) calcBtn.addEventListener("click", function () {
      if (isRunning) ltToolActionFail(); /* blocked while a timer runs — nothing was calculated */
      lifeValueShowCalc = isRunning ? "blocked" : true;
      renderLifeValue();
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * KNOWLEDGE GRAM
   * Instagram Reels-style vertical scroll through infographics.
   * Likes are stored in our GitHub repo (see gramSyncRemote).
   * ══════════════════════════════════════════════════════════════════════════ */

  /* Likes are kept in BOTH the shared GitHub file and a local mirror. The
     mirror keeps the heart responsive even when the write endpoint or the
     network is unavailable (common on Indian mobile networks). */
  function gramLikesFor(id) {
    var arr = [];
    try {
      var m = readJson("lt_gram_likes_v1", {}) || {};
      arr = arr.concat(m[id] || []);
    } catch (e) {}
    arr = arr.concat((GRAM_LIKES_REMOTE && GRAM_LIKES_REMOTE[id]) || []);
    return Array.from(new Set(arr));
  }
  function gramIsLiked(id)   { return gramLikesFor(id).indexOf(gramDeviceId()) !== -1; }
  function gramLikeCount(id) { return gramLikesFor(id).length; }

  function gramToggleLike(id) {
    if (!GRAM_LIKES_REMOTE) GRAM_LIKES_REMOTE = {};
    var device = gramDeviceId();
    var wasLiked = gramIsLiked(id);
    var nowLiked = !wasLiked;
    /* Local mirror first — the UI must never wait on the network. */
    try {
      var m = readJson("lt_gram_likes_v1", {}) || {};
      var arr = (m[id] || []).slice();
      var i = arr.indexOf(device);
      if (nowLiked && i === -1) arr.push(device);
      if (!nowLiked && i !== -1) arr.splice(i, 1);
      m[id] = arr;
      writeJson("lt_gram_likes_v1", m);
    } catch (e) {}
    /* Shared copy too. */
    var shared = ((GRAM_LIKES_REMOTE[id] || []).slice());
    var j = shared.indexOf(device);
    if (nowLiked && j === -1) shared.push(device);
    if (!nowLiked && j !== -1) shared.splice(j, 1);
    GRAM_LIKES_REMOTE[id] = shared;
    ghPutFile("likes.json", GRAM_LIKES_REMOTE, GRAM_LIKES_SHA, "like " + id, function (ok, newSha) {
      if (ok && newSha) GRAM_LIKES_SHA = newSha;
    });
    return nowLiked;
  }
  /* ── Watermarking, Save, Share ────────────────────────────────────────
     Every exported copy of a gram image (saved to the device OR shared
     out to another app) goes through this canvas pipeline first, which
     draws the source image then burns a "minutics.com" watermark into
     the actual pixels at the bottom-left corner before ever producing a
     file. Because the watermark is baked into the pixel data itself
     (not an overlay in the DOM), it survives saving, sharing, or any
     further copying of that exported file — there's no version of the
     exported image that doesn't have it. The on-screen <img> itself
     stays completely unmodified (it's just for viewing); only the
     blob handed to Save/Share is watermarked. */
  /* Shared canvas pipeline: loads the gram image, draws the watermark,
     and calls back with a data URL (for bridge) and a blob (for web fallback).
     Using data URLs directly (like the Journal card does) avoids the
     FileReader blob→dataURL round-trip that was breaking on Android. */
  function gramWatermarkedImage(imgUrl, cb) {
    var img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      try {
        var canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        var text = "minutics.com";
        var fontSize = Math.max(16, Math.round(canvas.width * 0.028));
        ctx.font = "700 " + fontSize + "px Arial, Helvetica, sans-serif";
        var textW = ctx.measureText(text).width;
        var padX = fontSize * 0.55, padY = fontSize * 0.38;
        var pageMargin = Math.max(14, Math.round(canvas.width * 0.025));
        var boxW = textW + padX * 2;
        var boxH = fontSize + padY * 2;
        var boxX = pageMargin;
        var boxY = canvas.height - pageMargin - boxH;
        var r = boxH / 2;

        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.beginPath();
        ctx.moveTo(boxX + r, boxY);
        ctx.arcTo(boxX + boxW, boxY, boxX + boxW, boxY + boxH, r);
        ctx.arcTo(boxX + boxW, boxY + boxH, boxX, boxY + boxH, r);
        ctx.arcTo(boxX, boxY + boxH, boxX, boxY, r);
        ctx.arcTo(boxX, boxY, boxX + boxW, boxY, r);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.fillText(text, boxX + padX, boxY + boxH / 2 + fontSize * 0.04);

        var dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        cb(dataUrl);
      } catch (e) {
        cb(null);
      }
    };
    img.onerror = function () { cb(null); };
    img.src = imgUrl;
  }

  /* Legacy blob version for web fallback */
  function gramWatermarkedBlob(imgUrl, callback) {
    gramWatermarkedImage(imgUrl, function (dataUrl) {
      if (!dataUrl) { callback(null); return; }
      var parts = dataUrl.split(",");
      var bin = atob(parts[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      callback(new Blob([arr], { type: "image/jpeg" }));
    });
  }

  function gramImageUrl(id) {
    return gramProxyBase() + id + "&v=" + Math.floor(Date.now() / GRAM_CACHE_TTL);
  }

  var GRAM_SHARE_CAPTION = "Check this out on Minutics \u2014 make every minute count! \uD83D\uDCD6\u2728\nhttps://minutics.com";

  /* ── Custom share sheet ─────────────────────────────────────────────────
     Shows WhatsApp, Telegram, Instagram, X, Facebook, Copy, and More.
     On Android uses the native bridge for direct-to-app sharing.
     On web uses navigator.share or clipboard fallback. */
  function openShareSheet(dataUrl, caption) {
    /* Remove any existing share sheet */
    var old = document.getElementById("lt-share-sheet-overlay");
    if (old) old.remove();

    /* Detection must cover BOTH bridge names: the legacy AndroidShareBridge
       (never actually injected by current builds) and the REAL injected
       AndroidBridge — whose native shareImage() opens the system share
       sheet. Checking only the legacy name made Share a silent no-op in the
       Android app (no navigator.share in a WebView either). */
    var legacyBridge = window.AndroidShareBridge;
    var nativeBridge = window.AndroidBridge;
    var hasShareImageTo = !!(legacyBridge && typeof legacyBridge.shareImageTo === "function");
    var hasSharePng = !!(legacyBridge && typeof legacyBridge.shareImagePng === "function");
    var hasNativeShare = !!(nativeBridge && typeof nativeBridge.shareImage === "function");
    var isAndroid = hasShareImageTo || hasSharePng || hasNativeShare;

    /* One native entry point: legacy bridge first, then AndroidBridge. */
    function nativeShareImage(pkg) {
      try {
        if (hasShareImageTo) { legacyBridge.shareImageTo(dataUrl, pkg || ""); return true; }
        if (hasSharePng) { legacyBridge.shareImagePng(dataUrl); return true; }
        if (hasNativeShare) { nativeBridge.shareImage(dataUrl, "minutics-share.png", pkg || ""); return true; }
      } catch (e) {}
      return false;
    }

    var apps = [
      { id: "whatsapp",  name: "WhatsApp",  pkg: "com.whatsapp",            color: "#25D366", icon: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.625.846 5.059 2.284 7.034L.789 23.492a.5.5 0 00.627.616l4.584-1.202A11.95 11.95 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-2.086 0-4.033-.625-5.655-1.694l-.405-.268-2.694.707.718-2.627-.293-.467A9.965 9.965 0 012 12C2 6.486 6.486 2 12 2s10 4.486 10 10-4.486 10-10 10z"/></svg>' },
      { id: "telegram",  name: "Telegram",  pkg: "org.telegram.messenger",  color: "#0088CC", icon: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M11.944 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0h-.056zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 01.171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>' },
      { id: "instagram", name: "Instagram", pkg: "com.instagram.android",  color: "#E4405F", icon: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>' },
      { id: "x",         name: "X",         pkg: "com.twitter.android",     color: "#000",    icon: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>' },
      { id: "facebook",  name: "Facebook",  pkg: "com.facebook.katana",     color: "#1877F2", icon: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>' },
      { id: "copy",      name: "Copy",      pkg: "",                       color: "#6B7280", icon: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>' },
      { id: "more",      name: "More",      pkg: "",                       color: "#374151", icon: '<svg viewBox="0 0 24 24" fill="#fff"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>' }
    ];

    var appsHtml = apps.map(function (a) {
      return '<button class="lt-share-app" data-share-app="' + a.id + '" data-share-pkg="' + a.pkg + '" style="display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:none;cursor:pointer;-webkit-tap-highlight-color:transparent">' +
        '<div style="width:52px;height:52px;border-radius:50%;background:' + a.color + ';display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.15)">' +
          '<div style="width:24px;height:24px">' + a.icon + '</div>' +
        '</div>' +
        '<span style="font-size:11px;color:hsl(var(--foreground));font-weight:500">' + a.name + '</span>' +
      '</button>';
    }).join("");

    var overlay = document.createElement("div");
    overlay.id = "lt-share-sheet-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center;animation:lt-share-fade-in .2s ease";
    overlay.innerHTML =
      '<style>@keyframes lt-share-fade-in{from{opacity:0}to{opacity:1}}@keyframes lt-share-slide-up{from{transform:translateY(100%)}to{transform:translateY(0)}}</style>' +
      '<div class="lt-share-sheet" style="background:hsl(var(--card));border-radius:20px 20px 0 0;padding:20px 16px 28px;width:100%;max-width:400px;animation:lt-share-slide-up .25s ease;box-shadow:0 -4px 20px rgba(0,0,0,.2)">' +
        '<div class="lt-share-grip" style="width:36px;height:4px;border-radius:2px;background:hsl(var(--muted));margin:0 auto 14px;touch-action:none;cursor:grab"></div>' +
        '<p style="font-size:15px;font-weight:700;color:hsl(var(--foreground));margin:0 0 14px;text-align:center">Share to</p>' +
        '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:16px">' + appsHtml + '</div>' +
          '<button id="lt-share-sheet-cancel" class="lt-cancel-btn" style="width:100%;margin-top:16px;padding:12px;border:1px solid hsl(var(--border));border-radius:12px;background:transparent;color:hsl(var(--foreground));font-size:14px;font-weight:600;cursor:pointer;font-family:inherit">Cancel</button>' +
      '</div>';
    /* When a Life Hub overlay is open (e.g. Knowledge Gram), append the
       share sheet inside it so it paints above the overlay content — both
       are position:fixed with the same z-index, but DOM order inside the
       same stacking context determines which paints on top. */
    document.documentElement.appendChild(overlay);

    /* Close on backdrop tap */
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) overlay.remove();
    });
    document.getElementById("lt-share-sheet-cancel").addEventListener("click", function () {
      overlay.remove();
    });

    /* App button handlers */
    overlay.querySelectorAll("[data-share-app]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var appId = btn.getAttribute("data-share-app");
        var pkg = btn.getAttribute("data-share-pkg");
        overlay.remove();

        if (appId === "copy") {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(caption || GRAM_SHARE_CAPTION).then(function () {
              showSimpleToast("Copied to clipboard", "");
            }).catch(function () {});
          }
          return;
        }

        if (appId === "more") {
          /* System share sheet */
          if (nativeShareImage("")) {
            /* Native system chooser is open — nothing else to do. */
          } else if (navigator.share) {
            blobToFile(dataUrl, "minutics-share.png", function (file) {
              if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
                navigator.share({ files: [file], title: "Minutics", text: caption || GRAM_SHARE_CAPTION }).catch(function () {});
              } else {
                navigator.share({ title: "Minutics", text: caption || GRAM_SHARE_CAPTION, url: "https://minutics.com" }).catch(function () {});
              }
            });
          }
          return;
        }

        /* Specific app */
        if (nativeShareImage(pkg)) {
          /* Native direct-to-app share (AndroidBridge.shareImage routes to
             the package when given one, else opens the chooser). */
        } else {
          /* Web fallback — try system share */
          if (navigator.share) {
            blobToFile(dataUrl, "minutics-share.png", function (file) {
              if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
                navigator.share({ files: [file], title: "Minutics", text: caption || GRAM_SHARE_CAPTION }).catch(function () {});
              } else {
                navigator.share({ title: "Minutics", text: caption || GRAM_SHARE_CAPTION, url: "https://minutics.com" }).catch(function () {});
              }
            });
          } else if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(caption || GRAM_SHARE_CAPTION).then(function () {
              showSimpleToast("Copied to clipboard", "");
            }).catch(function () {});
          }
        }
      });
    });
  }

  /* Helper: convert data URL or blob URL to a File object */
  function blobToFile(url, filename, cb) {
    /* If it's already a data URL */
    if (url.indexOf("data:") === 0) {
      var parts = url.split(",");
      var mime = (parts[0].match(/:(.*?);/) || [,"image/png"])[1];
      var bin = atob(parts[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      cb(new File([arr], filename, { type: mime }));
      return;
    }
    /* Fetch blob URL */
    fetch(url).then(function (r) { return r.blob(); }).then(function (blob) {
      cb(new File([blob], filename, { type: blob.type || "image/png" }));
    }).catch(function () { cb(null); });
  }

  function gramSetBtnSaving(btn, saving) {
    if (!btn) return;
    if (saving) btn.classList.add("lt-gram-saving");
    else btn.classList.remove("lt-gram-saving");
  }

  function gramSaveImage(id, btn) {
    /* Native URL-based save: downloads the image natively, no WebView canvas
       or CORS — reliable on all devices. */
    var b = window.AndroidBridge;
    if (b && typeof b.saveImageUrl === "function") {
      try { b.saveImageUrl(gramImageUrl(id), "minutics-" + id + ".jpg"); return; }
      catch (e) {}
    }
    gramSetBtnSaving(btn, true);
    gramWatermarkedImage(gramImageUrl(id), function (dataUrl) {
      gramSetBtnSaving(btn, false);
      if (!dataUrl) { ltAlert("Couldn't save this image. Please try again."); return; }
      ltSaveImage(dataUrl, "minutics-" + id + ".jpg");
    });
  }

  function gramShareImage(id, btn) {
    var b = window.AndroidBridge;
    if (b && typeof b.shareImageUrl === "function") {
      try { b.shareImageUrl(gramImageUrl(id), "minutics-" + id + ".jpg", ""); return; }
      catch (e) {}
    }
    gramSetBtnSaving(btn, true);
    gramWatermarkedImage(gramImageUrl(id), function (dataUrl) {
      gramSetBtnSaving(btn, false);
      if (!dataUrl) { ltAlert("Couldn't load this image. Please try again."); return; }
      if (nativeShareImage("")) return;          /* Android: real chooser */
      if (navigator.share) {
        blobToFile(dataUrl, "minutics-share.png", function (file) {
          if (file && navigator.canShare && navigator.canShare({ files: [file] }))
            navigator.share({ files: [file], title: "Minutics", text: GRAM_SHARE_CAPTION }).catch(function () {});
          else navigator.share({ title: "Minutics", text: GRAM_SHARE_CAPTION }).catch(function () {});
        });
        return;
      }
      openShareSheet(dataUrl, GRAM_SHARE_CAPTION);
    });
  }

  function renderKnowledgeGram() {
    /* Switch overlay to full-screen black mode */
    activeOverlay.classList.add("lt-gram-mode");
    activeOverlay.style.cssText += ";overflow:hidden!important;background:#000!important;";

    var slides = GRAM_IDS.map(function (id) {
      var isLiked      = gramIsLiked(id);
      var likeCount     = gramLikeCount(id);
      var heartFill    = isLiked ? "#ff3b5c" : "none";
      var heartStroke  = isLiked ? "#ff3b5c" : "#fff";

      return (
        '<div class="lt-gram-slide">' +
          '<img class="lt-gram-img" src="' + gramImageUrl(id) + '" decoding="async" alt="Infographic ' + id + '">' +
          '<div class="lt-gram-actions">' +
            /* Like button */
            '<div class="lt-gram-action">' +
              '<button class="lt-gram-action-btn" data-gram-like="' + id + '">' +
                '<svg width="32" height="32" viewBox="0 0 24 24" fill="' + heartFill + '" stroke="' + heartStroke + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                  '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>' +
                '</svg>' +
                (likeCount > 0 ? '<span class="lt-gram-action-count">' + likeCount + '</span>' : '') +
              '</button>' +
            '</div>' +
            /* Share button */
            '<div class="lt-gram-action">' +
              '<button class="lt-gram-action-btn" data-gram-share="' + id + '">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                  '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>' +
                '</svg>' +
              '</button>' +
            '</div>' +
            /* Save button */
            '<div class="lt-gram-action">' +
              '<button class="lt-gram-action-btn" data-gram-save="' + id + '">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                  '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>' +
                '</svg>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    activeOverlay.innerHTML = (
      /* Top bar — back + title */
      '<div class="lt-gram-topbar">' +
        '<button class="lt-gram-back-btn" data-lt-action="close">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><polyline points="12 19 5 12 12 5"/></svg>' +
        '</button>' +
        '<span class="lt-gram-topbar-title">Knowledge Gram</span>' +
        '<div style="width:40px"></div>' +
      '</div>' +
      /* Feed */
      '<div class="lt-gram-feed" id="lt-gram-feed" style="height:100%;position:absolute;inset:0;">' +
        slides +
      '</div>'
    );

    /* Wire events: likes, share, save */
    var overlay = activeOverlay;
    overlay.addEventListener("click", function (e) {
      /* Like */
      var likeBtn = e.target.closest("[data-gram-like]");
      if (likeBtn) {
        var id = likeBtn.getAttribute("data-gram-like");
        var nowLiked = gramToggleLike(id);
        var svg = likeBtn.querySelector("svg");
        if (svg) {
          svg.setAttribute("fill",   nowLiked ? "#ff3b5c" : "none");
          svg.setAttribute("stroke", nowLiked ? "#ff3b5c" : "#fff");
        }
        var existingBadge = likeBtn.querySelector(".lt-gram-action-count");
        var count = gramLikeCount(id);
        if (count > 0) {
          if (!existingBadge) {
            existingBadge = document.createElement("span");
            existingBadge.className = "lt-gram-action-count";
            likeBtn.appendChild(existingBadge);
          }
          existingBadge.textContent = String(count);
        } else if (existingBadge) {
          existingBadge.remove();
        }
        return;
      }
      /* Share (watermarked) */
      var shareBtn = e.target.closest("[data-gram-share]");
      if (shareBtn) { gramShareImage(shareBtn.getAttribute("data-gram-share"), shareBtn); return; }
      /* Save to device (watermarked) */
      var saveBtn = e.target.closest("[data-gram-save]");
      if (saveBtn) { gramSaveImage(saveBtn.getAttribute("data-gram-save"), saveBtn); return; }
    });

    /* Block desktop right-click "Save image as\u2026" on the raw <img> —
       that image has no watermark; Save/Share above are the only paths
       that should ever export a copy, and both always watermark first. */
    overlay.addEventListener("contextmenu", function (e) {
      if (e.target.closest(".lt-gram-img")) e.preventDefault();
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * MY TASKS — Google Tasks-style
   * All data stored in localStorage. Organized by date sections.
   * ══════════════════════════════════════════════════════════════════════════ */

  function getAllTasks()   { var t = readJson(TASKS_KEY, []); return Array.isArray(t) ? t : []; }

  function upsertTask(task) {
    var tasks = getAllTasks();
    var idx = tasks.findIndex(function (t) { return t.id === task.id; });
    if (idx === -1) tasks.unshift(task); else tasks[idx] = task;
    writeJson(TASKS_KEY, tasks);
  }

  function removeTask(id) {
    writeJson(TASKS_KEY, getAllTasks().filter(function (t) { return t.id !== id; }));
  }

  var MAX_STARRED_TASKS = 3;
  var taskEditingId = null;   /* set when the Add Task sheet edits an existing task */

  function getStarredTasks() {
    return getAllTasks().filter(function (t) { return !!t.starred; });
  }

  /* Toggling a star is the one place the 3-task cap is enforced for free
     users — both the Tasks app star button and (indirectly, via the same
     function) anything else that stars a task go through here, so the cap
     can never be bypassed.
     PRO users: no cap — they can star unlimited tasks. Extra starred tasks
     beyond the first 3 are "queued" and will auto-promote into the frog
     card when a slot opens (see autoPromoteQueuedFrog below).
     Free users: hard cap at 3. Show upgrade prompt if they try to exceed. */
  function toggleTaskStar(id) {
    var task = getAllTasks().find(function (t) { return t.id === id; });
    if (!task) return true;
    if (!task.starred && !isPro() && getStarredTasks().length >= MAX_STARRED_TASKS) {
      return false;
    }
    task.starred = !task.starred;
    if (task.starred) {
      /* Star ORDER is the queue order. The most recently starred task must
         be the one WAITING when the frog card is full (PRO), and the card
         must list in the order the stars were given. Previously nothing
         recorded star order here, so the tasks array's creation order
         decided everything — you'd star a task LAST and some OLDER starred
         task ended up queued instead ("instead of the last one i am
         selecting being in the queue something else is being queue").
         _frogOrder = max+1 across current starred (missing = 999, matching
         _reorderTasksByFrogOrder) → the new star always lands at the end. */
      var _ord = 0;
      getAllTasks().forEach(function (x) {
        if (!x.starred || x.id === task.id) return;
        var v = typeof x._frogOrder === "number" ? x._frogOrder : 999;
        if (v + 1 > _ord) _ord = v + 1;
      });
      task._frogOrder = _ord;
    }
    upsertTask(task);
    /* After starring/unstarring, auto-promote the next queued task if a slot opened. */
    autoPromoteQueuedFrog();
    /* Persist the star order into the array itself — the frog card and the
       "Queued" badge both read raw array order, so without this the card
       could show a different queued task than the badge. */
    _reorderTasksByFrogOrder();
    return true;
  }

  /* The frog card shows the first 3 incomplete starred tasks.
     Completed starred tasks drop out and the next queued one fills in.
     Works for both free (max 3 starred) and pro (unlimited starred). */
  function getActiveFrogTasks() {
    var all = getStarredTasks();
    var incomplete = all.filter(function (t) { return !t.completed; });
    return incomplete.slice(0, MAX_STARRED_TASKS);
  }

  /* After any star change or task completion, if fewer than 3 incomplete
     starred tasks are in the "active" frog slots, promote the next queued
     (starred but not in top-3-incomplete) task. Works for both free and pro. */
  function autoPromoteQueuedFrog() {
    var all = getStarredTasks();
    if (all.length <= MAX_STARRED_TASKS) return; /* nothing to reorder */
    /* Stable-sort: incomplete first, then completed. This moves the next
       queued incomplete task into the top-3 window when a slot opens. */
    var reordered = all.slice().sort(function (a, b) {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return 0; /* preserve original order within each group */
    });
    /* Only rewrite if the order actually changed */
    var changed = false;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id !== reordered[i].id) { changed = true; break; }
    }
    if (!changed) return;
    /* Persist the new order by updating each task's starred timestamp
       (createdAt) so the sort order sticks. We use a synthetic sort key
       stored in a hidden field to avoid touching visible createdAt. */
    var tasks = getAllTasks();
    reordered.forEach(function (t, idx) {
      var full = tasks.find(function (x) { return x.id === t.id; });
      if (full) {
        full._frogOrder = idx;
        upsertTask(full);
      }
    });
    /* Also reorder the underlying task list so subsequent getStarredTasks()
       calls return the new order without needing another sort. */
    _reorderTasksByFrogOrder();
  }

  function _reorderTasksByFrogOrder() {
    var tasks = getAllTasks();
    var starred = tasks.filter(function (t) { return !!t.starred; });
    var rest = tasks.filter(function (t) { return !t.starred; });
    starred.sort(function (a, b) {
      var oa = typeof a._frogOrder === "number" ? a._frogOrder : 999;
      var ob = typeof b._frogOrder === "number" ? b._frogOrder : 999;
      return oa - ob;
    });
    writeJson(TASKS_KEY, starred.concat(rest));
  }

  function sectionFor(task) {
    if (task.completed) return "done";
    if (!task.date && !task.time) return "nodate";
    if (isTaskOverdue(task.date, task.time)) return "overdue";
    var now = new Date(); now.setHours(0,0,0,0);
    var tom = new Date(now); tom.setDate(tom.getDate() + 1);
    var basis = task.date || today();
    var d   = new Date(basis + "T00:00:00");
    if (d.getTime() === now.getTime()) return "today";
    if (d.getTime() === tom.getTime()) return "tomorrow";
    return "upcoming";
  }

  function makeTaskHTML(t) {
    var dl = taskDateLabel(t.date, t.completed, t.time);
    var overdue = !t.completed && isTaskOverdue(t.date, t.time);
    var checkIcon = t.completed
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
      : '';
    var starFill = t.starred ? "#f5a623" : "none";
    var starStroke = t.starred ? "#f5a623" : "currentColor";
    var hasLongText = (t.title && t.title.length > 40) || (t.notes && t.notes.length > 60);
    /* Pro queued badge: if this task is starred but not in the top-3 active
       frog slots, show a small warning so the user knows it's queued. */
    var queuedBadge = "";
    if (t.starred && isPro() && !t.completed) {
      var allStarred = getStarredTasks();
      /* Same pool order the frog card uses (incomplete first, completed
         starred sunk to the end — identical to incompleteStarred.concat
         (doneStarred) in React). Indexing the raw array made the badge
         mark a task "Queued" while the card was already SHOWING it in a
         slot whenever a completed starred task was around — two different
         answers to "what's queued". */
      var ordered = allStarred.slice().sort(function (a, b) {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return 0;
      });
      var idx = ordered.findIndex(function (s) { return s.id === t.id; });
      if (idx >= MAX_STARRED_TASKS) {
        queuedBadge = '<span class="lt-task-queued-badge" title="Queued for Eat the Frog — will appear when a slot opens">\u2b50 Queued</span>';
      }
    }
    return (
      '<div class="lt-task-item' + (overdue ? ' lt-task-overdue' : '') + '">' +
        '<button class="lt-task-check' + (t.completed ? ' lt-task-checked' : '') + (overdue ? ' lt-task-check-overdue' : '') + '" data-task-toggle="' + t.id + '">' + checkIcon + '</button>' +
        '<div class="lt-task-body" data-task-expand="' + t.id + '">' +
          '<span class="lt-task-title' + (t.completed ? ' lt-task-done' : '') + '">' + escapeHtml(t.title) + '</span>' +
          (dl ? '<span class="lt-task-date' + (overdue ? ' lt-overdue' : '') + '">' + dl + '</span>' : '') +
          queuedBadge +
          (t.notes ? '<span class="lt-task-notes">' + escapeHtml(t.notes) + '</span>' : '') +
        '</div>' +
        (hasLongText ? '<button class="lt-task-expand" data-task-expand="' + t.id + '" title="View full details"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></button>' : '') +
        '<button class="lt-task-star' + (t.starred ? ' lt-task-starred' : '') + '" data-task-star="' + t.id + '" title="' + (t.starred ? "Remove from Eat the Frog" : "Add to Eat the Frog") + '">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="' + starFill + '" stroke="' + starStroke + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' +
        '</button>' +
        '<button class="lt-task-del" data-task-edit="' + t.id + '" aria-label="Edit task" title="Edit task">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
        '</button>' +
        '<button class="lt-task-del" data-task-del="' + t.id + '" aria-label="Delete task" title="Delete task">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6M19 6l-1 13.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5L5 6M10 11v5.5M14 11v5.5"/></svg>' +
        '</button>' +
      '</div>'
    );
  }

  function makeSection(label, colorHex, tasks) {
    if (!tasks.length) return "";
    return (
      '<div class="lt-tasks-section">' +
        '<div class="lt-tasks-section-label" style="color:' + colorHex + '">' + label + '</div>' +
        '<div class="lt-tasks-section-card">' + tasks.map(makeTaskHTML).join("") + '</div>' +
      '</div>'
    );
  }

  /* ── Dropdown time picker (replaces native <input type="time">) ─────────
     Renders a tappable "field" (button) showing the chosen time; tapping
     it opens a small dialog with Hour / Minute / AM-PM dropdowns — pick
     each, then confirm. Value is stored/returned as "HH:MM" 24-hour
     string, same format the rest of the app already expects. */

  function clockFieldHtml(id, value, placeholder) {
    var label = value ? formatRoutineTime(value) : (placeholder || "Select time");
    var dv = value || "";
    return (
      '<button type="button" id="' + id + '" class="lt-clock-field' + (value ? '' : ' lt-clock-empty') + '" data-value="' + escapeHtml(dv) + '">' +
        '<span class="lt-clock-label">' + escapeHtml(label) + '</span><span class="lt-clock-caret">\u25BC</span>' +
      '</button>'
    );
  }

  function clockFieldSetValue(id, value) {
    var el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("data-value", value || "");
    el.classList.toggle("lt-clock-empty", !value);
    /* Target the LABEL span specifically. clockButtonHtml's first span is the
       clock-icon SVG — writing into it (the old `querySelector("span")`)
       destroyed the icon and left the real label untouched, which is why
       tapping Clear in the Tasks deadline showed "Select time Select time". */
    var span = el.querySelector(".lt-clock-label") || el.querySelector("span");
    if (span) span.textContent = value ? formatRoutineTime(value) : "Select time";
  }

  /* ▲/▼ steppers on a clock field: nudge the value by 15 minutes without
     opening the picker, so Start/End can be corrected quickly and the field
     stays a single compact line. Empty field starts from the current time. */
  function clockFieldStep(el, dir) {
    if (!el) return;
    var cur = el.getAttribute("data-value") || "";
    var h, m;
    if (cur && cur.indexOf(":") !== -1) {
      var p = cur.split(":");
      h = parseInt(p[0], 10) || 0;
      m = parseInt(p[1], 10) || 0;
    } else {
      var now = new Date();
      h = now.getHours();
      m = Math.round(now.getMinutes() / 15) * 15;
      if (m === 60) { m = 0; h = (h + 1) % 24; }
    }
    m += dir * 15;
    while (m >= 60) { m -= 60; h = (h + 1) % 24; }
    while (m < 0) { m += 60; h = (h + 23) % 24; }
    clockFieldSetValue(el.id, pad2(h) + ":" + pad2(m));
  }

  function clockFieldValue(id) {
    var el = document.getElementById(id);
    return el ? (el.getAttribute("data-value") || "") : "";
  }

  var _clockPickerState = null;

  /* Hold-and-drag dial tracking. The picker re-renders (and replaces its
     overlay element) whenever it renders, so during an active gesture we
     mutate the existing hand/number/readout nodes in place instead — that
     keeps touch pointer capture intact while the finger is down. The
     document-level listeners live here once, outside renderClockPicker(). */
  var clkDrag = null;
  function clkFacePick(ev) {
    var s = _clockPickerState;
    if (!s) return false;
    var overlay = document.getElementById("lt-clockpicker-overlay");
    if (!overlay) return false;
    var face = overlay.querySelector("[data-clockface]");
    if (!face) return false;
    var r = face.getBoundingClientRect();
    var x = ev.clientX - r.left - r.width / 2;
    var y = ev.clientY - r.top - r.height / 2;
    if (Math.sqrt(x * x + y * y) < 24) return false; /* ignore dead center */
    var ang = Math.atan2(x, -y) * 180 / Math.PI;
    if (ang < 0) ang += 360;
    if (s.mode === "h") {
      var hh = Math.round(ang / 30) % 12;
      s.hour12 = hh === 0 ? 12 : hh;
    } else {
      s.minute = Math.round(ang / 6) % 60;
    }
    /* In-place update: hand angle + selected number + digital readout. */
    var hand = face.querySelector(".lt-clockpicker-hand");
    if (hand) {
      var handAng = s.mode === "h" ? ((s.hour12 % 12) * 30) : (s.minute * 6);
      hand.style.transform = "rotate(" + (handAng + 180) + "deg)";
    }
    var nums = face.querySelectorAll(".lt-clockpicker-num");
    for (var i = 0; i < nums.length; i++) {
      var v = parseInt(nums[i].textContent, 10);
      var on = s.mode === "h" ? (v === s.hour12) : (v === s.minute);
      nums[i].classList.toggle("on", on);
    }
    var hbtn = overlay.querySelector('[data-clockmode="h"]');
    var mbtn = overlay.querySelector('[data-clockmode="m"]');
    if (hbtn) hbtn.textContent = pad2(s.hour12);
    if (mbtn) mbtn.textContent = pad2(s.minute);
    return true;
  }
  document.addEventListener("pointermove", function (e) {
    if (!clkDrag) return;
    if (clkFacePick(e)) clkDrag.picked = true;
  });
  function endClockDrag() {
    if (!clkDrag) return;
    var picked = clkDrag.picked;
    clkDrag = null;
    var s = _clockPickerState;
    /* Hand off from hour to minute once the gesture ends — matching the
       tap behaviour without interrupting a drag mid-gesture. */
    if (picked && s && s.mode === "h") { s.mode = "m"; renderClockPicker(); }
  }
  document.addEventListener("pointerup", endClockDrag);
  document.addEventListener("pointercancel", endClockDrag);

  function pad2(n) { n = String(n); return n.length < 2 ? "0" + n : n; }

  function openClockPicker(initialHHMM, onDone) {
    addStyle2 && addStyle2();
    var now = new Date();
    var h24 = 9, mn = 0;
    if (initialHHMM && initialHHMM.indexOf(":") !== -1) {
      var p = initialHHMM.split(":");
      h24 = parseInt(p[0], 10) || 0;
      mn = parseInt(p[1], 10) || 0;
    } else {
      h24 = now.getHours(); mn = now.getMinutes();
    }
    _clockPickerState = {
      pm: h24 >= 12,
      hour12: (h24 % 12) === 0 ? 12 : (h24 % 12),
      minute: mn,
      mode: "h",
      onDone: onDone
    };
    renderClockPicker();
  }

  function closeClockPicker() {
    var ov = document.getElementById("lt-clockpicker-overlay");
    if (ov) ov.remove();
    _clockPickerState = null;
  }

  function clockPickerTo24() {
    var s = _clockPickerState;
    var h = s.hour12 % 12;
    if (s.pm) h += 12;
    return h;
  }

  function renderClockPicker() {
    var s = _clockPickerState;
    if (!s) return;
    var old = document.getElementById("lt-clockpicker-overlay");
    if (old) old.remove();

    /* Analog face: 12 positions around the dial. Hour mode picks 1-12,
       minute mode picks the exact minute from the tapped angle. */
    var i, nums = "";
    for (i = 0; i < 12; i++) {
      var val = s.mode === "h" ? (i === 0 ? 12 : i) : (i * 5);
      var angDeg = s.mode === "h" ? (val * 30) : (val * 6);
      var a = angDeg * Math.PI / 180;
      var rx = 50 + 38.5 * Math.sin(a);
      var ry = 50 - 38.5 * Math.cos(a);
      var sel = s.mode === "h" ? (val === s.hour12) : (val === s.minute);
      nums += '<span class="lt-clockpicker-num' + (sel ? ' on' : '') + '" style="left:' + rx.toFixed(2) + '%;top:' + ry.toFixed(2) + '%">' + pad2(val) + '</span>';
    }
    var handAng = s.mode === "h" ? ((s.hour12 % 12) * 30) : (s.minute * 6);

    var html = (
      '<div id="lt-clockpicker-overlay">' +
        '<div class="lt-clockpicker" role="dialog" aria-label="Select time">' +
          '<div class="lt-clockpicker-title">Select time</div>' +
          '<div class="lt-clockpicker-digital">' +
            '<button type="button" data-clockmode="h" class="' + (s.mode === "h" ? "on" : "") + '">' + pad2(s.hour12) + '</button>' +
            '<span class="lt-clockpicker-sep">:</span>' +
            '<button type="button" data-clockmode="m" class="' + (s.mode === "m" ? "on" : "") + '">' + pad2(s.minute) + '</button>' +
            '<span class="lt-clockpicker-amp">' + (s.pm ? "PM" : "AM") + '</span>' +
          '</div>' +
          '<div class="lt-clockpicker-face" data-clockface="1">' +
            '<div class="lt-clockpicker-hand" style="height:37%;transform:rotate(' + (handAng + 180) + 'deg)"></div>' +
            '<div class="lt-clockpicker-center"></div>' +
            nums +
          '</div>' +
          '<div class="lt-clockpicker-ampm">' +
            '<button type="button" data-clockampm="am" class="' + (!s.pm ? "on" : "") + '">AM</button>' +
            '<button type="button" data-clockampm="pm" class="' + (s.pm ? "on" : "") + '">PM</button>' +
          '</div>' +
          '<div class="lt-clockpicker-actions">' +
            '<button type="button" class="lt-cancel lt-cancel-btn" data-clockaction="cancel">Cancel</button>' +
            '<button type="button" data-clockaction="ok">OK</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
    var wrap = document.createElement("div");
    wrap.innerHTML = html;
    document.documentElement.appendChild(wrap.firstChild);

    var overlay = document.getElementById("lt-clockpicker-overlay");
    /* Press-and-drag dial: picking starts on pointerdown and keeps
       tracking the finger while held (document-level move/up listeners
       above survive the re-render that each pick triggers). */
    overlay.addEventListener("pointerdown", function (e) {
      if (e.target === overlay) return;
      var face = e.target.closest("[data-clockface]");
      if (!face) return;
      e.preventDefault();
      clkDrag = { picked: clkFacePick(e) };
    });
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) { closeClockPicker(); return; }
      var actionEl = e.target.closest("[data-clockaction]");
      if (actionEl) {
        var action = actionEl.getAttribute("data-clockaction");
        if (action === "ok") {
          var h24 = clockPickerTo24();
          var result = pad2(h24) + ":" + pad2(_clockPickerState.minute);
          var cb = _clockPickerState.onDone;
          closeClockPicker();
          if (cb) cb(result);
        } else {
          closeClockPicker();
        }
        return;
      }
      var modeEl = e.target.closest("[data-clockmode]");
      if (modeEl) { s.mode = modeEl.getAttribute("data-clockmode"); renderClockPicker(); return; }
      var ampmEl = e.target.closest("[data-clockampm]");
      if (ampmEl) { s.pm = ampmEl.getAttribute("data-clockampm") === "pm"; renderClockPicker(); return; }
    });
  }

  /* ── Routine Trackers — data helpers ───────────────────────────────────── */

  function routineItems() {
    var items = readJson(ROUTINE_KEY, []);
    if (!Array.isArray(items)) items = [];
    items.sort(function (a, b) {
      var ta = a.time || "", tb = b.time || "";
      return ta < tb ? -1 : (ta > tb ? 1 : 0);
    });
    return items;
  }

  function upsertRoutine(item) {
    var items = readJson(ROUTINE_KEY, []);
    if (!Array.isArray(items)) items = [];
    var idx = items.findIndex(function (i) { return i.id === item.id; });
    if (idx >= 0) items[idx] = item; else items.push(item);
    writeJson(ROUTINE_KEY, items);
  }

  function removeRoutine(id) {
    var items = readJson(ROUTINE_KEY, []);
    writeJson(ROUTINE_KEY, (items || []).filter(function (i) { return i.id !== id; }));
    /* also drop any stored completion for it so it doesn't linger */
    var state = routineDoneMap();
    if (state.ids[id]) { delete state.ids[id]; writeJson(ROUTINE_DONE_KEY, state); }
  }

  /* Reads today's completion set, auto-resetting it the moment the stored
     date no longer matches the real device date — this is what makes the
     time table "reset every 24 hours at 12:00 AM" without needing a
     separate cron/alarm: any read/write after midnight just starts fresh. */
  function routineDoneMap() {
    var state = readJson(ROUTINE_DONE_KEY, null);
    var t = today();
    if (!state || state.date !== t || typeof state.ids !== "object" || !state.ids) {
      state = { date: t, ids: {} };
      writeJson(ROUTINE_DONE_KEY, state);
    }
    return state;
  }

  function toggleRoutineDone(id) {
    var state = routineDoneMap();
    if (state.ids[id]) delete state.ids[id]; else state.ids[id] = true;
    writeJson(ROUTINE_DONE_KEY, state);
  }

  function formatRoutineTime(hhmm) {
    if (!hhmm) return "No time set";
    var parts = hhmm.split(":");
    var h = parseInt(parts[0], 10), m = parts[1] || "00";
    var suffix = h >= 12 ? "PM" : "AM";
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + m + " " + suffix;
  }

  function formatRoutineRange(startHHMM, endHHMM) {
    if (!startHHMM && !endHHMM) return "No time set";
    if (startHHMM && endHHMM) return formatRoutineTime(startHHMM) + " \u2013 " + formatRoutineTime(endHHMM);
    return formatRoutineTime(startHHMM || endHHMM);
  }

  /* Time-slot overlap protection — two routines can't claim overlapping
     minutes of the day. Rows with no start/end set are never checked
     (an "anytime" routine doesn't collide with anything). */
  function timeToMin(hhmm) {
    if (!hhmm) return null;
    var p = hhmm.split(":");
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  }

  function findRoutineTimeConflict(startHHMM, endHHMM, excludeId, extraCandidates) {
    var sMin = timeToMin(startHHMM), eMin = timeToMin(endHHMM);
    if (sMin == null || eMin == null) return null; /* nothing to check against */
    if (eMin <= sMin) return { reason: "order" };
    var pool = routineItems().filter(function (i) { return i.id !== excludeId; });
    if (extraCandidates && extraCandidates.length) pool = pool.concat(extraCandidates);
    for (var i = 0; i < pool.length; i++) {
      var it = pool[i];
      var s2 = timeToMin(it.time), e2 = timeToMin(it.endTime);
      if (s2 == null || e2 == null) continue;
      if (sMin < e2 && s2 < eMin) return { reason: "overlap", item: it };
    }
    return null;
  }

  function clockButtonHtml(id, value) {
    var label = value ? formatRoutineTime(value) : "Select time";
    var dv = value || "";
    return (
      '<button type="button" id="' + id + '" class="lt-clock-field' + (value ? '' : ' lt-clock-empty') + '" data-value="' + escapeHtml(dv) + '">' +
        '<span class="lt-clock-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7.5V12l3 2"></path></svg></span>' +
        '<span class="lt-clock-label">' + escapeHtml(label) + '</span>' +
        '<span class="lt-clock-steppers">' +
          '<span class="lt-clock-step" data-clock-step="1" aria-label="Add 15 minutes">\u25B2</span>' +
          '<span class="lt-clock-step" data-clock-step="-1" aria-label="Subtract 15 minutes">\u25BC</span>' +
        '</span>' +
      '</button>'
    );
  }

  /* ── "Add multiple in one sheet" draft rows ──────────────────────────────
     Mirrors the WhatsApp-poll "+ Add option" pattern: the New Routine sheet
     starts with one row, and "+ Add another routine" appends another empty
     row to the same sheet so several time slots can be created in one go. */
  var routineDraftRows = null;

  function newRoutineDraftRow() { return { uid: genId(), name: "", time: "", endTime: "", emoji: "" }; }

  /* ── Routine Library ────────────────────────────────────────────────────
     Premium preset page: 10 profession-based day plans. Apply REPLACES
     the current routine set with the preset (one tap — the old routines
     are removed first so a second preset can never collide with the first
     and there is never an overlap error). The active preset is remembered
     and its box shows an "✓ Applied" state. */
  var ROUTINE_PRESETS = [
{ id: "mgr", name: "MGR Routine (Recommended)", emoji: "🧭", desc: "19 daily habits - morning, work and night, tracked slot by slot.",
      slots: [
        ["Wake Up","05:00","05:15","🌅"],
        ["Morning Hydration","05:15","05:30","💧"],
        ["Exercise / Workout","05:30","06:30","🏋️"],
        ["Meditation","06:30","07:00","🧘"],
        ["Bath & Grooming","07:00","07:45","🚿"],
        ["Book Reading","07:45","08:15","📖"],
        ["Healthy Breakfast","08:15","09:00","🥗"],
        ["Rule of 3","09:00","09:15","🎯"],
        ["Deep Work Block","09:15","12:00","💻"],
        ["Delegation Check","12:00","12:30","✅"],
        ["High-Value Business Action","12:30","13:30","📈"],
        ["Day-Time Hydration","13:30","14:00","💧"],
        ["Family Time (No Phone)","18:00","19:00","👨‍👩‍👧"],
        ["Early Dinner","19:00","19:45","🍽️"],
        ["Daily Accounts Audit","19:45","20:15","📊"],
        ["Routine Tracker Review","20:15","20:45","📋"],
        ["Tomorrow's Planning","20:45","21:15","🗓️"],
        ["Screen Shutdown","21:30","22:00","📵"],
        ["Sleep","22:00","06:00","😴"]
      ] },
    { id: "businessman", name: "Businessman", emoji: "💼", desc: "Board meetings, client lunches and evening strategy — a classic corporate day.",
      slots: [["Morning workout","06:00","06:45","🏋️"],["Office & meetings","09:00","13:00","💼"],["Lunch break","13:00","14:00","🍽️"],["Deep work & planning","15:00","18:00","📊"],["Family time","20:00","21:30","👨‍👩‍👧"]] },
    { id: "realestate", name: "Real Estate Agent", emoji: "🏠", desc: "Site visits, client showings and same-day follow-ups keep the pipeline moving.",
      slots: [["Property research","08:00","09:00","🔍"],["Site visits","09:00","12:00","🏗️"],["Client showings","13:00","16:00","🏠"],["Calls & follow-ups","16:00","17:30","📞"],["Listing updates","17:30","18:30","📋"]] },
    { id: "swe", name: "Software Engineer", emoji: "💻", desc: "Standup, deep coding blocks, review and an evening side-project slot.",
      slots: [["Morning standup","09:30","10:00","☕"],["Deep coding block","10:00","13:00","💻"],["Lunch & reset","13:00","14:00","🍽️"],["Code review & meetings","14:00","16:00","🧑‍💻"],["Evening side project","20:00","22:00","🚀"]] },
    { id: "ca", name: "Chartered Accountant", emoji: "📊", desc: "Client filings, audit work and return prep — deadline days, organised.",
      slots: [["Client filings","09:00","12:00","📋"],["Audit work","12:30","15:30","🔍"],["Return prep","16:00","18:30","📊"],["Study & updates","20:00","21:30","📚"]] },
    { id: "doctor", name: "Doctor", emoji: "⚕️", desc: "Morning rounds, OPD sessions and evening duty — the hospital rhythm.",
      slots: [["Hospital rounds","07:00","09:00","🏥"],["OPD consultations","09:30","13:00","⚕️"],["Lunch break","13:00","13:45","🍽️"],["Evening OPD","17:00","20:00","💊"]] },
    { id: "teacher", name: "Teacher", emoji: "📚", desc: "Back-to-back classes with lesson prep and grading in the evening.",
      slots: [["Classes","08:00","13:00","🏫"],["Lesson prep","14:00","15:30","✏️"],["Grading","16:00","17:30","📋"],["Planning & study","20:00","21:00","📚"]] },
    { id: "student", name: "Student", emoji: "🎓", desc: "Lectures, library study sprints and a night revision block.",
      slots: [["College lectures","09:00","13:00","🎓"],["Lunch break","13:00","14:00","🍽️"],["Study sprint","15:00","17:30","📚"],["Night revision","19:30","21:00","🕯️"]] },
    { id: "freelancer", name: "Freelancer", emoji: "🚀", desc: "Client project blocks, proposals, skill-building and an admin hour.",
      slots: [["Client project work","09:00","12:30","💻"],["Proposals & emails","13:30","15:00","📧"],["Skill building","16:00","17:30","📚"],["Admin & invoicing","18:00","19:00","💰"]] },
    { id: "creator", name: "Content Creator", emoji: "🎬", desc: "Ideate, shoot, edit, publish — with an engagement window after.",
      slots: [["Scripting & ideas","09:00","10:30","💡"],["Shooting","11:00","13:00","🎬"],["Editing","15:00","17:30","🎞️"],["Publish & engage","19:00","20:00","📱"]] },
    { id: "sales", name: "Sales Executive", emoji: "📞", desc: "Cold-call blocks, demos, follow-ups and research to feed the pipeline.",
      slots: [["Cold call block","09:30","11:30","📞"],["Product demos","12:00","13:30","📊"],["Pipeline follow-up","15:00","16:30","🔨"],["Prospect research","17:00","18:00","🔍"]] }
  ];

  function ltToast(msg) {
    var old = document.getElementById("lt-toast");
    if (old) old.remove();
    var t = document.createElement("div");
    t.id = "lt-toast";
    t.className = "lt-toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("show"); }, 16);
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
    }, 2200);
  }

  function openRoutineLibrary() {
    /* Clear any stale/closing instance first so a fresh open can never
       be blocked by a leftover element. */
    var oldLib = document.getElementById("lt-routine-library");
    if (oldLib && oldLib.parentNode) oldLib.parentNode.removeChild(oldLib);
    if (!activeOverlay) return;
    var appliedId = null;
    try { appliedId = localStorage.getItem("lt_applied_routine_preset"); } catch (e) { appliedId = null; }
    var el = document.createElement("div");
    el.id = "lt-routine-library";
    el.className = "lt-rlib";
    el.innerHTML =
      '<div class="lt-rlib-head">' +
        '<button type="button" class="lt-rlib-back" data-rlib-back aria-label="Back">← Back</button>' +
        '<div class="lt-rlib-headmeta"><p class="lt-rlib-title">Routine Library</p>' +
        '<p class="lt-rlib-sub">Profession-based day presets — tap Apply to make one your day</p></div>' +
      '</div>' +
      '<div class="lt-rlib-grid">' +
        ROUTINE_PRESETS.map(function (p) {
          var isApplied = p.id === appliedId;
          return (
            '<div class="lt-rlib-box' + (isApplied ? ' applied' : '') + '" data-preset="' + p.id + '">' +
              '<div class="lt-rlib-top"><span class="lt-rlib-emoji">' + p.emoji + '</span>' +
                '<div class="lt-rlib-meta"><p class="lt-rlib-name">' + escapeHtml(p.name) + '</p>' +
                '<p class="lt-rlib-desc">' + escapeHtml(p.desc) + '</p></div></div>' +
              '<button type="button" class="lt-rlib-apply' + (isApplied ? ' applied' : '') + '" data-rlib-apply="' + p.id + '">' + (isApplied ? '✓ Applied' : 'Apply routine') + '</button>' +
            '</div>'
          );
        }).join("") +
      '</div>';
    activeOverlay.appendChild(el);
  }

  function closeRoutineLibrary(then) {
    var lib = document.getElementById("lt-routine-library");
    if (!lib) { if (then) then(); return; }
    lib.classList.add("lt-rlib-closing");
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      if (lib.parentNode) lib.parentNode.removeChild(lib);
      if (then) then();
    };
    lib.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 360); /* safety if animationend never fires */
  }

  function applyRoutinePreset(preset) {
    closeRoutineLibrary(function () {
      /* Replace, don't append: wipe the current routine set first so a
         second preset can never collide with the first (the old flow threw
         "overlaps with ..." on save). */
      routineItems().forEach(function (r) { removeRoutine(r.id); });
      preset.slots.forEach(function (s) {
        upsertRoutine({ id: genId(), name: s[0], time: s[1], endTime: s[2], emoji: s[3], createdAt: new Date().toISOString() });
      });
      try { localStorage.setItem("lt_applied_routine_preset", preset.id); } catch (e) {}
      routineDraftRows = null;
      routineEditingId = null;
      routineEditingEmoji = "";
      renderRoutine();
    });
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return; /* document-target events have no closest */
    var libBtn = t.closest("#lt-routine-lib-fab");
    if (libBtn) {
      e.preventDefault();
      e.stopPropagation();
      openRoutineLibrary();
      return;
    }
    if (t.closest("[data-rlib-back]")) {
      e.preventDefault();
      e.stopPropagation();
      closeRoutineLibrary();
      return;
    }
    var applyBtn = t.closest("[data-rlib-apply]");
    if (applyBtn) {
      e.preventDefault();
      e.stopPropagation();
      var id = applyBtn.getAttribute("data-rlib-apply");
      for (var i = 0; i < ROUTINE_PRESETS.length; i++) {
        if (ROUTINE_PRESETS[i].id === id) { applyRoutinePreset(ROUTINE_PRESETS[i]); break; }
      }
    }
  }, true);

  function syncRoutineDraftFromDom() {
    if (!routineDraftRows) return;
    routineDraftRows.forEach(function (row) {
      var n = document.getElementById("lt-rdraft-name-" + row.uid);
      if (n) row.name = n.value;
      var t = document.getElementById("lt-rdraft-time-" + row.uid);
      if (t) row.time = t.getAttribute("data-value") || "";
      var et = document.getElementById("lt-rdraft-endtime-" + row.uid);
      if (et) row.endTime = et.getAttribute("data-value") || "";
    });
  }

  function draftRowHtml(row, showRemove) {
    return (
      '<div class="lt-routine-draftrow" data-draft-uid="' + row.uid + '">' +
        (showRemove ? '<button type="button" class="lt-routine-draftrow-remove" data-draft-remove="' + row.uid + '">\u2715</button>' : '') +
        '<div class="lt-routine-namewrap">' +
          '<button type="button" class="lt-routine-emoji" data-emoji-target="draft" data-emoji-uid="' + row.uid + '" aria-label="Pick an emoji">' + (row.emoji || '+') + '</button>' +
          '<input id="lt-rdraft-name-' + row.uid + '" class="lt-routine-name-input" type="text" placeholder="Routine name\u2026" value="' + escapeHtml(row.name || "") + '">' +
        '</div>' +
        '<div class="lt-routine-sheet-timerow">' +
          '<div class="lt-routine-timefield"><span class="lt-routine-timefield-label">Start</span>' + clockButtonHtml("lt-rdraft-time-" + row.uid, row.time) + '</div>' +
          '<div class="lt-routine-timefield"><span class="lt-routine-timefield-label">End</span>' + clockButtonHtml("lt-rdraft-endtime-" + row.uid, row.endTime) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ── The app's DEFAULT emoji bar ─────────────────────────────────────────
     Same data as Home.js's LTEmojiPicker (LT_EMOJIS + EMOJI_CATEGORIES +
     keyword search + the shared lt_recent_emojis recents), same bottom-sheet
     chrome — so routine emoji picking is THE picker users already know,
     with the full emoji set instead of a short custom list. */
  function openRoutineEmojiPicker(onPick, current) {
    var old = document.getElementById("lt-emoji-pop-overlay");
    if (old) old.remove();
    var recents = [];
    try { recents = JSON.parse(localStorage.getItem("lt_recent_emojis") || "[]"); } catch (e) { recents = []; }
    if (!Array.isArray(recents)) recents = [];
    /* Land on Smileys when there's no history yet — an empty Recents tab as
       the first view reads as "the emoji bar is broken". */
    var activeCat = recents.length ? 0 : 1;
    var query = "";

    var overlay = document.createElement("div");
    overlay.id = "lt-emoji-pop-overlay";
    overlay.className = "lt-emoji-pop-overlay";
    overlay.innerHTML =
      '<div class="lt-emoji-pop" role="dialog" aria-label="Pick an emoji">' +
        '<div class="lt-emoji-pop-handle"></div>' +
        '<input class="lt-emoji-pop-search" type="text" placeholder="Search emoji" aria-label="Search emoji">' +
        '<div class="lt-emoji-pop-tabs"></div>' +
        '<div class="lt-emoji-pop-gridwrap">' +
          '<div class="lt-emoji-pop-grid"></div>' +
          '<p class="lt-emoji-pop-empty" style="display:none"></p>' +
        '</div>' +
      '</div>';
    /* Append to <html>, NOT body: #lt-overlay-root (the full-screen panel)
       hangs off documentElement at z-index 2147483647 — the max browsers
       allow (anything higher is clamped) — so a body-level picker can never
       beat it on value, only on DOM order. Since the picker only opens once
       the panel exists, appending here makes it the LATER html child and it
       wins the tie — otherwise it renders fully BEHIND the panel and only
       "appears" after Back closes it (exactly how the clock picker had to be
       fixed, see #lt-clockpicker-overlay). */
    document.documentElement.appendChild(overlay);

    var searchEl = overlay.querySelector(".lt-emoji-pop-search");
    var tabsEl = overlay.querySelector(".lt-emoji-pop-tabs");
    var gridEl = overlay.querySelector(".lt-emoji-pop-grid");
    var emptyEl = overlay.querySelector(".lt-emoji-pop-empty");

    function catList(idx) {
      if (idx === 0) return recents; /* Recent tab — same store as LTEmojiPicker */
      var cat = EMOJI_CATEGORIES[idx];
      return (cat && cat.emojis) || [];
    }
    function renderTabs() {
      tabsEl.innerHTML = EMOJI_CATEGORIES.map(function (cat, idx) {
        return '<button type="button" class="lt-emoji-pop-tab' + (idx === activeCat ? " active" : "") +
          '" data-cat="' + idx + '" aria-label="' + escapeHtml(cat.name) + '">' + cat.icon + "</button>";
      }).join("");
    }
    function renderGrid() {
      var list;
      var q = query.trim().toLowerCase();
      if (q) {
        list = LT_EMOJIS.filter(function (em) {
          return em.indexOf(query.trim()) !== -1 || (LT_EMOJI_KEYWORDS[em] || "").indexOf(q) !== -1;
        });
      } else {
        list = catList(activeCat);
      }
      if (!list.length) {
        gridEl.innerHTML = "";
        emptyEl.textContent = q ? "No results" : "No recent emoji";
        emptyEl.style.display = "";
        return;
      }
      emptyEl.style.display = "none";
      gridEl.innerHTML = list.map(function (em) {
        return '<button type="button" class="lt-emoji-pop-cell' + (em === current ? " active" : "") +
          '" data-emoji-pick="' + em + '">' + em + "</button>";
      }).join("");
    }
    renderTabs();
    renderGrid();

    searchEl.addEventListener("input", function () { query = searchEl.value; renderGrid(); });
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) { overlay.remove(); return; }
      var tab = e.target.closest("[data-cat]");
      if (tab) {
        activeCat = Number(tab.getAttribute("data-cat")) || 0;
        query = ""; searchEl.value = "";
        renderTabs(); renderGrid();
        return;
      }
      var pick = e.target.closest("[data-emoji-pick]");
      if (pick) {
        var em = pick.getAttribute("data-emoji-pick") || "";
        recents = [em].concat(recents.filter(function (x) { return x !== em; })).slice(0, 24);
        try { localStorage.setItem("lt_recent_emojis", JSON.stringify(recents)); } catch (e2) {}
        overlay.remove();
        if (onPick) onPick(em);
      }
    });
  }

  /* Just the sheet's inner content (header + form). Built separately from the
     whole tool so opening/editing a routine refreshes ONLY the sheet — the
     list and shell stay mounted and nothing visually "reloads". */
  function routineSheetHtml() {
    var editing = routineEditingId ? routineItems().find(function (i) { return i.id === routineEditingId; }) : null;
    if (editing) {
      var pendingEmoji = routineEditingEmoji || editing.emoji || "";
      return (
        '<div class="lt-sheet-head">' +
          '<div class="lt-sheet-head-icon">' + (pendingEmoji || "\uD83D\uDD52") + '</div>' +
          '<div><p class="lt-sheet-head-title">Edit Routine</p>' +
          '<p class="lt-sheet-head-sub">Adjust the time slot or remove it</p></div>' +
        '</div>' +
        '<div class="lt-routine-namewrap">' +
          '<button type="button" class="lt-routine-emoji" data-emoji-target="edit" aria-label="Pick an emoji">' + (pendingEmoji || '+') + '</button>' +
          '<input id="lt-routine-name" class="lt-routine-name-input" type="text" placeholder="Routine name\u2026" value="' + escapeHtml(editing.name) + '">' +
        '</div>' +
        '<div class="lt-routine-sheet-timerow">' +
          '<div class="lt-routine-timefield"><span class="lt-routine-timefield-label">Start</span>' + clockButtonHtml("lt-routine-time", editing.time || "") + '</div>' +
          '<div class="lt-routine-timefield"><span class="lt-routine-timefield-label">End</span>' + clockButtonHtml("lt-routine-endtime", editing.endTime || "") + '</div>' +
        '</div>' +
        '<div class="lt-sheet-actions">' +
          '<button type="button" class="lt-sheet-cancel" id="lt-routine-cancel">Cancel</button>' +
          '<button class="lt-tasks-sheet-submit" id="lt-routine-submit">Save Changes</button>' +
        '</div>' +
        '<button class="lt-routine-sheet-delete" id="lt-routine-delete">Delete Routine</button>'
      );
    }
    if (!routineDraftRows || !routineDraftRows.length) routineDraftRows = [newRoutineDraftRow()];
    var multi = routineDraftRows.length > 1;
    return (
      '<div class="lt-sheet-head">' +
        /* Plain icon (NOT a second emoji entry — one emoji slot per row only) */
        '<div class="lt-sheet-head-icon">' + (routineDraftRows[0].emoji || "\uD83D\uDD52") + '</div>' +
        '<div><p class="lt-sheet-head-title">New Routine' + (multi ? 's' : '') + '</p>' +
        '<p class="lt-sheet-head-sub">Add one or more time slots for today</p></div>' +
      '</div>' +
      '<div class="lt-routine-draftlist">' +
        routineDraftRows.map(function (row) { return draftRowHtml(row, multi); }).join("") +
      '</div>' +
      '<button type="button" class="lt-routine-addanother" id="lt-routine-addanother">+ Add another routine</button>' +
      '<div class="lt-sheet-actions">' +
        '<button type="button" class="lt-sheet-cancel" id="lt-routine-cancel">Cancel</button>' +
        '<button class="lt-tasks-sheet-submit" id="lt-routine-submit">' + (multi ? ('Create ' + routineDraftRows.length + ' Routines') : 'Add Routine') + '</button>' +
      '</div>'
    );
  }

  /* Swap ONLY the open routine sheet's contents for a freshly built one.
     Used by the FAB / Edit / add-another / remove-row paths so the tool list
     behind stays mounted (no full innerHTML rebuild, no replayed entrance
     animation = no "refresh" feel). Keeps the sheet open. */
  function refreshRoutineSheet() {
    var sheet = document.getElementById("lt-routine-sheet");
    if (!sheet) { renderRoutine(); return; }
    sheet.innerHTML = '<div class="lt-tasks-sheet-handle"></div>' + routineSheetHtml();
  }

  function renderRoutine() {
    activeOverlay.classList.remove("lt-gram-mode");
    activeOverlay.style.overflow = "";
    activeOverlay.style.background = "";

    var items = routineItems();
    var doneState = routineDoneMap();
    var doneCount = Object.keys(doneState.ids).length;
    var isEmpty = items.length === 0;
    var editing = routineEditingId ? items.find(function (i) { return i.id === routineEditingId; }) : null;
    var now = Date.now();

    /* Poll-card look, borrowed from the WhatsApp-poll interaction model:
       each row behaves like a private "I did it / I didn't" tick, not a
       shared vote — only this device's tick state is stored. */
    var listHtml = isEmpty
      ? '<div class="lt-tasks-empty-state">' +
          '<div class="lt-tasks-empty-icon">\uD83D\uDD52</div>' +
          '<p class="lt-tasks-empty-title">No routines yet</p>' +
          '<p class="lt-tasks-empty-sub">Tap \u2795 to build your first time slot</p>' +
        '</div>'
      : '<div class="lt-routine-poll">' +
          '<p class="lt-routine-poll-q">\uD83D\uDD52 Today\u2019s Routine</p>' +
          '<p class="lt-routine-poll-sub">Tap a circle to mark it done \u2014 tap again to undo</p>' +
          items.map(function (item) {
            var done = !!doneState.ids[item.id];
            var gate = item.endTime || item.time;
            var locked = false;
            if (!done && gate) {
              var p = gate.split(":");
              var target = new Date();
              target.setHours(parseInt(p[0], 10), parseInt(p[1], 10) || 0, 0, 0);
              if (now < target.getTime()) locked = true;
            }
            return (
              '<div class="lt-routine-poll-row">' +
                '<button class="lt-routine-poll-tick' + (done ? ' done' : '') + (locked ? ' locked' : '') + '" data-routine-toggle="' + item.id + '">\u2713</button>' +
                '<div class="lt-routine-poll-body" data-routine-edit="' + item.id + '">' +
                  '<p class="lt-routine-poll-name' + (done ? ' done' : '') + '">' + (item.emoji ? item.emoji + ' ' : '') + escapeHtml(item.name) + '</p>' +
                  '<p class="lt-routine-poll-time">' + formatRoutineRange(item.time, item.endTime) + '</p>' +
                '</div>' +
                '<button type="button" class="lt-routine-poll-edit" data-routine-edit="' + item.id + '" aria-label="Edit routine" title="Edit routine">' +
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
              '</button>' +
              '</div>'
            );
          }).join("") +
        '</div>';

    var sheetInner = routineSheetHtml();

    activeOverlay.innerHTML = (
      '<div class="lt-tool-shell" style="padding-bottom:110px">' +
        '<div class="lt-tool-top">' +
          '<button class="lt-tool-close" data-lt-action="close">\u2190 Back</button>' +
          '<div>' +
            '<p class="lt-tool-kicker">Life Hub</p>' +
            '<h1 class="lt-tool-heading">Routine Trackers</h1>' +
            '<p class="lt-tool-description">' + (isEmpty ? 'Build your daily time table.' : (doneCount + ' of ' + items.length + ' done today')) + '</p>' +
          '</div>' +
        '</div>' +
        '<p class="lt-routine-resetnote">Ticks reset automatically every day at 12:00 AM \u2014 tick any slot independently, no need to finish the whole table.</p>' +
        listHtml +
      '</div>' +

      /* FAB lives OUTSIDE the shell — a transformed shell (its entrance
         animation has fill:both) would capture position:fixed and pin the +
         to the content bottom instead of the screen. */
      '<button class="lt-tasks-fab" id="lt-routine-fab">+</button>' +
      (isPro() ? '<button class="lt-routine-lib-fab" id="lt-routine-lib-fab" aria-label="Open routine library">📚</button>' : '') +

      '<div class="lt-tasks-sheet" id="lt-routine-sheet">' +
        '<div class="lt-tasks-sheet-handle"></div>' +
        sheetInner +
      '</div>'
    );
    /* First paint of this overlay: let the shell entrance animation play.
       Later re-renders mark the root so CSS keeps it static. */
    if (!activeOverlay.dataset.rendered) activeOverlay.dataset.rendered = "1";

    var overlay = activeOverlay;

    /* Re-check at most once a minute for a date rollover past midnight
       while the tool is left open, so the ticks visibly clear without
       needing to back out and reopen the tool. */
    if (_routineMidnightTimer) clearInterval(_routineMidnightTimer);
    _routineMidnightTimer = setInterval(function () {
      var fresh = readJson(ROUTINE_DONE_KEY, null);
      if (!fresh || fresh.date !== today()) renderRoutine();
    }, 60000);

    if (overlay.dataset.routineWired) return;
    overlay.dataset.routineWired = "1";
    overlay.addEventListener("click", function (e) {
      /* ▲/▼ steppers inside a clock field nudge the value by 15 min —
         checked BEFORE the field itself, or the picker would open instead. */
      var stepEl = e.target.closest("[data-clock-step]");
      if (stepEl) {
        clockFieldStep(stepEl.closest(".lt-clock-field"), Number(stepEl.getAttribute("data-clock-step")) || 0);
        return;
      }
      /* Emoji slot: the per-row slot (draft) or the edit sheet's slot. */
      var emojiBtn = e.target.closest("[data-emoji-target]");
      if (emojiBtn) {
        syncRoutineDraftFromDom();
        var emKind = emojiBtn.getAttribute("data-emoji-target");
        if (emKind === "edit") {
          var emEditing = routineEditingId
            ? (routineItems().find(function (i) { return i.id === routineEditingId; }) || {}).emoji
            : "";
          openRoutineEmojiPicker(function (em) {
            routineEditingEmoji = em;
            /* Update the tapped slot IMMEDIATELY — the picked emoji must be
               visible in the sheet the moment it's chosen, not after close. */
            emojiBtn.textContent = em || "+";
            refreshRoutineSheet();
          }, routineEditingEmoji || emEditing || "");
        } else {
          var emUid = emojiBtn.getAttribute("data-emoji-uid") ||
            (routineDraftRows && routineDraftRows[0] && routineDraftRows[0].uid);
          var emRow = (routineDraftRows || []).find(function (r) { return r.uid === emUid; });
          if (emRow) {
            openRoutineEmojiPicker(function (em) {
              syncRoutineDraftFromDom();
              emRow.emoji = em;
              emojiBtn.textContent = em || "+";
              refreshRoutineSheet();
            }, emRow.emoji || "");
          }
        }
        return;
      }
      /* Clock-face field (used by both the single edit form and every
         draft row) — open the picker, write the chosen "HH:MM" straight
         into that field's data-value/label without a full re-render. */
      var clockBtn = e.target.closest(".lt-clock-field");
      if (clockBtn) {
        openClockPicker(clockBtn.getAttribute("data-value") || "", function (newVal) {
          clockFieldSetValue(clockBtn.id, newVal);
        });
        return;
      }

      var toggleBtn = e.target.closest("[data-routine-toggle]");
      if (toggleBtn) {
        var _rid = toggleBtn.getAttribute("data-routine-toggle");
        var _state = routineDoneMap();
        var _alreadyDone = !!_state.ids[_rid];
        if (!_alreadyDone) {
          var _item = routineItems().find(function (i) { return i.id === _rid; });
          var _gate = _item && (_item.endTime || _item.time);
          if (_gate) {
            var _parts = _gate.split(":");
            var _target = new Date();
            _target.setHours(parseInt(_parts[0], 10), parseInt(_parts[1], 10) || 0, 0, 0);
            if (Date.now() < _target.getTime()) {
              var _label = _item.endTime ? ("ends at " + formatRoutineTime(_item.endTime)) : ("starts at " + formatRoutineTime(_item.time));
              ltAlert("You can't tick \"" + _item.name + "\" yet \u2014 it " + _label + ". Come back once that time arrives.");
              return;
            }
          }
        }
        toggleRoutineDone(_rid);
        renderRoutine();
        return;
      }
      var editBody = e.target.closest("[data-routine-edit]");
      if (editBody) {
        routineEditingId = editBody.getAttribute("data-routine-edit");
        routineEditingEmoji = "";
        routineDraftRows = null;
        refreshRoutineSheet();
        ltOpenSheetPanel(document.getElementById("lt-routine-sheet"));
        return;
      }
      if (e.target.id === "lt-routine-fab") {
        if (Date.now() - Number(overlay.dataset.openedAt || 0) < 400) return;
        routineEditingId = null;
        routineEditingEmoji = "";
        routineDraftRows = [newRoutineDraftRow()];
        /* Refresh ONLY the sheet — re-rendering the whole tool replayed the
           shell slide-in, which read as "it refreshes" on every + tap. */
        refreshRoutineSheet();
        ltOpenSheetPanel(document.getElementById("lt-routine-sheet"));
        setTimeout(function () { var n = document.getElementById("lt-rdraft-name-" + routineDraftRows[0].uid); if (n) n.focus(); }, 100);
        return;
      }

      if (e.target.id === "lt-routine-addanother") {
        syncRoutineDraftFromDom();
        routineDraftRows.push(newRoutineDraftRow());
        refreshRoutineSheet();
        var lastRow = routineDraftRows[routineDraftRows.length - 1];
        setTimeout(function () { var n = document.getElementById("lt-rdraft-name-" + lastRow.uid); if (n) n.focus(); }, 50);
        return;
      }
      var removeBtn = e.target.closest("[data-draft-remove]");
      if (removeBtn) {
        syncRoutineDraftFromDom();
        var rmUid = removeBtn.getAttribute("data-draft-remove");
        routineDraftRows = routineDraftRows.filter(function (r) { return r.uid !== rmUid; });
        if (!routineDraftRows.length) routineDraftRows = [newRoutineDraftRow()];
        refreshRoutineSheet();
        return;
      }
      if (e.target.id === "lt-routine-submit") {
        var editingNow = routineEditingId ? routineItems().find(function (i) { return i.id === routineEditingId; }) : null;
        if (editingNow) {
          var nameEl = document.getElementById("lt-routine-name");
          if (!nameEl) return;
          var name = (nameEl.value || "").trim();
          if (!name) { nameEl.focus(); return; }
          var timeVal = clockFieldValue("lt-routine-time");
          var endTimeVal = clockFieldValue("lt-routine-endtime");
          var conflict = findRoutineTimeConflict(timeVal, endTimeVal, routineEditingId, null);
          if (conflict) {
            if (conflict.reason === "order") { ltAlert("End time must be after the start time."); }
            else { ltAlert('"' + name + '" overlaps with "' + conflict.item.name + '" (' + formatRoutineRange(conflict.item.time, conflict.item.endTime) + '). Two routines can\'t share the same time slot.'); }
            return;
          }
          upsertRoutine({
            id: routineEditingId,
            name: name,
            time: timeVal,
            endTime: endTimeVal,
            emoji: routineEditingEmoji || editingNow.emoji || "",
            createdAt: editingNow.createdAt || new Date().toISOString()
          });
          routineEditingId = null;
          routineEditingEmoji = "";
          try { localStorage.removeItem("lt_applied_routine_preset"); } catch (e2) {}
          renderRoutine();
          return;
        }

        syncRoutineDraftFromDom();
        var validRows = routineDraftRows.filter(function (r) { return (r.name || "").trim() !== "" || r.time || r.endTime; });
        if (!validRows.length) {
          var firstInput = document.getElementById("lt-rdraft-name-" + routineDraftRows[0].uid);
          if (firstInput) firstInput.focus();
          return;
        }
        for (var i = 0; i < validRows.length; i++) {
          var row = validRows[i];
          var rname = (row.name || "").trim();
          if (!rname) { ltAlert("Please give every routine a name before saving (row " + (i + 1) + " is blank)."); return; }
          var others = validRows.slice(0, i).concat(validRows.slice(i + 1));
          var rowConflict = findRoutineTimeConflict(row.time, row.endTime, null, others);
          if (rowConflict) {
            if (rowConflict.reason === "order") { ltAlert('"' + rname + '": end time must be after the start time.'); }
            else { ltAlert('"' + rname + '" overlaps with "' + rowConflict.item.name + '" (' + formatRoutineRange(rowConflict.item.time, rowConflict.item.endTime) + '). Two routines can\'t share the same time slot.'); }
            return;
          }
        }
        validRows.forEach(function (row) {
          upsertRoutine({
            id: genId(),
            name: (row.name || "").trim(),
            time: row.time || "",
            endTime: row.endTime || "",
            emoji: row.emoji || "",
            createdAt: new Date().toISOString()
          });
        });
        routineDraftRows = null;
        try { localStorage.removeItem("lt_applied_routine_preset"); } catch (e2) {}
        renderRoutine();
        return;
      }
      if (e.target.id === "lt-routine-delete") {
        var rid = routineEditingId;
        var routineName = "";
        var ritems = readJson(ROUTINE_KEY, []);
        (ritems || []).forEach(function (ri) { if (ri && ri.id === rid) routineName = ri.name || ri.title || ""; });
        window.__ltConfirm({
          title: "Delete routine?",
          message: routineName
            ? "\u201C" + routineName + "\u201D will be removed permanently — its past check-ins go too."
            : "This routine will be removed permanently — its past check-ins go too.",
          confirmLabel: "Delete Routine",
          onConfirm: function () {
            if (rid) removeRoutine(rid);
            routineEditingId = null;
            try { localStorage.removeItem("lt_applied_routine_preset"); } catch (e2) {}
            renderRoutine();
          }
        });
        return;
      }
      if (e.target.id === "lt-routine-sheetdone" || e.target.id === "lt-routine-cancel") {
        routineDraftRows = null;
        routineEditingId = null;
        var sDone = document.getElementById("lt-routine-sheet");
        if (sDone) sDone.style.transform = "translateY(110%)";
        return;
      }
      var sheet2 = document.getElementById("lt-routine-sheet");
      if (sheet2 && (sheet2.style.transform === "translateY(0px)" || sheet2.style.transform === "translateY(0)")) {
        if (!e.target.closest("#lt-routine-sheet")) {
          sheet2.style.transform = "translateY(110%)";
          routineEditingId = null;
          routineDraftRows = null;
        }
      }
    });

    overlay.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.keyCode === 13) && e.target && e.target.tagName === "INPUT" && e.target.closest("#lt-routine-sheet")) {
        e.preventDefault();
        var submitBtn = document.getElementById("lt-routine-submit");
        if (submitBtn) submitBtn.click();
      }
    });
  }


  function renderTasks() {
    /* Restore default overlay scroll */
    activeOverlay.classList.remove("lt-gram-mode");
    activeOverlay.style.overflow = "";
    activeOverlay.style.background = "";

    var all = getAllTasks();
    var editingTask = taskEditingId ? all.find(function (t) { return t.id === taskEditingId; }) : null;
    var etName = editingTask ? escapeHtml(editingTask.title || "") : "";
    var etDate = editingTask && editingTask.date ? editingTask.date : "";
    var etTime = editingTask && editingTask.time ? editingTask.time : "";
    var etNotes = editingTask ? escapeHtml(editingTask.notes || "") : "";
    var buckets = { overdue:[], today:[], tomorrow:[], upcoming:[], nodate:[], done:[] };
    all.forEach(function (t) { buckets[sectionFor(t)].push(t); });
    /* sort upcoming by date */
    buckets.upcoming.sort(function (a, b) { return (a.date || "") < (b.date || "") ? -1 : 1; });

    var active = all.filter(function (t) { return !t.completed; }).length;
    var isEmpty = all.length === 0;

    var doneHtml = "";
    if (buckets.done.length) {
      doneHtml = (
        '<div class="lt-tasks-section">' +
          '<button class="lt-tasks-completed-toggle" id="lt-tasks-done-toggle">' +
            '<span>Completed (' + buckets.done.length + ')</span>' +
            '<span id="lt-done-arrow" style="font-size:10px">\u25BC</span>' +
          '</button>' +
          '<div id="lt-tasks-done-list">' +
            '<div class="lt-tasks-section-card">' + buckets.done.map(makeTaskHTML).join("") + '</div>' +
          '</div>' +
        '</div>'
      );
    }

    activeOverlay.innerHTML = (
      '<div class="lt-tool-shell" style="padding-bottom:110px">' +
        '<div class="lt-tool-top">' +
          '<button class="lt-tool-close" data-lt-action="close">\u2190 Back</button>' +
          '<div>' +
            '<p class="lt-tool-kicker">Life Hub</p>' +
            '<h1 class="lt-tool-heading">My Tasks</h1>' +
            '<p class="lt-tool-description">' + (active ? active + ' task' + (active === 1 ? '' : 's') + ' remaining' : 'All done!') + '</p>' +
          '</div>' +
        '</div>' +

        (isEmpty
          ? '<div class="lt-tasks-empty-state">' +
              '<div class="lt-tasks-empty-icon">\u2713</div>' +
              '<p class="lt-tasks-empty-title">No tasks yet</p>' +
              '<p class="lt-tasks-empty-sub">Tap \u2795 to add your first task</p>' +
            '</div>'
          : '') +

        makeSection("MISSED",   "#ff3b30", buckets.overdue) +
        makeSection("TODAY",     "#007aff", buckets.today) +
        makeSection("TOMORROW",  "#34c759", buckets.tomorrow) +
        makeSection("UPCOMING",  "#ff9500", buckets.upcoming) +
        makeSection("NO DATE",   "#8e8e93", buckets.nodate) +
        doneHtml +
      '</div>' +

      /* FAB OUTSIDE the shell (transformed shell would capture the
         position:fixed and misplace the +). */
      '<button class="lt-tasks-fab" id="lt-tasks-fab">+</button>' +

      /* Add-task bottom sheet (slides up over the list) */
      '<div class="lt-tasks-sheet" id="lt-tasks-sheet">' +
        '<div class="lt-tasks-sheet-handle"></div>' +
        '<div class="lt-sheet-head">' +
          '<div class="lt-sheet-head-icon">\u270F\uFE0F</div>' +
          '<div><p class="lt-sheet-head-title">' + (editingTask ? 'Edit Task' : 'New Task') + '</p>' +
          '<p class="lt-sheet-head-sub">' + (editingTask ? 'Change the details below' : 'Name it and set an optional deadline') + '</p></div>' +
        '</div>' +
        '<input id="lt-task-name" class="lt-tasks-sheet-main" type="text" placeholder="Task name\u2026" value="' + etName + '">' +
        '<div class="lt-sheet-group" id="lt-task-deadline-group">' +
          '<div class="lt-sheet-group-title"><span>Deadline</span><button type="button" class="lt-sheet-group-clear" id="lt-task-deadline-clear">Clear</button></div>' +
          '<div class="lt-tasks-sheet-row">' +
            '<span class="lt-tasks-sheet-row-label">Day</span>' +
            '<input id="lt-task-date" class="lt-tasks-sheet-date" type="date" value="' + etDate + '">' +
          '</div>' +
          '<div class="lt-tasks-sheet-row">' +
            '<span class="lt-tasks-sheet-row-label">Time</span>' +
            clockButtonHtml("lt-task-time", etTime) +
          '</div>' +
        '</div>' +
        '<div class="lt-tasks-sheet-row" style="border-top:none;padding-top:0">' +
          '<input id="lt-task-notes" class="lt-tasks-sheet-notes" type="text" placeholder="Optional notes\u2026" value="' + etNotes + '">' +
        '</div>' +
        '<div class="lt-sheet-actions">' +
          '<button type="button" class="lt-sheet-cancel" id="lt-tasks-sheet-cancel">Cancel</button>' +
          '<button class="lt-tasks-sheet-submit" id="lt-task-submit">' + (editingTask ? 'Save Changes' : 'Add Task') + '</button>' +
        '</div>' +
      '</div>'
    );
    if (!activeOverlay.dataset.rendered) activeOverlay.dataset.rendered = "1";

    /* Wire overlay events — attach ONCE per overlay open, not on every
       re-render, or clicks stack up (a tap toggles twice = looks like
       nothing happened) and deletes fire repeatedly. */
    var overlay = activeOverlay;
    if (overlay.dataset.tasksWired) return;
    overlay.dataset.tasksWired = "1";
    overlay.addEventListener("click", function (e) {
      /* ▲/▼ steppers inside the Time field nudge by 15 min (before the
         field itself, so tapping an arrow doesn't open the picker). */
      var stepEl = e.target.closest("[data-clock-step]");
      if (stepEl) {
        clockFieldStep(stepEl.closest(".lt-clock-field"), Number(stepEl.getAttribute("data-clock-step")) || 0);
        return;
      }
      /* Clock-face time picker for the Task sheet's Time field */
      var taskClockBtn = e.target.closest(".lt-clock-field");
      if (taskClockBtn) {
        openClockPicker(taskClockBtn.getAttribute("data-value") || "", function (newVal) {
          clockFieldSetValue(taskClockBtn.id, newVal);
        });
        return;
      }
      /* Clear the whole optional Deadline group (day + time) in one tap */
      if (e.target.id === "lt-task-deadline-clear") {
        var dEl = document.getElementById("lt-task-date");
        if (dEl) dEl.value = "";
        clockFieldSetValue("lt-task-time", "");
        return;
      }
      /* Toggle completion */
      var toggleBtn = e.target.closest("[data-task-toggle]");
      if (toggleBtn) {
        var id = toggleBtn.getAttribute("data-task-toggle");
        var task = getAllTasks().find(function (t) { return t.id === id; });
        if (task) {
          task.completed = !task.completed;
          upsertTask(task);
          renderTasks();
          /* After completing a task, promote queued starred tasks.
             React EatTheFrog component reads localStorage directly. */
          autoPromoteQueuedFrog();
        }
        return;
      }
      /* Tap task body or expand arrow → toggle expand/collapse */
      var expandBtn = e.target.closest("[data-task-expand]");
      if (expandBtn) {
        var expandId = expandBtn.getAttribute("data-task-expand");
        var item = expandBtn.closest(".lt-task-item");
        if (!item) {
          var body = expandBtn.closest(".lt-task-body");
          if (body) item = body.closest(".lt-task-item");
        }
        if (item) item.classList.toggle("lt-task-expanded");
        return;
      }
      /* Star (add/remove from Eat the Frog, max 3 for free users) */
      var starBtn = e.target.closest("[data-task-star]");
      if (starBtn) {
        var starId = starBtn.getAttribute("data-task-star");
        var ok = toggleTaskStar(starId);
        renderTasks();
        if (!ok) {
          showUpgradePrompt("You've reached the 3-task limit on the Free plan. Upgrade to unlock Queued Eat the Frog \u2014 star unlimited tasks and auto-promote queued ones when slots open.");
        }
        return;
      }
      /* Edit — prefill the same Add Task sheet with this task's values. */
      var editBtn = e.target.closest("[data-task-edit]");
      if (editBtn) {
        taskEditingId = editBtn.getAttribute("data-task-edit");
        renderTasks(); /* rebuilds the sheet with the task's values */
        setTimeout(function () {
          var s = document.getElementById("lt-tasks-sheet");
          if (s) s.style.transform = "translateY(0px)";
          var n = document.getElementById("lt-task-name");
          if (n) {
            n.focus();
            /* Put the caret at the END of the existing text so editing can
               continue (and backspace removes the last char) — not at index 0. */
            try { var e2 = n.value.length; n.setSelectionRange(e2, e2); } catch (err) {}
          }
        }, 30);
        return;
      }
      /* Delete — proper confirm popup (the grey native confirm()/silent
         instant delete were both bad; one shared dialog, single-instance) */
      var delBtn = e.target.closest("[data-task-del]");
      if (delBtn) {
        if (e.target.closest("#lt-tasks-sheet")) return; /* don't trigger inside sheet */
        var delId = delBtn.getAttribute("data-task-del");
        var delTask = getAllTasks().find(function (t) { return t.id === delId; });
        window.__ltConfirm({
          title: "Delete task?",
          message: delTask && delTask.title ? "\u201C" + delTask.title + "\u201D will be removed permanently." : "This task will be removed permanently.",
          confirmLabel: "Delete",
          onConfirm: function () { removeTask(delId); renderTasks(); }
        });
        return;
      }
      /* FAB */
      if (e.target.id === "lt-tasks-fab") {
        /* Guard against the ghost-click-on-open issue described in
           openOverlay() above — ignore a tap on the FAB that lands within
           400ms of this tool having opened. */
        if (Date.now() - Number(overlay.dataset.openedAt || 0) < 400) return;
        ltOpenSheetPanel(document.getElementById("lt-tasks-sheet"));
        setTimeout(function () { var n = document.getElementById("lt-task-name"); if (n) n.focus(); }, 100);
        return;
      }
      /* Cancel — slide the sheet away without adding anything */
      if (e.target.id === "lt-tasks-sheet-cancel") {
        taskEditingId = null;
        var csheet = document.getElementById("lt-tasks-sheet");
        if (csheet) csheet.style.transform = "translateY(110%)";
        return;
      }
      /* Submit */
      if (e.target.id === "lt-task-submit") {
        var nameEl = document.getElementById("lt-task-name");
        if (!nameEl) return;
        var title = (nameEl.value || "").trim();
        if (!title) { nameEl.focus(); return; }
        var dateEl  = document.getElementById("lt-task-date");
        var taskTimeVal = clockFieldValue("lt-task-time");
        var notesEl = document.getElementById("lt-task-notes");
        var base = taskEditingId ? (getAllTasks().find(function (t) { return t.id === taskEditingId; }) || {}) : {};
        upsertTask({
          id: taskEditingId || genId(), title: title,
          date:  (dateEl && dateEl.value) ? dateEl.value : null,
          time:  taskTimeVal || null,
          notes: (notesEl && notesEl.value.trim()) || "",
          completed: !!base.completed,
          starred: !!base.starred,
          createdAt: base.createdAt || new Date().toISOString()
        });
        taskEditingId = null;
        renderTasks(); /* re-renders with saved task and closes sheet */
        return;
      }
      /* Collapse/expand completed */
      if (e.target.closest("#lt-tasks-done-toggle")) {
        var doneList = document.getElementById("lt-tasks-done-list");
        var arrow    = document.getElementById("lt-done-arrow");
        if (doneList) {
          var hidden = doneList.style.display === "none";
          doneList.style.display = hidden ? "" : "none";
          if (arrow) arrow.textContent = hidden ? "\u25BC" : "\u25B6";
        }
        return;
      }
      /* Tap outside sheet closes it */
      var sheet = document.getElementById("lt-tasks-sheet");
      if (sheet && sheet.style.transform === "translateY(0px)" || (sheet && sheet.style.transform === "translateY(0)")) {
        if (!e.target.closest("#lt-tasks-sheet")) {
          sheet.style.transform = "translateY(110%)";
        }
      }
    });

    /* Enter key submits from name field */
    var nameInput = document.getElementById("lt-task-name");
    if (nameInput) nameInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.keyCode === 13) {
        var submitBtn = document.getElementById("lt-task-submit");
        if (submitBtn) submitBtn.click();
      }
    });
  }

  /* ── Free-plan activity cap ────────────────────────────────────────────── */
  var LOCAL_DB_KEY = "lifetime_local_db_v1";
  var DEFAULT_ACTIVITIES_SEEDED_KEY = "lt_default_activities_seeded_v2";
  var ACTIVITY_COLORS = ["#3B82F6","#00897B","#D97706","#7C3AED","#E11D48","#BE185D","#15803D","#B91C1C"];

  /* Seed the app's common default activities on first run. Defaults remain
     available, but the Free-plan allowance applies to activities the user
     adds themselves. */
  var COMMUTE_RENAMED_KEY = "lt_commute_renamed_v1";
  function renameCommuteToTravelling() {
    if (readJson(COMMUTE_RENAMED_KEY, false)) return;
    var db = readJson(LOCAL_DB_KEY, { activities: [], blocks: [] });
    if (Array.isArray(db.activities)) {
      var changed = false;
      db.activities.forEach(function (a) {
        if (a && typeof a.name === "string" && a.name.trim().toLowerCase() === "commute") {
          a.name = "Travelling";
          changed = true;
        }
      });
      if (changed) writeJson(LOCAL_DB_KEY, db);
    }
    writeJson(COMMUTE_RENAMED_KEY, true);
  }

  function seedDefaultActivities() {
    renameCommuteToTravelling();
    /* Migration v2: remove the 3 extra auto-seeded defaults no longer in the set */
    var EXTRAS_REMOVED_KEY = "lt_extra_defaults_removed_v1";
    if (!readJson(EXTRAS_REMOVED_KEY, false)) {
      var dbMig = readJson(LOCAL_DB_KEY, { activities: [], blocks: [] });
      if (Array.isArray(dbMig.activities)) {
        var removeNames = ["travelling", "social media", "family time"];
        var before = dbMig.activities.length;
        dbMig.activities = dbMig.activities.filter(function (a) {
          return !(a.isDefault && removeNames.indexOf((a.name || "").trim().toLowerCase()) !== -1);
        });
        if (dbMig.activities.length !== before) writeJson(LOCAL_DB_KEY, dbMig);
      }
      writeJson(EXTRAS_REMOVED_KEY, true);
    }
    if (readJson(DEFAULT_ACTIVITIES_SEEDED_KEY, false)) return;
    var db = readJson(LOCAL_DB_KEY, { activities: [], blocks: [] });
    if (!Array.isArray(db.activities)) db.activities = [];
    if (!Array.isArray(db.blocks)) db.blocks = [];

    var defaults = [
      { name: "Work",         emoji: "\uD83D\uDCBC" },
      { name: "Sleep",        emoji: "\uD83D\uDE34" },
      { name: "Time Waste",   emoji: "\u23F3" },
      { name: "Exercise",     emoji: "\uD83C\uDFCB\uFE0F" },
      { name: "Eating",       emoji: "\uD83C\uDF7D\uFE0F" },
    ];

    var existingNames = {};
    db.activities.forEach(function (a) {
      existingNames[(a.name || "").trim().toLowerCase()] = true;
    });

    var nextId = Math.max(0, Math.max.apply(null, db.activities.map(function (a) { return a.id || 0; }).concat([0]))) + 1;
    var added = false;
    defaults.forEach(function (d, idx) {
      if (existingNames[d.name.toLowerCase()]) return; /* don't duplicate an activity the user already has */
      db.activities.push({
        id: nextId++,
        name: d.name,
        color: ACTIVITY_COLORS[idx % ACTIVITY_COLORS.length],
        emoji: d.emoji,
        isDefault: true,
      });
      added = true;
    });

    if (added) writeJson(LOCAL_DB_KEY, db);
    writeJson(DEFAULT_ACTIVITIES_SEEDED_KEY, true);
  }

  /* Migration: replace any activity colors that are black / near-black / grey
     with a vibrant palette color so activity names are always legible. */
  var COLOR_FIX_KEY = "lt_activity_colors_fixed_v1";
  function fixDarkActivityColors() {
    if (readJson(COLOR_FIX_KEY, false)) return;
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    if (!Array.isArray(db.activities)) { writeJson(COLOR_FIX_KEY, true); return; }
    var bright = ["#3B82F6","#00897B","#D97706","#7C3AED","#E11D48","#BE185D","#15803D","#B91C1C"];
    var changed = false;
    var nextIdx = 0;
    db.activities.forEach(function (a) {
      if (!a.color) return;
      var r = parseInt(a.color.slice(1,3), 16);
      var g = parseInt(a.color.slice(3,5), 16);
      var b = parseInt(a.color.slice(5,7), 16);
      var lum = (r * 299 + g * 587 + b * 114) / 1000;
      if (lum < 60) {
        a.color = bright[nextIdx % bright.length];
        nextIdx++;
        changed = true;
      }
    });
    if (changed) writeJson(LOCAL_DB_KEY, db);
    writeJson(COLOR_FIX_KEY, true);
  }

  /* Migration: every activity must have its OWN distinct color — two
     activities sitting on near-identical hues (the old seeds shipped two
     blues) made the Activity list, Journal and Full view disagree with
     each other once the report re-assigned one of them. Uses the same
     perceptual-distance threshold as the Full view so both agree. */
  var DISTINCT_COLORS_KEY = "lt_activity_colors_distinct_v2";
  var DISTINCT_COLORS_PAL = ["#F59E0B","#EF4444","#16A34A","#2563EB","#A855F7","#EC4899","#14B8A6","#EAB308","#F97316","#8B5CF6","#06B6D4","#84CC16","#F43F5E","#0EA5E9","#D946EF","#22C55E"];
  function fixDuplicateActivityColors() {
    if (readJson(DISTINCT_COLORS_KEY, false)) return;
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    if (!Array.isArray(db.activities)) { writeJson(DISTINCT_COLORS_KEY, true); return; }
    var used = [];
    var changed = false;
    db.activities.forEach(function (a) {
      if (!a) return;
      var rgb = fvHexToRgb(a.color);
      var ok = !!rgb;
      if (ok) {
        for (var i = 0; i < used.length; i++) {
          if (fvColorDist(rgb, used[i]) < 90) { ok = false; break; }
        }
      }
      if (!ok) {
        var orig = a.color;
        for (var j = 0; j < DISTINCT_COLORS_PAL.length; j++) {
          var prgb = fvHexToRgb(DISTINCT_COLORS_PAL[j]);
          var good = true;
          for (var k = 0; k < used.length; k++) {
            if (fvColorDist(prgb, used[k]) < 90) { good = false; break; }
          }
          if (good) { a.color = DISTINCT_COLORS_PAL[j]; rgb = prgb; break; }
        }
        if (a.color !== orig) changed = true;
        if (!rgb) rgb = fvHexToRgb(a.color) || [124, 140, 255];
      }
      used.push(rgb);
    });
    if (changed) writeJson(LOCAL_DB_KEY, db);
    writeJson(DISTINCT_COLORS_KEY, true);
  }

  function currentActivityCount() {
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    return Array.isArray(db.activities) ? db.activities.length : 0;
  }

  /* Live count of activities that actually show in the list (excludes
     soft-deleted/archived ones) — the real number to compare against
     FREE_ACTIVITY_LIMIT when enforcing the downgrade grace period. */
  function nonArchivedActivityCount() {
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    if (!Array.isArray(db.activities)) return 0;
    return db.activities.filter(function (a) { return !a.archived; }).length;
  }

  /* Returns null if no warning should show, otherwise
     { daysLeft: <1-3> } for the downgrade banner. */
  function downgradeGraceStatus() {
    if (isPro()) return null;
    var downgradeAt = readJson(DOWNGRADE_AT_KEY, null);
    if (!downgradeAt) return null;
    if (nonArchivedActivityCount() <= FREE_ACTIVITY_LIMIT) return null;
    var msLeft = ACTIVITY_GRACE_MS - (Date.now() - downgradeAt);
    if (msLeft <= 0) return null; /* about to be/just been trimmed */
    return { daysLeft: Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000))) };
  }

  /* Soft-deletes random extra activities (same as the user's own "Remove"
     action — tracked time stays in the Journal) until the count is back
     down to FREE_ACTIVITY_LIMIT. */
  function trimActivitiesToLimit() {
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    if (!Array.isArray(db.activities)) return;
    var active = db.activities.filter(function (a) { return !a.archived; });
    var toRemove = active.length - FREE_ACTIVITY_LIMIT;
    while (toRemove > 0 && active.length > 0) {
      var idx = Math.floor(Math.random() * active.length);
      active.splice(idx, 1)[0].archived = true;
      toRemove--;
    }
    writeJson(LOCAL_DB_KEY, db);
  }

  /* Called on every enhancement pass (app open, tab switches, ~1.5s tick)
     so the trim happens automatically even if the user never opens the
     Activity tab again after downgrading. */
  function enforceActivityGraceIfNeeded() {
    if (isPro()) {
      if (readJson(DOWNGRADE_AT_KEY, null)) writeJson(DOWNGRADE_AT_KEY, null);
      return;
    }
    var downgradeAt = readJson(DOWNGRADE_AT_KEY, null);
    var count = nonArchivedActivityCount();
    if (!downgradeAt) {
      /* Free account holding MORE than the limit without a downgrade event
         (limit enforcement arrived after they already went over): arm the
         same 3-day grace so the warning can count down and extras trim. */
      if (count > FREE_ACTIVITY_LIMIT) {
        downgradeAt = Date.now();
        writeJson(DOWNGRADE_AT_KEY, downgradeAt);
      } else {
        return;
      }
    }
    if (count <= FREE_ACTIVITY_LIMIT) {
      writeJson(DOWNGRADE_AT_KEY, null);
      return;
    }
    if (Date.now() - downgradeAt >= ACTIVITY_GRACE_MS) {
      trimActivitiesToLimit();
      writeJson(DOWNGRADE_AT_KEY, null);
    }
  }

  function userActivityCount() {
    /* Storage count (non-default activities only) */
    var db = readJson(LOCAL_DB_KEY, { activities: [] });
    if (!Array.isArray(db.activities)) return 0;
    return db.activities.filter(function (a) { return !a.isDefault; }).length;
  }

  function updateActivityLimitBadge() {
    /* P1+P2 REMOVED: Activity pseudo-tab no longer exists.
       Activity limit badge is now handled by React. */
  }

  document.addEventListener("click", function (e) {
    if (isPro()) return;
    var input = document.querySelector('input[placeholder="New activity..."]');
    if (!input) return;
    var addBtn = e.target.closest("button");
    if (!addBtn || addBtn.textContent.trim().indexOf("Add") !== 0) return;
    /* Only guard the Add-activity button, not other "Add" buttons elsewhere in the app */
    var wrap = input.closest("div");
    if (!wrap || !wrap.contains(addBtn)) return;
    if (nonArchivedActivityCount() >= FREE_ACTIVITY_LIMIT) {
      e.preventDefault();
      e.stopPropagation();
      showUpgradePrompt("You can't add more than " + FREE_ACTIVITY_LIMIT + " activities on the Free plan. Remove an activity or upgrade for unlimited.");
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter") return;
    if (isPro()) return;
    var input = document.querySelector('input[placeholder="New activity..."]');
    if (!input || document.activeElement !== input) return;
    if (nonArchivedActivityCount() >= FREE_ACTIVITY_LIMIT) {
      e.preventDefault();
      e.stopPropagation();
      showUpgradePrompt("You can't add more than " + FREE_ACTIVITY_LIMIT + " activities on the Free plan. Remove an activity or upgrade for unlimited.");
    }
  }, true);

  /* ── Time Value Calculator overlay ─────────────────────────────────────── */

  var _tvCalcTimer = null;

  function renderTimeValueCalc() {
    if (_tvCalcTimer) { clearInterval(_tvCalcTimer); _tvCalcTimer = null; }
    var stored = readJson(TIMEVALUE_KEY, null) || {};
    var sym = getCurrency().symbol;
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Time Value Calculator", "Set your salary and work hours to know the value of every minute.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Your income details</p>' +
          '<form data-lt-tv-form>' +
            '<div class="lt-calc-grid">' +
              field("Monthly salary (" + sym + ")", "salary", stored.salary || "", "e.g. 50000", "number") +
              field("Work hours / day", "hours", stored.hours || "8", "e.g. 8", "number") +
              field("Work days / month", "days", stored.days || "22", "e.g. 22", "number") +
            '</div>' +
            '<div class="lt-form-actions" style="gap:10px;align-items:center">' +
              (stored.perMinute ? '<button class="lt-tool-secondary" type="button" data-lt-tv-clear style="min-width:90px">Clear</button>' : '') +
              '<button class="lt-tool-primary" type="submit">Save & Calculate</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
        '<div id="lt-tv-calc-result" class="lt-tool-card' + (stored.perMinute ? '' : ' lt-empty') + '">' +
          (stored.perMinute
            ? _tvResultHTML(stored, sym)
            : 'Enter your salary and work hours above to see the value of your time.') +
        '</div>' +
        '<div id="lt-tv-live" class="lt-tool-card" style="' + (stored.perMinute ? '' : 'display:none') + '">' +
          '<p class="lt-card-title">Today\'s live countdown</p>' +
          '<div style="text-align:center;padding:10px 0 4px">' +
            '<div id="lt-tv-live-amt" style="font-size:32px;font-weight:900;color:hsl(var(--foreground))">' + (stored.perMinute ? money(_liveTimeValue(stored)) : money(0)) + '</div>' +
            '<div id="lt-tv-live-left" style="font-size:13px;color:hsl(var(--muted-foreground));margin-top:4px">' + _timeLeftToday() + '</div>' +
          '</div>' +
          '<div style="margin-top:12px">' +
            '<div style="display:flex;justify-content:space-between;font-size:12px;color:hsl(var(--muted-foreground));margin-bottom:4px">' +
              '<span>Day\'s progress</span>' +
              '<span id="lt-tv-live-pct">' + _dayProgressPct() + '%</span>' +
            '</div>' +
            '<div style="width:100%;height:8px;background:hsl(var(--secondary));border-radius:4px;overflow:hidden">' +
              '<div id="lt-tv-live-bar" style="width:' + _dayProgressPct() + '%;height:100%;background:#111114;border-radius:4px;transition:width 1s linear"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    /* Clear handler — wipe the saved config so they can set it up again. */
    var clearBtn = activeOverlay.querySelector("[data-lt-tv-clear]");
    if (clearBtn) clearBtn.addEventListener("click", function (e) {
      e.preventDefault();
      try { writeJson(TIMEVALUE_KEY, null); } catch (e) {}
      renderTimeValueCalc();
    });

    /* Save handler */
    var form = activeOverlay.querySelector("[data-lt-tv-form]");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var salary = Number((form.querySelector('[name="salary"]') || {}).value) || 0;
      var hours  = Number((form.querySelector('[name="hours"]') || {}).value) || 8;
      var days   = Number((form.querySelector('[name="days"]') || {}).value) || 22;
      if (!salary) { return; }
      var perMin = salary / (hours * days * 60);
      var data = { salary: salary, hours: hours, days: days, perMinute: perMin, savedAt: Date.now() };
      writeJson(TIMEVALUE_KEY, data);
      /* Update result */
      var res = document.getElementById("lt-tv-calc-result");
      if (res) { res.className = "lt-tool-card"; res.innerHTML = _tvResultHTML(data, sym); }
      /* Show live section */
      var live = document.getElementById("lt-tv-live");
      if (live) live.style.display = "";
      _tickLiveTV();
      /* (Re)start live ticker — on first save the initial setInterval
         block was skipped because stored.perMinute was falsy, so we
         must kick it off here.  On re-save just restart to pick up
         the new perMinute value. */
      if (_tvCalcTimer) { clearInterval(_tvCalcTimer); _tvCalcTimer = null; }
      _tvCalcTimer = setInterval(function () {
        try { _tickLiveTV(); } catch (e) {}
      }, 1000);
    });

    /* Live ticker */
    function _tickLiveTV() {
      var stored2 = readJson(TIMEVALUE_KEY, null);
      if (!stored2 || !stored2.perMinute) return;
      var sym2 = getCurrency().symbol;
      var amt = document.getElementById("lt-tv-live-amt");
      var left = document.getElementById("lt-tv-live-left");
      var bar = document.getElementById("lt-tv-live-bar");
      var pct = document.getElementById("lt-tv-live-pct");
      if (amt) amt.textContent = money(_liveTimeValue(stored2));
      if (left) left.textContent = _timeLeftToday();
      if (bar) bar.style.width = _dayProgressPct() + "%";
      if (pct) pct.textContent = _dayProgressPct() + "%";
    }
    if (stored.perMinute) {
      _tvCalcTimer = setInterval(function () {
        try { _tickLiveTV(); } catch (e) {}
      }, 1000);
    }
  }

  function _tvResultHTML(data, sym) {
    return '<p class="lt-card-title">Your time value</p>' +
      '<div class="lt-calc-result">' +
        '<small>Per minute</small>' +
        '<strong>' + escapeHtml(money(data.perMinute)) + '</strong>' +
      '</div>' +
      '<div class="lt-history-row"><span>Per hour</span><strong>' + escapeHtml(money(data.perMinute * 60)) + '</strong></div>' +
      '<div class="lt-history-row"><span>Per day (' + data.hours + 'h)</span><strong>' + escapeHtml(money(data.perMinute * 60 * data.hours)) + '</strong></div>' +
      '<div class="lt-history-row"><span>Per month</span><strong>' + escapeHtml(money(data.salary)) + '</strong></div>' +
      '<div class="lt-history-row"><span>Per year</span><strong>' + escapeHtml(money(data.salary * 12)) + '</strong></div>';
  }

  function _liveTimeValue(data) {
    var now = new Date();
    var secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    var remSec = 86400 - secOfDay;
    var dailyBudget = data.perMinute * 60 * data.hours;
    return Math.max(0, dailyBudget * (remSec / 86400));
  }

  function _timeLeftToday() {
    var now = new Date();
    var secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    var rem = 86400 - secOfDay;
    return Math.floor(rem / 3600) + "h " + Math.floor((rem % 3600) / 60) + "m left today";
  }

  function _dayProgressPct() {
    var now = new Date();
    var secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    return Math.round((secOfDay / 86400) * 100);
  }

  /* ── Click routing ─────────────────────────────────────────────────────── */

  document.addEventListener("click", function (e) {
    var tile = e.target.closest("[data-lifetime-tool]");
    if (!tile) return;
    e.preventDefault();
    e.stopPropagation();
    var tool = tile.getAttribute("data-lifetime-tool");
    if (tool === "timevalue") openOverlay(renderTimeValueCalc);
    if (tool === "budget" && !isPro()) { showUpgradePrompt("Budget Tracker is a premium feature. Upgrade to unlock it."); return; }
    if (tool === "budget")   openOverlay(renderBudget);
    if (tool === "emi")      openOverlay(renderEmi);
    if (tool === "compound") openOverlay(renderCompound);
    if (tool === "gram")     { gramLoadIds(function () { gramSyncRemote(function () { openOverlay(renderKnowledgeGram); }); }); return; }
    if (tool === "tasks")    openOverlay(renderTasks);
    if (tool === "routine")  openOverlay(renderRoutine);
    if (tool === "lifevalue") {
      if (!isPro()) { showUpgradePrompt("Life Value is a premium feature. Upgrade to unlock it."); return; }
      lifeValueShowCalc = false; openOverlay(renderLifeValue);
    }
    if (tool === "opp")       openOverlay(renderOpportunity);
    if (tool === "itemcost")  openOverlay(renderItemCost);
    if (tool === "prodscore") openOverlay(renderProductivityScore);
    if (tool === "focus")     openOverlay(renderFocusMode);
    if (tool === "wastebudget") openOverlay(renderWasteBudget);
    if (tool === "doomscroll")  openOverlay(renderDoomScroll);
    if (tool === "achievements") openOverlay(renderAchievements);
    if (tool === "bucketlist")   openOverlay(renderBucketList);
    if (tool === "sixjars")   openOverlay(renderSixJars);
    if (tool === "formulas")  openOverlay(renderFormulas);
  }, true);

  /* ── Upgrade prompt (shown when a free-plan user hits a gated feature) ── */
  function showUpgradePrompt(message) {
    addStyle3();
    var existing = document.getElementById("lt-upgrade-modal");
    if (existing) existing.remove();
    var modal = document.createElement("div");
    modal.id = "lt-upgrade-modal";
    modal.style.cssText = "position:fixed;inset:0;z-index:2147483648;background:rgba(16,18,35,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:24px;font-family:'Inter',sans-serif;";
    var isActivityLimit = /activities/i.test(message || "");
    modal.innerHTML =
      '<style>' +
        '@keyframes ltUpIn{from{opacity:0;transform:translateY(16px) scale(.95)}to{opacity:1;transform:none}}' +
        '#lt-upgrade-card{animation:ltUpIn .24s cubic-bezier(.2,.9,.3,1.15)}' +
        '@media (prefers-reduced-motion:reduce){#lt-upgrade-card{animation:none}}' +
      '</style>' +
      '<div id="lt-upgrade-card" style="width:100%;max-width:330px;background:#fff;border-radius:26px;padding:26px 22px 18px;text-align:center;box-shadow:0 24px 60px rgba(8,10,25,.4);position:relative;overflow:hidden">' +
        '<div style="position:absolute;inset:0 0 auto;height:130px;background:linear-gradient(180deg,' + (isActivityLimit ? 'rgba(254,226,226,.75)' : 'rgba(252,211,77,.22)') + ',rgba(255,255,255,0));pointer-events:none"></div>' +
        '<div style="position:relative;width:58px;height:58px;margin:0 auto 13px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:' + (isActivityLimit ? '#FEE2E2' : 'linear-gradient(135deg,#FCD34D,#F59E0B)') + ';box-shadow:' + (isActivityLimit ? '0 8px 18px rgba(220,38,38,.22)' : '0 10px 22px rgba(245,158,11,.4)') + '">' +
          (isActivityLimit
            ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
            : '<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z"/></svg>') +
        '</div>' +
        (isActivityLimit ? '' :
          '<div style="position:relative;display:inline-block;padding:4px 11px;border-radius:999px;background:linear-gradient(135deg,#FCD34D,#F59E0B);color:#78350F;font-size:9px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px">Minutics Pro</div>') +
        '<p style="position:relative;color:#111;font-size:17px;font-weight:900;margin:0 0 7px;letter-spacing:-.01em">' + (isActivityLimit ? "Limit reached" : "Premium feature") + '</p>' +
        '<p style="position:relative;color:#6E6A5E;font-size:13.5px;line-height:1.5;margin:0 auto 18px;max-width:252px">' + escapeHtml(message || "This is a premium feature.") + '</p>' +
        '<button id="lt-upgrade-cta" style="position:relative;width:100%;background:#111114;color:#fff;border:none;border-radius:999px;padding:14px;font-size:14.5px;font-weight:800;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:7px;box-shadow:0 10px 24px rgba(0,0,0,.25)">' +
          (isActivityLimit ? '' : '<svg width="14" height="14" viewBox="0 0 24 24" fill="#FCD34D"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z"/></svg>') +
          'View Plans</button>' +
        '<button id="lt-upgrade-close" style="position:relative;width:100%;background:transparent;color:#8A8578;border:none;padding:13px 0 2px;font-size:13.5px;font-weight:700;cursor:pointer;font-family:inherit">Not now</button>' +
      '</div>';
    /* When an overlay is active (e.g. Tasks), append inside the overlay root
       so the modal is guaranteed to paint above the overlay content —
       document.body modals can get trapped behind the overlay's z-index
       on some Android WebView renderers. */
    /* Never append into a detached overlay root — that renders nothing
       (activeOverlay can go stale if the overlay DOM was replaced). */
    document.documentElement.appendChild(modal);
    /* Ghost/double-tap guard: a rapid second tap landing right after the
       modal opened would instantly dismiss it (backdrop) or skip past it
       (CTA). Ignore every click in the first 450ms of the modal's life. */
    var openedAt = Date.now();
    function upgradeTap(e) {
      if (Date.now() - openedAt < 450) { e.stopPropagation(); e.preventDefault(); return false; }
      return true;
    }
    modal.addEventListener("click", function (e) {
      if (!upgradeTap(e)) return;
      if (e.target === modal) modal.remove();
    });
    document.getElementById("lt-upgrade-close").addEventListener("click", function (e) { if (!upgradeTap(e)) return; modal.remove(); });
    document.getElementById("lt-upgrade-cta").addEventListener("click", function (e) {
      if (!upgradeTap(e)) return;
      modal.remove();
      showPlansScreen();
    });
  }

  /* Bridge so React screens (e.g. Settings' "Premium feature" card) can open
     the exact same paywall the Life Hub tools use. */
  if (!window.__ltUpgradeBridge) {
    window.__ltUpgradeBridge = 1;
    window.addEventListener("lt:upgrade", function (e) {
      showUpgradePrompt((e && e.detail) || "This is a premium feature. Upgrade to unlock it.");
    });
  }

  /* ── Detect the app's own Start timer / Log block / Stop timer actions ──
     We never call preventDefault here, so the original app's own handler
     always runs normally — we only observe and layer our own UI on top.
     These rows are plain divs (not <button>), so we walk a few ancestor
     levels from the click looking for the smallest element whose text
     matches — not just real button/role/a tags. */

  function ancestorTextMatch(target, needle, maxDepth) {
    var cur = target, depth = 0;
    while (cur && depth < maxDepth) {
      var t = (cur.textContent || "").trim();
      /* Primary label only: the element's text must START with the needle.
         A mere indexOf match let wrapper rows like "Cancel" + "Log block"
         (or a sheet backdrop whose subtree merely contains the label) fire
         the category prompt when the user tapped back/cancel. */
      if (t.indexOf(needle) === 0 && t.length <= needle.length + 90) return cur;
      cur = cur.parentElement;
      depth++;
    }
    return null;
  }

  /* The native action-sheet component renders a description paragraph even
     when its description prop is empty. On some WebView renders that empty
     paragraph collapses completely, making the same action look different
     depending on how the sheet was opened. Keep the four activity actions
     consistent without changing the native click behavior. */
  function ensureActivityActionDescriptions() {
    var descriptions = {
      "Start timer now": "Live timer from right now",
      "Log a time block": "Set a start and end time manually",
      "Stop timer": "Stop the active timer",
      "Edit time": "Adjust start or end time"
    };
    Array.prototype.slice.call(document.querySelectorAll("button")).forEach(function (button) {
      var paragraphs = Array.prototype.slice.call(button.querySelectorAll("p"));
      var labelNode = paragraphs[0];
      if (!labelNode) return;
      var label = (labelNode.textContent || "").trim();
      if (!descriptions[label]) return;
      var descriptionNode = paragraphs[1];
      if (!descriptionNode) {
        descriptionNode = document.createElement("p");
        descriptionNode.className = "text-xs text-muted-foreground mt-0.5";
        labelNode.parentElement.appendChild(descriptionNode);
      }
      if (!(descriptionNode.textContent || "").trim()) {
        descriptionNode.textContent = descriptions[label];
      }
    });
  }

  /* Helper: returns true only when the matched ancestor element is actually
     visible and within the main content area (not a nav button or hidden
     element) — prevents the category modal from randomly firing when the
     user taps nav tabs or other off-content areas. */
  function isVisibleContentElement(el) {
    if (!el) return false;
    /* Must be in the DOM and visible (offsetParent is null for display:none
       elements and their descendants). */
    if (el.offsetParent === null && el !== document.body) return false;
    /* Must not be inside a nav element — nav tab taps should never open
       the category modal even if the ancestor text search reaches that far. */
    if (el.closest && el.closest("nav, [data-lt-bottom-nav]")) return false;
    return true;
  }

  document.addEventListener("click", function (e) {
    var startMatch = ancestorTextMatch(e.target, "Start timer now", 7);
    if (startMatch && isVisibleContentElement(startMatch)) {
      if (suppressTimerGate) {
        /* This is our own synthetic re-click, fired after Save below, to
           actually let the real "start timer" action through. Let it run
           normally exactly once instead of gating it again. */
        suppressTimerGate = false;
        return;
      }
      /* Pause the original click only long enough to show the optional tag
         picker. The activity is started immediately, so closing the picker
         can never prevent or restart the timer. */
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (catModalRoot) return; /* already open — don't double-fire */
      var realStartBtn = startMatch;
      var timerActivityName = getPickerActivityName(e.target);
      var timerStartedForPrompt = false;
      function startTimerAfterOptionalTag() {
        if (timerStartedForPrompt) return;
        timerStartedForPrompt = true;
        /* Do NOT write RUNNING_TIMER_KEY here — the real start does that.
           Writing it first made a cancelled/blocked start look like a live
           activity, which caused the fake "add" notifications. */
        suppressTimerGate = true;
        realStartBtn.click();
        /* Energy nudge only for a REAL running activity, never on a tap that
           was blocked by the budget gate. */
        setTimeout(function () {
          try { if (getNativeRunningBlock()) showProductivityToast(); } catch (e) {}
        }, 700);
      }
      /* Ask for the optional category at start. The timer starts whether the
         user saves a tag, taps X, or leaves the picker open and backgrounds
         the app. */
      openCategoryModal(0, timerActivityName, {
        showDuration: false,
        onSave: function (result) {
          result.activityName = timerActivityName;
          writeJson(PENDING_TIMER_CAT_KEY, result.category ? result : null);
          startTimerAfterOptionalTag();
        },
        onCancel: function () {
          writeJson(PENDING_TIMER_CAT_KEY, null);
          startTimerAfterOptionalTag();
        }
      });
      return;
    }
    var logBlockMatch = ancestorTextMatch(e.target, "Log a time block", 7);
    if (logBlockMatch && isVisibleContentElement(logBlockMatch)) {
      /* Just remember which activity this is for. Category is now asked
         AFTER the block is actually logged (see "Log block" below), once
         the duration is known — not up front before any time is picked. */
      pendingBlockActivityName = getPickerActivityName(e.target);
      return;
    }
    var saveBlockMatch = ancestorTextMatch(e.target, "Log block", 7);
    if (saveBlockMatch && isVisibleContentElement(saveBlockMatch)) {
      /* Saving the manual time block. getTimeBlockMinutesFromDom() must
         run BEFORE the setTimeout below, since the native form (and its
         Start/End time inputs) may already be closing by the time the
         timeout fires. Category is asked here, now that the duration is
         known, instead of before the times were even picked. */
      var mins = getTimeBlockMinutesFromDom();
      var activityNameForBlock = pendingBlockActivityName;
      pendingBlockActivityName = "";
      setTimeout(function () {
        if (!mins || mins <= 0) {
          /* Don't silently log a 0-minute entry — that's how "Social
             Media 0 min" entries were showing up with nothing counted
             toward wasted time. Tell the user instead. */
          showSimpleToast("Time block not counted", "Couldn't read a valid start & end time, so this block wasn't added to Life Value. Try logging it again.");
          return;
        }
        if (catModalRoot) return; /* already open — don't double-fire */
        openCategoryModal(mins, activityNameForBlock, {
          showDuration: false,
          onSave: function (result) {
            logCategoryEntry(result.category, result.label, mins, result.reason);
            /* No productivity toast for time blocks — the user logged
               past time, so we don't know if they're working right now. */
          }
        });
      }, 350);
      return;
    }
    /* Stop timer is intentionally NOT matched by click text here — on this
       app it can be triggered by an icon-only control with no matching
       text, which made click detection miss it. See pollRunningTimer()
       below, which detects a stop by watching the running mm:ss counter
       disappear from the screen instead — works regardless of how the
       user triggers it. */
  }, true);

  /* ── Journal "Full view" \u2014 per-day donut chart + shareable card ─────────── */

  var FV_DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;

  function fvGetProfile() {
    try {
      var raw = localStorage.getItem("lifetime_profile");
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }

  /* Finds every day-row button in the Journal list (each contains a span
     with the dd/mm/yyyy date text) that we haven't already decorated. */
  function fvFindDateRows() {
    var spans = document.querySelectorAll("button span");
    var rows = [];
    for (var i = 0; i < spans.length; i++) {
      var txt = (spans[i].textContent || "").trim();
      if (!FV_DATE_RE.test(txt)) continue;
      var btn = spans[i].closest("button");
      if (!btn || btn.hasAttribute("data-lt-fv-injected")) continue;
      rows.push({ button: btn, dateText: txt });
    }
    return rows;
  }

  /* The Journal's day detail carries no emoji, but the app persists a
     name→emoji map when the Activity screen renders — use it so the Full
     View rows can show the same emoji circles. */
  function fvEmojiFor(name) {
    try {
      var map = JSON.parse(localStorage.getItem("lt_activity_emoji_map_v1") || "{}");
      var em = map && map[name];
      return typeof em === "string" ? em : "";
    } catch (e) { return ""; }
  }

  /* ── Full view data — read from the STORE, never scraped from the DOM ───
     The old path clicked the journal row open behind the overlay, polled the
     expanded markup for per-activity headers, then restored the row. That
     chain had many ways to silently produce NOTHING — the report then sat on
     the empty state ("No activity tagged on this day yet" / 0 min) no
     matter what the day actually contained. The journal renders from this
     same store, so the report now computes the day's totals from it
     directly: instant (fills on the same frame the overlay opens — no
     empty-state flash, no 340ms scrape delay, no row expand/restore round
     trip) and immune to markup changes. */
  function fvActivitiesForDate(dateText) {
    try {
      var m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(String(dateText || ""));
      if (!m) return [];
      var dayStart = new Date(+m[3], +m[2] - 1, +m[1], 0, 0, 0, 0).getTime();
      var dayEnd = new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59, 999).getTime();
      var store = getStore();
      var acts = store.activities || [];
      var byId = {};
      var order = [];
      (store.blocks || []).forEach(function (b) {
        if (!b || !b.startTime || !b.activityId) return;
        var s = new Date(b.startTime).getTime();
        if (!s || s < dayStart || s > dayEnd) return; /* journal groups by START day */
        var e = b.endTime ? new Date(b.endTime).getTime() : Date.now();
        if (!(e > s)) return;
        if (!byId[b.activityId]) {
          var a = null;
          for (var i = 0; i < acts.length; i++) {
            if (acts[i] && acts[i].id === b.activityId) { a = acts[i]; break; }
          }
          byId[b.activityId] = {
            name: (a && a.name) || "Activity",
            color: (a && a.color) || "#7c8cff",
            minutes: 0,
            emoji: fvEmojiFor((a && a.name) || "")
          };
          order.push(b.activityId);
        }
        byId[b.activityId].minutes += Math.round((e - s) / 60000);
      });
      return order
        .map(function (id) { return byId[id]; })
        .filter(function (a) { return a.minutes > 0; })
        .sort(function (x, y) { return y.minutes - x.minutes; });
    } catch (e) {
      return [];
    }
  }

  /* ── Drawing the shareable "visiting card" sized donut graphic ──────────── */

  function fvDrawCard(dateText, activities, sharerName) {
    var W = 1200, H = 686; /* ~ visiting-card aspect ratio */
    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext("2d");

    /* Background — warm cream (same family as the app background), so the
       card never looks grey or dark. */
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#FDFBF7");
    grad.addColorStop(1, "#F5EFE1");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    /* Faint decorative indigo ring, top-right */
    ctx.beginPath();
    ctx.arc(W - 60, 60, 220, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(55,48,163,0.06)";
    ctx.lineWidth = 40;
    ctx.stroke();

    /* Brand — top-left (deep indigo on cream) */
    ctx.fillStyle = "#1E1B4B";
    ctx.font = "800 40px Inter, Arial, sans-serif";
    ctx.textBaseline = "top";
    ctx.fillText("Minutics", 48, 44);
    ctx.fillStyle = "rgba(55,48,163,0.6)";
    ctx.font = "600 18px Inter, Arial, sans-serif";
    ctx.fillText(dateText, 48, 94);

    var total = activities.reduce(function (s, a) { return s + a.minutes; }, 0);

    /* Donut chart */
    var cx = 330, cy = 400, rOuter = 190, rInner = 118;
    if (total > 0 && activities.length) {
      var start = -Math.PI / 2;
      activities.forEach(function (a) {
        var frac = a.minutes / total;
        var end = start + frac * Math.PI * 2;
        /* Radial gap between wedges — mirrors the donut's conic slivers. */
        var g = activities.length > 1 ? Math.min(0.02, frac * Math.PI * 2 * 0.16) : 0;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rOuter, start + g / 2, end - g / 2);
        ctx.closePath();
        ctx.fillStyle = a.color;
        ctx.fill();
        start = end;
      });
      ctx.beginPath();
      ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(55,48,163,0.08)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }

    /* Center label \u2014 total tracked time */
    var totalH = Math.floor(total / 60), totalM = Math.round(total % 60);
    var centerLabel = total > 0 ? (totalH > 0 ? (totalH + "h " + totalM + " min") : (totalM + " min")) : "No data";
    ctx.fillStyle = "#1E1B4B";
    ctx.textAlign = "center";
    ctx.font = "800 36px Inter, Arial, sans-serif";
    ctx.fillText(centerLabel, cx, cy - 20);
    ctx.fillStyle = "rgba(55,48,163,0.55)";
    ctx.font = "600 14px Inter, Arial, sans-serif";
    ctx.fillText("TRACKED", cx, cy + 22);
    ctx.textAlign = "left";

    /* Legend \u2014 right side */
    var lx = 610, ly = 190, lineH = 44;
    var shown = activities.slice(0, 8);
    shown.forEach(function (a, i) {
      var y = ly + i * lineH;
      ctx.beginPath();
      ctx.arc(lx + 8, y + 10, 8, 0, Math.PI * 2);
      ctx.fillStyle = a.color;
      ctx.fill();
      ctx.fillStyle = "#1F1B36";
      ctx.font = "700 20px Inter, Arial, sans-serif";
      var name = a.name.length > 20 ? a.name.slice(0, 19) + "\u2026" : a.name;
      ctx.fillText(name, lx + 26, y);
      ctx.fillStyle = "rgba(55,48,163,0.62)";
      ctx.font = "600 16px Inter, Arial, sans-serif";
      var mh = Math.floor(a.minutes / 60), mm2 = Math.round(a.minutes % 60);
      var durLabel = mh > 0 ? (mh + "h " + mm2 + " min") : (mm2 + " min") + (total ? "  \u00b7  " + Math.round(a.minutes / total * 100) + "%" : "");
      ctx.fillText(mh > 0 ? (mh + "h " + mm2 + " min  \u00b7  " + Math.round(a.minutes / total * 100) + "%") : durLabel, lx + 26, y + 22);
    });
    if (!shown.length) {
      ctx.fillStyle = "rgba(55,48,163,0.5)";
      ctx.font = "600 18px Inter, Arial, sans-serif";
      ctx.fillText("No activity tagged on this day.", lx, ly + 10);
    }

    /* Footer — sharer's name + tagline (deep indigo, never grey) */
    ctx.fillStyle = "rgba(30,27,75,0.85)";
    ctx.font = "700 20px Inter, Arial, sans-serif";
    ctx.fillText("Shared by " + (sharerName || "a Minutics user"), 48, H - 66);
    ctx.fillStyle = "rgba(55,48,163,0.45)";
    ctx.font = "600 14px Inter, Arial, sans-serif";
    ctx.fillText("Make every minute count \u2014 Minutics", 48, H - 38);

    /* Website — bottom-right, drawn straight into the card pixels so every
       saved/shared copy of the daily report carries the official domain
       (the text is part of the image, not a DOM overlay). */
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(30,27,75,0.7)";
    ctx.font = "700 16px Inter, Arial, sans-serif";
    ctx.fillText("minutics.com", W - 48, H - 38);
    ctx.textAlign = "left";

    return canvas;
  }

  function fvFormatMinutes(mins) {
    var h = Math.floor(mins / 60), m = Math.round(mins % 60);
    return h > 0 ? (h + "h " + m + " min") : (m + " min");
  }

  function fvConicGradient(activities, total) {
    if (!total || !activities.length) return "conic-gradient(rgba(55,48,163,.10) 0 100%)";
    var acc = 0, stops = [];
    activities.forEach(function (a, i) {
      var startPct = (acc / total) * 100;
      acc += a.minutes;
      var endPct = (acc / total) * 100;
      var pctLen = endPct - startPct;
      /* Thin sliver of the card background between slices so two similar
         hues can never read as one merged wedge (scaled down for tiny
         slices so a 1-minute activity keeps most of its arc). */
      var g = activities.length > 1 ? Math.min(0.7, pctLen * 0.35) : 0;
      var last = i === activities.length - 1;
      var solidEnd = last ? endPct : Math.max(startPct, endPct - g);
      stops.push(a.color + " " + startPct.toFixed(2) + "% " + solidEnd.toFixed(2) + "%");
      if (!last && solidEnd < endPct) stops.push("#FFFFFF " + solidEnd.toFixed(2) + "% " + endPct.toFixed(2) + "%");
    });
    return "conic-gradient(" + stops.join(",") + ")";
  }

  /* ── Distinct display colors per activity ────────────────────────────────
     Activities often share near-identical palette colors (two blues), which
     made adjacent donut slices, legend dots and share-card wedges read as ONE
     merged slice. Keep each activity's own color when it is visibly distinct
     from the ones already used that day; otherwise reassign the next visibly
     different palette color. The whole report consumes this single fixed
     array, so donut, legend, summary and share card always agree. */
  var FV_PALETTE = ["#F59E0B", "#EF4444", "#16A34A", "#2563EB", "#A855F7", "#EC4899", "#14B8A6", "#EAB308", "#F97316", "#8B5CF6", "#06B6D4", "#84CC16", "#F43F5E", "#0EA5E9", "#D946EF", "#22C55E"];

  function fvHexToRgb(c) {
    c = String(c || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(c)) return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)];
    if (/^#[0-9a-f]{3}$/i.test(c)) return [parseInt(c[1] + c[1], 16), parseInt(c[2] + c[2], 16), parseInt(c[3] + c[3], 16)];
    var m = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
    return null;
  }

  function fvColorDist(a, b) {
    if (!a || !b) return 0;
    return Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2));
  }

  function fvDistinctColors(acts) {
    if (!acts || !acts.length) return acts;
    var out = acts.map(function (a) {
      return { name: a.name, minutes: a.minutes, color: String(a.color || "").trim() || "#7c8cff", emoji: a.emoji || "" };
    });
    /* Every activity keeps its OWN color here — the Activity list and the
       Journal both show activity.color, so re-assigning a palette color in
       the report only ever made the three views disagree (Work read blue
       everywhere except Full view). A boot-time migration keeps the stored
       colors mutually distinct, so no substitution is needed; only an
       unreadable color falls back to the palette. */
    var used = [];
    out.forEach(function (a) {
      var rgb = fvHexToRgb(a.color);
      if (!rgb) {
        for (var j = 0; j < FV_PALETTE.length; j++) {
          var prgb = fvHexToRgb(FV_PALETTE[j]);
          var good = true;
          for (var k = 0; k < used.length; k++) { if (fvColorDist(prgb, used[k]) < 90) { good = false; break; } }
          if (good) { a.color = FV_PALETTE[j]; rgb = prgb; break; }
        }
        if (!rgb) rgb = [124, 140, 255];
      }
      used.push(rgb);
    });
    return out;
  }

  /* Closes a full-view overlay with the same slide animation the open
     plays, but backwards (like leaving a tab). */
  function fvCloseOverlay(el) {
    if (!el || el.getAttribute("data-lt-fv-closing")) return;
    el.setAttribute("data-lt-fv-closing", "1");
    el.classList.add("lt-fv-out");
    setTimeout(function () { if (el.parentNode) el.remove(); }, 250);
  }

  /* Full View is an OVERLAY, not a route — but the Android back button and
     the on-screen ← must both work ("the back button doesn't work" bug).
     Each open pushes a history entry; back/close pops it, and the popstate
     handler below closes the top-most fv overlay. Depth counting keeps a
     report+share stack honest; if history is unavailable the close runs
     directly. */
  var _fvPushes = 0;
  function fvPushHistory() {
    try { history.pushState({ ltFv: 1 }, ""); _fvPushes++; return true; } catch (e) { return false; }
  }
  function fvBackFlow() {
    if (_fvPushes > 0) { _fvPushes--; try { history.back(); } catch (e) {} return; }
    var share = document.getElementById("lt-fv-share-overlay");
    var report = document.getElementById("lt-fv-report-overlay");
    fvCloseOverlay(share || report);
  }
  function fvHandleBack() {
    if (!document.getElementById("lt-fv-share-overlay") && !document.getElementById("lt-fv-report-overlay")) return false;
    fvBackFlow();
    return true;
  }

  /* Stage 1: the report tab — donut + per-activity bars + summary, with a
     "Share" button that leads to the shareable visiting-card image. */
  

  /* Opens the report overlay INSTANTLY (empty-state layout — no skeleton)
     and returns a fillOnce(activities) function. The caller scrapes the
     journal day BEHIND the overlay after its slide has covered the screen,
     then fills — the open is always immediate, data lands a beat later. */
  function fvOpenReportModal(dateText, activities) {
    var pendingActivities = Array.isArray(activities) ? activities : null;
    /* A previous report may still be in the DOM mid-close-animation — two
       overlays would share the fill target's id and the VISIBLE one would
       never fill. Never stack reports. */
    var staleReport = document.getElementById("lt-fv-report-overlay");
    if (staleReport && staleReport.parentNode) staleReport.parentNode.removeChild(staleReport);
    var overlay = document.createElement("div");
    overlay.id = "lt-fv-report-overlay";
    var emptyHtml =
      '<div class="lt-fv-report-card">' +
        '<div class="lt-fv-donut" style="background:conic-gradient(#e5e7eb 0%, #e5e7eb 100%)">' +
          '<div class="lt-fv-donut-hole"><strong>0 min</strong><span>TRACKED</span></div>' +
        '</div>' +
        '<div class="lt-empty">No activity tagged on this day yet.</div>' +
      '</div>' +
      '<div class="lt-fv-report-card">' +
        '<p class="lt-fv-sec-title">Summary</p>' +
        '<div class="lt-fv-row" style="margin-bottom:10px"><span class="lt-fv-row-left">Total tracked</span><span class="lt-fv-pill">0 min</span></div>' +
        '<div class="lt-fv-row"><span class="lt-fv-row-left">Categories used</span><span class="lt-fv-pill">0</span></div>' +
      '</div>';
    overlay.innerHTML =
      '<div class="lt-fv-modal-head">' +
        '<button class="lt-fv-back" id="lt-fv-report-close" aria-label="Back"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
        '<div><h3>Full view</h3><p>' + escapeHtml(dateText) + '</p></div>' +
      '</div>' +
      '<div id="lt-fv-report-body">' +
        (pendingActivities !== null ? '' : emptyHtml) +
      '</div>';
    document.body.appendChild(overlay);
    fvPushHistory();

    overlay.addEventListener("click", function (e) {
      /* closest(): the tap can land on the ← glyph itself — id checks on
         e.target alone is exactly why the arrow "didn't work". */
      var t = e.target;
      if (t && t.closest && t.closest("#lt-fv-report-close")) { fvBackFlow(); return; }
      if (t && t.closest && t.closest("#lt-fv-report-share-btn") && pendingActivities) {
        fvOpenShareCard(dateText, pendingActivities);
      }
    });

    var fill = function (raw) {
      var acts = fvDistinctColors(raw || []);
      pendingActivities = acts;
      var total = acts.reduce(function (s, a) { return s + a.minutes; }, 0);
      var topActivity = acts.length ? acts[0] : null;
      var rowsHtml = acts.length
        ? '<p class="lt-fv-sec-title">By activity</p>' + acts.map(function (a) {
            var pct = total ? Math.round((a.minutes / total) * 100) : 0;
            var lead = a.emoji
              ? '<span class="lt-fv-emo" style="background:' + a.color + '22">' + escapeHtml(a.emoji) + '</span>'
              : '<span class="lt-fv-dot" style="background:' + a.color + '"></span>';
            return (
              '<div style="margin-bottom:12px">' +
                '<div class="lt-fv-row">' +
                  '<span class="lt-fv-row-left">' + lead + escapeHtml(a.name) + '</span>' +
                  '<span class="lt-fv-pill">' + fvFormatMinutes(a.minutes) + ' \u00b7 ' + pct + '%</span>' +
                '</div>' +
                '<div class="lt-fv-bar"><i style="width:' + pct + '%;background:' + a.color + '"></i></div>' +
              '</div>'
            );
          }).join("")
        : '<div class="lt-empty">No activity tagged on this day yet.</div>';
      /* Scoped to THIS overlay — a global getElementById could hand back a
         different (closing) report's body and fill would land off-screen. */
      var body = overlay.querySelector("#lt-fv-report-body");
      if (!body) return;
      body.innerHTML =
        '<div class="lt-fv-report-card">' +
          '<div class="lt-fv-donut" style="background:' + fvConicGradient(acts, total) + '">' +
            '<div class="lt-fv-donut-hole"><strong>' + fvFormatMinutes(total) + '</strong><span>TRACKED</span></div>' +
          '</div>' +
          rowsHtml +
        '</div>' +
        '<div class="lt-fv-report-card">' +
          '<p class="lt-fv-sec-title">Summary</p>' +
          '<div class="lt-fv-row" style="margin-bottom:10px"><span class="lt-fv-row-left">Total tracked</span><span class="lt-fv-row-right">' + fvFormatMinutes(total) + '</span></div>' +
          '<div class="lt-fv-row" style="margin-bottom:10px"><span class="lt-fv-row-left">Categories used</span><span class="lt-fv-row-right">' + acts.length + '</span></div>' +
          '<div class="lt-fv-row"><span class="lt-fv-row-left">Top category</span><span class="lt-fv-row-right">' + (topActivity ? '<span style="display:inline-flex;align-items:center;gap:5px"><span class="lt-fv-dot" style="background:' + topActivity.color + '"></span>' + escapeHtml(topActivity.name) + ' \u00b7 ' + fvFormatMinutes(topActivity.minutes) + '</span>' : "0") + '</span></div>' +
        '</div>' +
        '<div class="lt-fv-modal-actions">' +
          '<button id="lt-fv-report-share-btn">Share</button>' +
        '</div>';
    };
    /* Fill exactly once, and never let the skeleton outlive it: whatever
       happens to the scrape behind the overlay (row detached, React error,
       slow expansion), a watchdog fills a safe empty report within 3.5s. */
    var didFill = false;
    var fillOnce = function (raw) {
      if (didFill) return;
      didFill = true;
      try { fill(raw); } catch (e) {
        var fb = overlay.querySelector("#lt-fv-report-body");
        if (fb) fb.innerHTML = '<div class="lt-empty">Couldn\u2019t load this report \u2014 go back and try again.</div>';
      }
    };
    setTimeout(function () { if (!didFill) fillOnce([]); }, 3500);
    if (pendingActivities !== null) fillOnce(pendingActivities);
    return fillOnce;
  }

  /* Stage 2: builds the visiting-card-shaped image and offers Share/Save
     (plus native long-press share/save on the <img> itself as a fallback). */
  function fvOpenShareCard(dateText, activities) {
    var profile = fvGetProfile();
    var sharerName = profile && profile.name ? profile.name : "";

    var overlay = document.createElement("div");
    overlay.id = "lt-fv-share-overlay";
    overlay.innerHTML =
      '<div class="lt-fv-modal-head">' +
        '<button class="lt-fv-back" id="lt-fv-share-close" aria-label="Back"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
        '<div><h3>Share</h3><p>' + escapeHtml(dateText) + '</p></div>' +
      '</div>' +
      '<div class="lt-fv-card-wrap" id="lt-fv-card-wrap"><div class="lt-fv-loading">Building your day\u2019s graphic\u2026</div></div>' +
      '<div class="lt-fv-modal-actions" id="lt-fv-actions" style="display:none">' +
        '<button id="lt-fv-share-btn">Share</button>' +
        '<button id="lt-fv-save-btn">Save image</button>' +
      '</div>' +
      '<p class="lt-fv-hint">Tip: tap \u201cSave image\u201d to keep it in your photo gallery, or \u201cShare\u201d to post it to WhatsApp, Instagram, or anywhere else.</p>';
    document.body.appendChild(overlay);
    fvPushHistory();

    overlay.addEventListener("click", function (e) {
      /* Only the back button closes — content taps do nothing. */
      var t = e.target;
      if (t && t.closest && t.closest("#lt-fv-share-close")) { fvBackFlow(); }
    });

    var canvas = fvDrawCard(dateText, activities, sharerName);
    var dataUrl = canvas.toDataURL("image/png");

    var wrap = document.getElementById("lt-fv-card-wrap");
    if (wrap) wrap.innerHTML = '<img src="' + dataUrl + '" alt="Minutics \u2014 ' + escapeHtml(dateText) + '">';
    var actions = document.getElementById("lt-fv-actions");
    if (actions) actions.style.display = "flex";

    var shareBtn = document.getElementById("lt-fv-share-btn");
    if (shareBtn) shareBtn.addEventListener("click", function () {
      /* Native share with image + caption together in one sheet. */
      try {
        var nb = window.AndroidBridge;
        if (nb && typeof nb.shareImageWithText === "function") {
          nb.shareImageWithText(dataUrl, "My day, tracked with Minutics. https://minutics.com");
          return;
        }
      } catch (e) {}
      if (nativeShareImage("")) return;
      if (navigator.share) {
        blobToFile(dataUrl, "minutics-share.png", function (file) {
          if (file && navigator.canShare && navigator.canShare({ files: [file] }))
            navigator.share({ files: [file], title: "Minutics", text: "My day, tracked with Minutics." }).catch(function () {});
          else navigator.share({ title: "Minutics", text: "My day, tracked with Minutics." }).catch(function () {});
        });
        return;
      }
      openShareSheet(dataUrl, "My day, tracked with Minutics. https://minutics.com");
    });

    var saveBtn = document.getElementById("lt-fv-save-btn");
    if (saveBtn) saveBtn.addEventListener("click", function () {
      ltSaveImage(dataUrl, "minutics-" + dateText.replace(/\//g, "-") + ".png");
    });
  }

  function injectJournalFullView() {
    var pathCheck = location.pathname + location.hash;
    if (pathCheck.indexOf("journal") === -1) {
      /* Also allow a live peek copy of the Journal (hold-slide preview). */
      try {
        var _pv = document.querySelector("[data-lt-peek]");
        if (!_pv || (_pv.getAttribute("data-lt-peek") || "").indexOf("journal") === -1) return;
      } catch (e) { return; }
    }
    var rows = fvFindDateRows();
    var limit = isPro() ? proJournalDays() : FREE_JOURNAL_DAYS;
    rows.forEach(function (row, idx) {
      if (idx >= limit) {
        row.button.style.display = "none";
        return;
      } else if (row.button.style.display === "none") {
        row.button.style.display = "";
      }
      if (row.button.getAttribute("data-lt-fv-injected") === "1") return;
      row.button.setAttribute("data-lt-fv-injected", "1");
      /* Anchored to the row's RIGHT side (between the duration and the
         expand arrow) — NOT next to the date. It used to sit right after
         the date text, dead-center of the row, so simply tapping a journal
         date to open/close it hit the pill and flashed the dark Full view
         report. Date and center taps now only expand/collapse the day. */
      var dateSpan = Array.prototype.slice.call(row.button.querySelectorAll("span"))
        .filter(function (s) { return (s.textContent || "").trim() === row.dateText; })[0];
      var rightGroup = row.button.querySelector(":scope > div:last-child");
      var host = rightGroup || (dateSpan && dateSpan.parentElement) || row.button;
      var btn = document.createElement("span");
      btn.className = "lt-fv-btn";
      btn.setAttribute("role", "button");
      btn.textContent = "Full view";
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        var dateText = row.dateText;
        /* The day's activities come straight from the data store (see
           fvActivitiesForDate) — no DOM scrape, no delayed fill: the report
           opens FULLY POPULATED on the same frame. The old expand/scrape/
           restore round-trip behind the overlay was fragile: when its poll
           found nothing it silently reported "No activity tagged on this
           day yet" / 0 min even though the day had hours of data. */
        fvOpenReportModal(dateText, fvActivitiesForDate(dateText));
      });
      if (rightGroup && rightGroup.lastElementChild) host.insertBefore(btn, rightGroup.lastElementChild);
      else if (dateSpan && dateSpan.nextSibling) host.insertBefore(btn, dateSpan.nextSibling);
      else host.appendChild(btn);
    });
    /* Journal Pro-lock notice removed — journal history is no longer gated in-UI. */
  }

  /* ── Boot ──────────────────────────────────────────────────────────────── */

  var lastRunningTimerLabel = null;

  function findRunningTimerLabel() {
    /* Looks for the live mm:ss counter next to a running activity (e.g. the
       "00:28" shown beside the Edit button on the Work row). Requires an
       "Edit" label nearby to avoid matching unrelated clock-looking text. */
    var candidates = document.querySelectorAll("span,div,p,strong,b");
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.children.length !== 0) continue;
      var t = el.textContent.trim();
      if (!/^\d{1,2}:\d{2}$/.test(t)) continue;
      var cur = el, depth = 0, ok = false;
      while (cur && depth < 4) {
        if ((cur.textContent || "").indexOf("Edit") !== -1) { ok = true; break; }
        cur = cur.parentElement;
        depth++;
      }
      if (ok) return t;
    }
    return null;
  }

  /* The React screen is briefly unmounted during tab changes, so DOM text is
     not a reliable source of truth for whether an activity is running.
     The original app already persists its blocks locally; use that same state
     for start/stop detection and for the stop shortcut. */
  function getNativeRunningBlock() {
    try {
      var db = JSON.parse(localStorage.getItem(NATIVE_DB_KEY) || "null");
      var blocks = db && Array.isArray(db.blocks) ? db.blocks : [];
      return blocks.filter(function (b) { return b && !b.endTime; })[0] || null;
    } catch (_) {
      return null;
    }
  }

  function pollRunningTimer() {
    var runningBlock = getNativeRunningBlock();
    var label = findRunningTimerLabel();
    if (runningBlock) {
      var nativeStartedAt = new Date(runningBlock.startTime).getTime();
      if (nativeStartedAt > 0 && Number(readJson(RUNNING_TIMER_KEY, 0)) !== nativeStartedAt) {
        writeJson(RUNNING_TIMER_KEY, nativeStartedAt);
      }
    } else if (Number(readJson(RUNNING_TIMER_KEY, 0)) > 0) {
      /* The native block ended. This works even when the user stopped from
         another tab, the notification, or after returning from a tab switch. */
      var startedAt = Number(readJson(RUNNING_TIMER_KEY, 0));
      var elapsed = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 60000)) : 0;
      writeJson(RUNNING_TIMER_KEY, 0);
      var pendingTimerCat = readJson(PENDING_TIMER_CAT_KEY, null);
      if (pendingTimerCat && pendingTimerCat.category) {
        logCategoryEntry(pendingTimerCat.category, pendingTimerCat.label, elapsed, pendingTimerCat.reason);
      }
      /* Blank/closed tag is intentionally discarded without opening a modal. */
      writeJson(PENDING_TIMER_CAT_KEY, null);
    }
    lastRunningTimerLabel = label;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 1 — Persistent top status bar
     Always visible at the top of every tab. Shows "No activity running"
     when idle, or the running activity + elapsed time + Stop when active.
     Replaces the old bottom slide-up banner, which used to appear/disappear
     depending on which tab you were on.
  ══════════════════════════════════════════════════════════════════════════ */

  /* P10 REMOVED: upsertRunningBanner, _statusBarTimer — the running timer
     banner is now handled by React (LTTimerPanel running indicator). */

  /* ── Real OS notification for the running activity (web build) ──────────
     The in-app top bar above only exists while this tab is open and
     visible. On web that's not a real "running activity" notification the
     way the Android build has one — switch tabs or minimize the browser
     and it's just gone. This mirrors it with an actual system Notification
     that updates once a minute while the tab is hidden, and clears itself
     the moment the tab is focused again or the activity is stopped, using
     a fixed tag so it replaces in place instead of stacking duplicates. */
  var _runningSystemNotification = null;
  var _lastRunningNotifyMinute = -1;

  function closeRunningSystemNotification() {
    if (_runningSystemNotification) {
      try { _runningSystemNotification.close(); } catch (e) {}
      _runningSystemNotification = null;
    }
    _lastRunningNotifyMinute = -1;
  }

  function maybeNotifyRunningActivity() {
    if (typeof window === "undefined" || !("Notification" in window) || window.Notification.permission !== "granted") return;
    if (document.visibilityState === "visible") { closeRunningSystemNotification(); return; }

    var nativeRunning = getNativeRunningBlock();
    var startedAt = Number(readJson(RUNNING_TIMER_KEY, 0));
    var timerIsRunning = !!nativeRunning || startedAt > 0;
    if (!timerIsRunning) { closeRunningSystemNotification(); return; }

    var elapsedMin = startedAt ? Math.floor((Date.now() - startedAt) / 60000) : 0;
    if (elapsedMin === _lastRunningNotifyMinute) return; /* already showing this minute's version */
    _lastRunningNotifyMinute = elapsedMin;

    var pending = readJson(PENDING_TIMER_CAT_KEY, null);
    var activityName = (pending && (pending.activityName || pending.label || pending.category)) || "an activity";
    var timeStr = elapsedMin < 1 ? "just started" : (elapsedMin + " min elapsed");

    try {
      _runningSystemNotification = new window.Notification("Tracking " + activityName, {
        body: timeStr + " \u2014 tap to return to Minutics.",
        tag: "minutics-running-activity",
        icon: window.location.origin + "/favicon.png",
        requireInteraction: true,
        silent: false
      });
      _runningSystemNotification.onclick = function () {
        try { window.focus(); } catch (e) {}
        closeRunningSystemNotification();
      };
    } catch (e) {}
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") closeRunningSystemNotification();
  });
  setInterval(maybeNotifyRunningActivity, 15000);

  /* 30-minute repeating "Are you still doing this activity?" notification.
     Fires at 30 min, 1 h, 1.5 h, 2 h, ... while an activity is still running.
     Works even when the app is closed (via AndroidBridge notification when
     hidden, and the native alarm path on Android; web uses the hidden-tab
     Notification with a fixed tag so it replaces rather than stacks). */
  var _activityCheckState = readJson("lt_activity_check_v1", {});
  function activityTimeLabel(mins) {
    if (mins < 60) return mins + " min";
    var h = Math.floor(mins / 60), r = mins % 60;
    if (!r) return h + (h === 1 ? " hour" : " hours");
    return h + (h === 1 ? " hour" : " hours") + " " + r + " min";
  }
  function maybeNotifyActivityCheck() {
    try {
      /* On Android the native receiver owns this one — it runs with the app
         closed. Only the plain web build uses this path. */
      if (window.AndroidBridge) return;
      var running = getNativeRunningBlock();
      var startedAt = running ? new Date(running.startTime).getTime()
        : Number(readJson(RUNNING_TIMER_KEY, 0));
      if (!running && !(startedAt > 0)) {
        if (_activityCheckState.session) {
          _activityCheckState = {};
          writeJson("lt_activity_check_v1", _activityCheckState);
        }
        return;
      }
      var elapsedMin = Math.floor((Date.now() - startedAt) / 60000);
      if (elapsedMin < 30) return;
      var bucket = Math.floor(elapsedMin / 30) * 30;
      if (_activityCheckState.session === startedAt && _activityCheckState.bucket === bucket) return;
      var pending = readJson(PENDING_TIMER_CAT_KEY, null);
      var name = (pending && (pending.activityName || pending.label || pending.category)) || "this activity";
      if ("Notification" in window && window.Notification.permission === "granted") {
        new window.Notification("Still on this activity?", {
          body: name + " has been on for " + activityTimeLabel(bucket) + " — still doing it?",
          tag: "minutics-activity-check", icon: window.location.origin + "/favicon.png"
        });
      }
      _activityCheckState = { session: startedAt, bucket: bucket };
      writeJson("lt_activity_check_v1", _activityCheckState);
    } catch (e) {}
  }
  setInterval(maybeNotifyActivityCheck, 30000);

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 2 — Idle Nudge: fires after 10min with no activity running.
     The previous implementation watched a running Waste timer, which meant
     the app could nudge users while they were already tracking something.
  ══════════════════════════════════════════════════════════════════════════ */

  var NUDGE_THRESHOLD_MS = 15 * 60 * 1000; /* 15 minutes */
  var _idleSystemNotification = null;

  function closeIdleSystemNotification() {
    if (_idleSystemNotification) {
      try { _idleSystemNotification.close(); } catch (e) {}
      _idleSystemNotification = null;
    }
  }

  /* ── Notification state sync — native alarm (Android) + service-worker
        mirror (web/desktop) ──────────────────────────────────────────────
     The WebView suspends JS timers while the app is backgrounded, so the
     10-minute idle nudge and the Time Waste budget alert also run NATIVELY
     on a 10-minute alarm (NotificationCheckReceiver). On the WEB nothing
     can run while the app is closed EXCEPT the service worker — and a
     service worker cannot read localStorage — so the same snapshot is
     mirrored into IndexedDB on every sync; firebase-messaging-sw.js
     consumes it when the GitHub cron pings the FCM topic every 10 minutes.
     The getters below read back what native/SW already sent so page,
     native and SW never double-notify the same event. */
  var _lastNotifSyncAt = 0;
  function syncNotifStateBridge(force) {
    var now = Date.now();
    if (!force && now - _lastNotifSyncAt < 5000) return;
    _lastNotifSyncAt = now;
    try {
      var profile = false;
      try { profile = !!localStorage.getItem("lifetime_profile"); } catch (e) {}
      var pu = readJson("lt_perm_use_v1", {});
      var nudgeData = readJson(NUDGE_KEY, {});
      var wasteCfg = readJson(WASTE_BUDGET_KEY, { minutes: 45 });
      var ps = null;
      try {
        if (window.AndroidBridge && typeof window.AndroidBridge.getPermissionStatus === "function") {
          var raw = window.AndroidBridge.getPermissionStatus();
          ps = typeof raw === "string" ? JSON.parse(raw) : raw;
        }
      } catch (e) {}
      var runningBlock = getNativeRunningBlock();
      var runningSince = runningBlock
        ? new Date(runningBlock.startTime).getTime()
        : Number(readJson(RUNNING_TIMER_KEY, 0));
      var snap = {
        profile: profile,
        running: !!runningBlock || runningSince > 0,
        runningSince: runningSince > 0 ? runningSince : 0,
        idleSince: nudgeData.noActivitySince || 0,
        lastNudge: nudgeData.lastNudge || 0,
        wasteMins: computeWasteMinutesToday(),
        /* Minutes already finished today + the running timer's start. Native
           projects base + (now - since) so it neither double-counts the live
           segment nor forgets earlier sessions after the WebView dies. */
        wasteBaseMins: wasteBaseMinutesToday(),
        wasteSince: wasteRunningStart(),
        wasteLimit: wasteCfg && wasteCfg.minutes > 0 ? wasteCfg.minutes : 0,
        wasteDay: localDayKey(),
        /* Native AlarmManager/receiver checks these to decide whether to
           actually fire when the app is closed — "off" means off. */
        overlay: ps ? !!ps.overlay : true,
        notifications: ps ? !!ps.notifications : true,
        /* In-app usage switches: off = native stops using that channel. */
        useOverlay: pu.overlay !== false,
        useNotifications: pu.notifications !== false,
        useAutostart: pu.autostart !== false,
        /* Web/service-worker mirror only — native keeps its own latch. */
        wasteNotifiedDay: (typeof _wasteNotifiedDay === "string" ? _wasteNotifiedDay : "") || "",
        wasteNotifiedLimit: _wasteNotifiedLimit || 0
      };

      /* Android: feed the native 10-min alarm chain. */
      try {
        var b = window.AndroidBridge;
        if (b && typeof b.syncNotificationState === "function") {
          b.syncNotificationState(JSON.stringify(snap));
        }
      } catch (e) {}

      /* Web/desktop: mirror for the service worker (closed-app checks),
         adopt anything the SW fired while we were away, and keep this
         device on the FCM check topic. Adopt FIRST and write after: the
         snapshot record doubles as the SW's writeback channel, so writing
         first would clobber the very lastNudge / wasteNotifiedDay values
         we are about to adopt. */
      try {
        var wasteSinceNow = wasteRunningStart();
        adoptBgSnapshot(function () {
          var n2 = readJson(NUDGE_KEY, {});
          writeBgSnapshot({
            profile: snap.profile,
            running: snap.running,
            runningSince: snap.runningSince,
            idleSince: n2.noActivitySince || snap.idleSince,
            lastNudge: n2.lastNudge || snap.lastNudge,
            wasteMins: snap.wasteMins,
            wasteLimit: snap.wasteLimit,
            wasteDay: snap.wasteDay,
            wasteNotifiedDay: (typeof _wasteNotifiedDay === "string" ? _wasteNotifiedDay : "") || snap.wasteNotifiedDay,
            runningWasteSince: wasteSinceNow,
            wasteCheckedAt: now,
            updatedAt: now
          });
        });
        ensureFcmSubscription();
      } catch (e) {}
    } catch (e) {}
  }

  /* ── Desktop/web closed-app checks: IndexedDB state mirror ──────────────
     Service workers cannot see localStorage, so every state sync also
     mirrors the snapshot here — SAME database the SW opens
     (lt_bg_state / kv / snapshot). The SW writes back what IT fired
     (lastNudge, wasteNotifiedDay); adoptBgSnapshot pulls those into
     localStorage so the page never repeats an alert the SW already showed. */
  var _bgIdbRef = null;
  function _bgOpenDb(cb) {
    try {
      if (_bgIdbRef) { cb(_bgIdbRef); return; }
      var rq = indexedDB.open("lt_bg_state", 1);
      rq.onupgradeneeded = function () { try { rq.result.createObjectStore("kv"); } catch (e) {} };
      rq.onsuccess = function () { _bgIdbRef = rq.result; cb(_bgIdbRef); };
      rq.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function writeBgSnapshot(snap) {
    _bgOpenDb(function (db) {
      if (!db) return;
      try { db.transaction("kv", "readwrite").objectStore("kv").put(snap, "snapshot"); } catch (e) {}
    });
  }
  function readBgSnapshot(cb) {
    _bgOpenDb(function (db) {
      if (!db) { cb(null); return; }
      try {
        var rq = db.transaction("kv", "readonly").objectStore("kv").get("snapshot");
        rq.onsuccess = function () { cb(rq.result || null); };
        rq.onerror = function () { cb(null); };
      } catch (e) { cb(null); }
    });
  }
  function adoptBgSnapshot(cb) {
    readBgSnapshot(function (s) {
      try {
        if (s && Number(s.lastNudge) > 0) {
          var nd = readJson(NUDGE_KEY, {});
          if (Number(s.lastNudge) > (nd.lastNudge || 0)) {
            nd.lastNudge = Number(s.lastNudge);
            writeJson(NUDGE_KEY, nd);
          }
        }
      } catch (e) {}
      try {
        if (s && s.wasteNotifiedDay) {
          var day = localDayKey();
          if (s.wasteNotifiedDay !== _wasteNotifiedDay && s.wasteNotifiedDay >= day) {
            _wasteNotifiedDay = s.wasteNotifiedDay;
            writeJson(WASTE_NOTIFIED_DAY_KEY, s.wasteNotifiedDay);
          }
        }
        if (s && Number(s.wasteNotifiedLimit) > 0
            && Number(s.wasteNotifiedLimit) !== _wasteNotifiedLimit) {
          _wasteNotifiedLimit = Number(s.wasteNotifiedLimit);
          writeJson(WASTE_NOTIFIED_LIMIT_KEY, _wasteNotifiedLimit);
        }
      } catch (e) {}
      if (cb) { try { cb(); } catch (e) {} }
    });
  }

  /* ── FCM check-topic subscription (web only) ─────────────────────────────
     One silent getToken + subscribe per token/day keeps this device on the
     minutics-check topic the 10-min cron pings. Android never gets here (the
     native alarm chain owns closed-app alerts there), and a token is only
     requested when permission is ALREADY granted — no surprise prompts. */
  var _LT_VAPID = "BKLC0IM70THg6XTfAm6HBEJXmptMaFaEy4WHVhl_L6MwFFEhOVleExlXV9mrvEwurnFPgXFkYHr2fp6iOeeFf0U";
  var _fcmEnsuredAt = 0;
  function ensureFcmSubscription() {
    try {
      if (window.AndroidBridge) return;
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
      if (!navigator.serviceWorker) return;
      if (!getApps().length) return;
      var now = Date.now();
      if (now - _fcmEnsuredAt < 60 * 60 * 1000) return; /* probe at most hourly */
      _fcmEnsuredAt = now;
      navigator.serviceWorker.ready.then(function (reg) {
        if (!reg) return;
        return getToken(getMessaging(getApps()[0]), {
          vapidKey: _LT_VAPID,
          serviceWorkerRegistration: reg
        }).then(function (tok) {
          if (!tok) return null;
          var lastTok = "";
          var subAt = 0;
          try {
            lastTok = localStorage.getItem("lt_fcm_token") || "";
            subAt = Number(localStorage.getItem("lt_fcm_topic_at")) || 0;
            localStorage.setItem("lt_fcm_token", tok);
          } catch (e) {}
          if (tok === lastTok && now - subAt < 24 * 60 * 60 * 1000) return null;
          var _apiOrigin = (window.LTAuth && window.LTAuth.apiOrigin) ? window.LTAuth.apiOrigin() : "";
          return fetch(_apiOrigin + "/api/fcm-send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fcmToken: tok, action: "subscribe" })
          }).then(function (r) { return r && r.ok ? r.json() : null; }).then(function (d) {
            if (d && d.ok) {
              try { localStorage.setItem("lt_fcm_topic_at", String(Date.now())); } catch (e) {}
            }
          }).catch(function () {});
        }).catch(function () {});
      }).catch(function () {});
    } catch (e) {}
  }

  /* In-app notification explainer — replaces the native Android dialog
     ("Turn on notifications … OPEN SETTINGS / NOT NOW"): the standing
     rule is NO native/browser popups anywhere, only the app's own themed
     popups. MainActivity now dispatches 'minutics-notif-disabled' instead
     of showing its AlertDialog; when the user opts in we also ask for the
     battery-optimization exemption (without it MIUI/aggressive OEMs kill
     the 10-minute background reminder alarms — "notifications don't come
     until we open the app"). */
  window.addEventListener("minutics-notif-disabled", function () {
    try {
      ltAsk(
        "Minutics needs notifications to reach you when the app is closed — your Time Waste budget and \"Still there?\" reminders are delivered that way.",
        "Turn on notifications",
        { no: "Not now", yes: "Open settings" }
      ).then(function (ok) {
        if (!ok) return;
        try {
          var b = window.AndroidBridge;
          if (b && typeof b.openNotificationSettings === "function") b.openNotificationSettings();
        } catch (e) {}
      });
    } catch (e) {}
  });
  /* Background (battery-optimization) is now an explicit onboarding row with
     its own guided settings screen. The old "notifications just got granted
     → instantly throw the system battery dialog" path fired on the welcome /
     register screen, so it is gone: never surprise the user with a system
     prompt outside the permission step. */

  function nativeLastNudgeAt() {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.getNotificationLastNudge === "function") {
        return +b.getNotificationLastNudge() || 0;
      }
    } catch (e) {}
    return 0;
  }

  function nativeWasteNotifiedDay() {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.getNotificationLastWasteDay === "function") {
        return b.getNotificationLastWasteDay() || "";
      }
    } catch (e) {}
    return "";
  }

  /* Live Android grant state (not the last synced snapshot), so the alert
     can tell the user why the popup did not appear. */
  function readPermStatus() {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.getPermissionStatus === "function") {
        var raw = b.getPermissionStatus();
        return typeof raw === "string" ? JSON.parse(raw) : (raw || null);
      }
    } catch (e) {}
    return null;
  }

  /* Steady 60s heartbeat so native has fresh state no matter which tab is
     open, plus a forced push the moment the page is backgrounded (home
     button / tab switch — exactly when JS timers may be about to stop). */
  setInterval(function () { syncNotifStateBridge(false); }, 60000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") syncNotifStateBridge(true);
  });
  window.addEventListener("pagehide", function () { syncNotifStateBridge(true); });

  function checkIdleNudge() {
    syncNotifStateBridge(false);
    var hasProfileNow = false;
    try { hasProfileNow = !!localStorage.getItem("lifetime_profile"); } catch (e) {}
    if (!hasProfileNow || !document.body.classList.contains("lt-authed")) return;

    var runningBlock = getNativeRunningBlock();
    var nudgeData = readJson(NUDGE_KEY, {});

    if (runningBlock) {
      /* Starting any activity ends the idle session immediately. Also remove
         reminders that were queued just before the start tap. */
      closeIdleSystemNotification();
      if (nudgeData.noActivitySince) {
        nudgeData.noActivitySince = 0;
        writeJson(NUDGE_KEY, nudgeData);
      }
      var staleToast = document.getElementById("lt-nudge-toast");
      if (staleToast) staleToast.remove();
      return;
    }

    if (!nudgeData.noActivitySince) {
      nudgeData.noActivitySince = Date.now();
      writeJson(NUDGE_KEY, nudgeData);
      return;
    }

    var now = Date.now();
    /* If the NATIVE 10-min alarm nudged while the WebView was suspended,
       adopt its timestamp so the web side never double-fires. */
    var nativeNudge = nativeLastNudgeAt();
    if (nativeNudge > (nudgeData.lastNudge || 0)) {
      nudgeData.lastNudge = nativeNudge;
      writeJson(NUDGE_KEY, nudgeData);
    }
    if (now - nudgeData.noActivitySince < NUDGE_THRESHOLD_MS) return;
    if (nudgeData.lastNudge && (now - nudgeData.lastNudge) < NUDGE_THRESHOLD_MS) return;

    /* Re-read the source of truth immediately before notifying. This closes
       the race where an activity starts after the first check above but
       before a throttled background callback reaches Notification(). */
    if (getNativeRunningBlock()) {
      closeIdleSystemNotification();
      nudgeData.noActivitySince = 0;
      writeJson(NUDGE_KEY, nudgeData);
      return;
    }

    nudgeData.lastNudge = now;
    writeJson(NUDGE_KEY, nudgeData);
    syncNotifStateBridge(true);

    /* Android WebView implements no web Notifications — when the tab is in
       the background there, push the nudge through the native bridge so it
       shows as a real system notification. */
    if (document.visibilityState !== "visible" &&
        typeof window !== "undefined" && window.AndroidBridge &&
        typeof window.AndroidBridge.showNotification === "function") {
      try {
        window.AndroidBridge.showNotification("Still there?",
          "You haven't started an activity in a while — track what you're doing right now.");
        return;
      } catch (e) {}
    }

    /* On the web, use a system notification only when the tab is hidden;
       otherwise the visible toast is enough and avoids a duplicate alert. */
    if (document.visibilityState !== "visible" &&
        typeof window !== "undefined" && "Notification" in window &&
        window.Notification.permission === "granted") {
      try {
        closeIdleSystemNotification();
        _idleSystemNotification = new window.Notification("Still there?", {
          body: "You haven't started an activity in a while — track what you're doing right now.",
          tag: "minutics-idle-nudge",
          icon: window.location.origin + "/favicon.png",
          requireInteraction: true
        });
        _idleSystemNotification.onclose = function () {
          _idleSystemNotification = null;
        };
        return;
      } catch (e) {}
    }

    /* IN-APP "Still there?" popup removed per batch request.
       The 15-minute system notification (AndroidBridge + web Notification)
       stays; the floating overlay is the only thing removed. */
  }

  /* Keep a hidden tab from retaining a stale reminder when the timer changes
     in another tab or when the user returns after starting an activity. */
  window.addEventListener("storage", function (event) {
    if (event.key === NATIVE_DB_KEY) checkIdleNudge();
  });
  document.addEventListener("visibilitychange", function () {
    checkIdleNudge();
  });
  /* Steady heartbeat — without it the idle nudge only evaluated on tab
     switches, so an app left open and idle could sit for hours with no
     "Still there?" at all (the waste-budget watch below already had this).
     60s cadence; the 10-minute spacing itself lives in NUDGE_THRESHOLD_MS
     via lastNudge, so this can never double-fire. */
  setInterval(function () { checkIdleNudge(); }, 60000);
  setTimeout(function () { checkIdleNudge(); }, 5000);

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 3 — Streaks & Time Master badge
     Tracks consecutive days with ≥60min of "Study / Learning" or
      "Job", "Business", or "Study / Learning" logged. Awards badge at 7-day streak.
  ══════════════════════════════════════════════════════════════════════════ */

   var SELF_DEV_CATEGORIES = ["Study / Learning", "Job", "Business", "Self Development"];
  var SELF_DEV_MIN_MINUTES = 60;

  function updateStreak() {
    /* Streaks & Badges feature removed — no more tracking or popups. */
    var existingChip = document.getElementById("lt-streak-chip");
    if (existingChip) existingChip.remove();
    return;
    // eslint-disable-next-line no-unreachable
    addStyle3();
    var entries = catLogEntries();
    var todayStr = today();

    /* Sum self-dev minutes for today */
    var todayMin = 0;
    entries.forEach(function (e) {
      if (e.date === todayStr && SELF_DEV_CATEGORIES.indexOf(e.category) !== -1) {
        todayMin += Number(e.minutes) || 0;
      }
    });

    var streak = readJson(STREAK_KEY, { lastDate: "", count: 0, badgeEarned: false });

    if (todayMin >= SELF_DEV_MIN_MINUTES) {
      if (streak.lastDate !== todayStr) {
        /* Check if yesterday was the last streak day */
        var yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        var isConsecutive = streak.lastDate === yesterday;
        streak.count = isConsecutive ? streak.count + 1 : 1;
        streak.lastDate = todayStr;
        writeJson(STREAK_KEY, streak);

        /* Award badge at 7 days */
        if (streak.count >= 7 && !streak.badgeEarned) {
          streak.badgeEarned = true;
          writeJson(STREAK_KEY, streak);
          showTimeMasterBadge(streak.count);
        }
      }
    }

    /* Streak chip on Timer tab removed — streak is shown in Journal instead. */
    var existingChip = document.getElementById("lt-streak-chip");
    if (existingChip) existingChip.remove();
  }

  function showTimeMasterBadge(count) {
    var overlay = document.createElement("div");
    overlay.id = "lt-badge-overlay";
    overlay.innerHTML =
      '<div id="lt-badge-card">' +
        '<div class="lt-badge-trophy">\uD83C\uDFC6</div>' +
        '<h2>You earned a badge!</h2>' +
        '<div class="lt-badge-name">\u2605 Time Master \u2605</div>' +
        '<p>You dedicated at least 1 hour to self-development for ' + count + ' consecutive days. That\'s incredible discipline \u2014 your future self thanks you.</p>' +
        '<button id="lt-badge-close-btn">Awesome!</button>' +
      '</div>';
    document.body.appendChild(overlay);
    document.getElementById("lt-badge-close-btn").addEventListener("click", function () {
      overlay.remove();
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 4 — Opportunity Cost Calculator (Life Hub tool)
  ══════════════════════════════════════════════════════════════════════════ */

  function renderOpportunity() {
    var saved = ltFreshHistory(readJson(OPP_KEY, []));
    var d = saved[0] || { hrs: "1", rate: "12", target: "10000000" };
    var tv = readJson(TIMEVALUE_KEY, null);

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Opportunity Cost Calculator", "See what consistently investing your self-development hours could grow into.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Your inputs</p>' +
          '<form data-lt-opp-form>' +
            '<div class="lt-calc-grid">' +
              field("Self-development hrs/day", "hrs", d.hrs, "e.g. 1", "number") +
              field("Annual return %", "rate", d.rate, "e.g. 12", "number") +
              field("Target " + getCurrency().symbol, "target", d.target, "e.g. 10000000", "number") +
            '</div>' +
            '<div class="lt-form-actions"><button class="lt-tool-primary" type="submit">Calculate Freedom</button></div>' +
          '</form>' +
        '</div>' +
        '<div data-lt-opp-result class="lt-tool-card lt-empty">Enter your inputs above to see how far those hours could take you.</div>' +
      '</div>';

    var form = activeOverlay.querySelector("[data-lt-opp-form]");
    var result = activeOverlay.querySelector("[data-lt-opp-result]");

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      function val(n) { return Number((form.querySelector('[name="' + n + '"]') || {}).value) || 0; }
      var hrs    = Math.max(0.1, val("hrs") || 1);
      var rate   = Math.max(1, val("rate") || 12) / 100;
      var target = Math.max(1, val("target") || 10000000);

      var perMin = tv ? Number(tv.perMinute) : 0;
      /* Monthly investment = self-development hours converted to rupee value */
      var monthlyInvest = perMin > 0 ? (perMin * 60 * hrs * 30) : (hrs * 500 * 30);
      var monthRate     = rate / 12;

      /* Months to reach target via SIP formula: n = ln(1 + target*r/P) / ln(1+r) */
      var months = Math.log(1 + (target * monthRate) / monthlyInvest) / Math.log(1 + monthRate);
      var years  = months / 12;

      saved.unshift({ hrs: hrs, rate: rate * 100, target: target, monthlyInvest: monthlyInvest, years: years, savedAt: new Date().toISOString() });
      writeJson(OPP_KEY, ltFreshHistory(saved).slice(0, 10));

      result.className = "lt-tool-card";
      if (!isFinite(years) || years <= 0) {
        ltToolActionFail();
        result.innerHTML =
          '<div class="lt-calc-result">' +
            '<small>Time to freedom</small>' +
            '<strong>\u2014</strong>' +
            '<p>Adjust your inputs \u2014 target may be too high.</p>' +
          '</div>';
        return;
      }

      var yrs = Math.floor(years);
      var mos = Math.round((years - yrs) * 12);
      result.innerHTML =
        '<div class="lt-calc-result">' +
          '<small>Time to freedom</small>' +
          '<strong>' + escapeHtml(yrs + " yrs" + (mos > 0 ? " " + mos + " mo" : "")) + '</strong>' +
          '<p>If you invest ' + escapeHtml(money(Math.round(monthlyInvest))) + '/mo (the value of ' +
            hrs + 'h of self-development/day) at ' + Math.round(rate * 100) + '% annual return, ' +
            'you could reach ' + escapeHtml(money(target)) + ' financial freedom in ~' +
            yrs + ' year' + (yrs !== 1 ? 's' : '') + '.</p>' +
        '</div>' +
        '<div class="lt-history-row"><span>Self-development hrs/day</span><strong>' + escapeHtml(String(hrs)) + '</strong></div>' +
        '<div class="lt-history-row"><span>Annual return</span><strong>' + escapeHtml(Math.round(rate * 100) + "%") + '</strong></div>' +
        '<div class="lt-history-row"><span>Target</span><strong>' + escapeHtml(money(target)) + '</strong></div>';
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 4b — Item Time Cost Calculator (Life Hub tool)
     Enter a price -> shows how many hours/minutes of work it costs,
     using the per-minute rate from the Time Value Calculator.
  ══════════════════════════════════════════════════════════════════════════ */

  function renderItemCost() {
    var saved = ltFreshHistory(readJson(ITEMCOST_KEY, []));
    var tv = readJson(TIMEVALUE_KEY, null);
    var d = saved[0] || { name: "", price: "" };

    if (!tv || !Number(tv.perMinute)) {
      activeOverlay.innerHTML =
        '<div class="lt-tool-shell">' +
          toolHeader("Item Time Cost Calculator", "See how many hours of work an item really costs.") +
          '<div class="lt-tool-card lt-empty">Set up the Time Value Calculator first (your salary and work hours) so we know your earning rate per minute.</div>' +
        '</div>';
      return;
    }

    var perMin = Number(tv.perMinute);

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Item Time Cost Calculator", "See how many hours of your life this purchase really costs.") +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">What are you buying?</p>' +
          '<form data-lt-itemcost-form>' +
            '<div class="lt-calc-grid">' +
              field("Item name (optional)", "name", d.name, "e.g. Sneakers", "text") +
              field("Price " + getCurrency().symbol, "price", d.price, "e.g. 5000", "number") +
            '</div>' +
            '<div class="lt-form-actions"><button class="lt-tool-primary" type="submit">Show Time Cost</button></div>' +
          '</form>' +
        '</div>' +
        '<div data-lt-itemcost-result class="lt-tool-card lt-empty">Enter a price above to see the work-hours cost.</div>' +
        (saved.length ? '<div class="lt-tool-card"><p class="lt-card-title">Recent</p><div data-lt-itemcost-history></div></div>' : '') +
      '</div>';

    var form = activeOverlay.querySelector("[data-lt-itemcost-form]");
    var result = activeOverlay.querySelector("[data-lt-itemcost-result]");

    function renderHistory() {
      var wrap = activeOverlay.querySelector("[data-lt-itemcost-history]");
      if (!wrap) return;
      /* Filter at render time too, so rows that crossed the 10-minute TTL
         while the tool stayed open disappear on the next refresh. */
      wrap.innerHTML = ltFreshHistory(saved).slice(0, 5).map(function (row) {
        return '<div class="lt-history-row"><span>' + escapeHtml(row.name || "Item") + ' \u00b7 ' + escapeHtml(money(row.price)) + '</span><strong>' + escapeHtml(fmtHrsMins(row.mins)) + '</strong></div>';
      }).join("");
    }
    function fmtHrsMins(m) {
      m = Math.round(m);
      var dutyHours = Number(tv.hours) || 8;
      var dutyMins = dutyHours * 60;
      var days = Math.floor(m / dutyMins);
      var remMin = m % dutyMins;
      var h = Math.floor(remMin / 60), min = remMin % 60;
      var parts = [];
      if (days > 0) parts.push(days + (days === 1 ? " day" : " days"));
      if (h > 0) parts.push(h + "h");
      if (min > 0 || parts.length === 0) parts.push(min + " min");
      return parts.join(" ");
    }
    renderHistory();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = (form.querySelector('[name="name"]').value || "").trim();
      var price = Math.max(0, Number(form.querySelector('[name="price"]').value) || 0);

      if (price <= 0) {
        ltToolActionFail();
        result.className = "lt-tool-card lt-empty";
        result.innerHTML = "Enter a valid price above.";
        return;
      }

      var mins = price / perMin;
      saved.unshift({ name: name, price: price, mins: mins, savedAt: new Date().toISOString() });
      writeJson(ITEMCOST_KEY, ltFreshHistory(saved).slice(0, 10));

      result.className = "lt-tool-card";
      result.innerHTML =
        '<div class="lt-calc-result">' +
          '<small>Work time required</small>' +
          '<strong>' + escapeHtml(fmtHrsMins(mins)) + '</strong>' +
          '<p>' + (name ? escapeHtml(name) + " costs " : "This costs ") +
            'you ' + escapeHtml(fmtHrsMins(mins)) + ' of work \u2014 based on your rate of ' +
            escapeHtml(money(perMin)) + '/minute.</p>' +
        '</div>';

      var histCard = activeOverlay.querySelector("[data-lt-itemcost-history]");
      if (!histCard) {
        var card = document.createElement("div");
        card.className = "lt-tool-card";
        card.innerHTML = '<p class="lt-card-title">Recent</p><div data-lt-itemcost-history></div>';
        activeOverlay.querySelector(".lt-tool-shell").appendChild(card);
      }
      renderHistory();
    });
  }

  /* Keyword sets for scoring the user's ACTUAL tracked activities (block
     timer + stopwatch). Activities with no match count as neutral. */
  var PRODSCORE_GAINS = ["work", "business", "study", "learn", "learning", "read", "write", "writing", "code", "coding", "project", "deep work", "exercise", "fitness", "gym", "walk", "run", "running", "meditat", "mindful", "yoga", "creat", "hobby", "skill", "develop", "practice", "research", "plan", "journal", "language"];
  var PRODSCORE_LOSSES = ["waste", "doom", "scroll", "reel", "short", "instagram", "tiktok", "youtube", "facebook", "snapchat", "twitter", "x (twitter", "netflix", "prime video", "tv", "movie", "gaming", "game", "games", "nothing", "idle", "sleeping late", "binge"];
  /* Productive CATEGORY names from the picker (and older names still in
     saved logs). Keep in sync with CATEGORIES / WASTE_CATEGORIES above. */
  var PRODSCORE_BOOST = ["work / productivity", "productivity", "work", "study / learning", "study", "learn", "learning", "exercise", "fitness", "health", "creative", "create", "read", "journal", "skill", "deep work"];

  function nameMatches(name, list) {
    if (!name) return false;
    var n = String(name).toLowerCase();
    for (var i = 0; i < list.length; i++) {
      var needle = String(list[i]).toLowerCase();
      if (n.indexOf(needle) !== -1) return true;
    }
    return false;
  }

  /* Combine two sources of truth:
       1. tagged category entries (category modal)
       2. tracked blocks from the stopwatch / timer (activity names)
     so the score stays live even if the user never tags a category. */
  function computeProductivityIndex(entries, tracked) {
    var boostMin = 0, wasteMin = 0;
    entries.forEach(function (e) {
      var m = Number(e.minutes) || 0;
      if (nameMatches(e.category, WASTE_CATEGORIES)) wasteMin += m;
      else if (nameMatches(e.category, PRODSCORE_BOOST)) boostMin += m;
    });
    /* Category tags and tracked timer blocks are two views of the SAME time.
       Take the larger of each bucket (never the sum) — exactly how the Time
       Waste number avoids double-counting. */
    if (tracked) {
      boostMin = Math.max(boostMin, tracked.boostMin || 0);
      wasteMin = Math.max(wasteMin, tracked.wasteMin || 0);
    }
    var raw = 50 + boostMin * 0.5 - wasteMin * 0.5;
    /* Keep ONE decimal so a single productive minute reads as +0.5 (50.5),
       not a rounded +1 (51). Display 50 when it's a whole number. */
    var score = Math.max(0, Math.min(100, raw));
    var display = (Math.round(score * 10) / 10);
    return {
      score: display,
      scoreDisplay: (Number.isInteger(display) ? String(display) : display.toFixed(1)),
      boostMin: Math.round(boostMin),
      wasteMin: Math.round(wasteMin)
    };
  }

  function computeTrackedMinutesToday() {
    try {
      var raw = localStorage.getItem(NATIVE_DB_KEY);
      var db = raw ? JSON.parse(raw) : { activities: [], blocks: [] };
      var activities = Array.isArray(db.activities) ? db.activities : [];
      var blocks = Array.isArray(db.blocks) ? db.blocks : [];
      var nameById = {};
      activities.forEach(function (a) { nameById[a.id] = a.name || ""; });
      var boost = 0, waste = 0;
      blocks.forEach(function (b) {
        if (!b || !b.startTime) return;
        var s = new Date(b.startTime).getTime();
        if (!isFinite(s)) return;
        if (localDayKey() !== localDayKeyFromTime(s)) return;
        var e = b.endTime ? new Date(b.endTime).getTime() : Date.now();
        if (!isFinite(e) || e < s) e = Date.now();
        var mins = (e - s) / 60000;
        var nm = nameById[b.activityId] || "";
        /* Don't double-count: if a name gains nothing and loses nothing, it
           stays neutral (Sleep/Eating etc.). */
        if (nameMatches(nm, PRODSCORE_LOSSES)) waste += mins;
        else if (nameMatches(nm, PRODSCORE_GAINS)) boost += mins;
      });
      return { boostMin: Math.round(boost), wasteMin: Math.round(waste) };
    } catch (e) {
      return { boostMin: 0, wasteMin: 0 };
    }
  }

  function localDayKeyFromTime(ts) {
    try {
      var d = new Date(ts);
      var p = function (n) { return String(n).padStart(2, "0"); };
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    } catch (e) { return ""; }
  }

  /* Single shared computation — Home card and Life Hub tool both use this.
     Day key is LOCAL so it resets at 12:00 AM like the Time Waste budget. */
  function productivityIndexToday() {
    var dayKey = localDayKey();
    var entries = catLogEntries().filter(function (e) {
      return (e && (e.ldate || e.date)) === dayKey;
    });
    return computeProductivityIndex(entries, computeTrackedMinutesToday());
  }

  function renderProductivityScore() {
    try {
      var idx = productivityIndexToday();
      var color = idx.score >= 70 ? "#059669" : idx.score >= 40 ? "#D97706" : "#DC2626";

      activeOverlay.innerHTML =
        '<div class="lt-tool-shell">' +
          toolHeader("Productivity Score", "Your score for today, based on time actually tracked.") +
          '<div class="lt-tool-card" style="text-align:center;">' +
            '<p class="lt-card-title">Today\u2019s score</p>' +
            '<div style="font-size:48px;font-weight:800;color:' + color + ';">' + idx.scoreDisplay + '<span style="font-size:20px;color:#9CA3AF;">/100</span></div>' +
          '</div>' +
          '<div class="lt-tool-card">' +
            '<div class="lt-history-row"><span>Productive minutes</span><strong>+' + escapeHtml(String(idx.boostMin)) + '</strong></div>' +
            '<div class="lt-history-row"><span>Time Waste minutes</span><strong style="color:#DC2626;">-' + escapeHtml(String(idx.wasteMin)) + '</strong></div>' +
          '</div>' +
          '<div class="lt-tool-card lt-empty">Score starts at 50 each day: +0.5 per productive minute, -0.5 per wasted minute, clamped 0-100. Category tags and tracked timer minutes are merged, never double-counted.</div>' +
        '</div>';
    } catch (err) {
      console.error("[ProductivityScore] failed", err);
      try {
        activeOverlay.innerHTML =
          '<div class="lt-tool-shell">' +
            toolHeader("Productivity Score", "Unable to compute score right now.") +
            '<div class="lt-tool-card" style="text-align:center;">' +
              '<p style="font-size:13px;color:#6B7280;margin:0;line-height:1.45">Could not compute your score this time. Try again after logging some time.</p>' +
            '</div>' +
          '</div>';
      } catch (e2) {}
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE — Focus Mode: 25-minute focus timer + ambient piano music.

     Audio is played via the native FocusMusicService (foreground service)
     so it continues even after the user closes the app. The JS side controls
     the service via the window.FocusMusicBridge JavascriptInterface.

     Volume is stored in focus state so it survives re-opens.
     The timer runs independently of music — user can stop music while
     keeping the timer, or stop both together.
  ══════════════════════════════════════════════════════════════════════════ */

  var _focusInterval = null;

  /* ── Music helpers ────────────────────────────────────────────────────── */

  function _bridge() {
    return (typeof window !== "undefined" && window.FocusMusicBridge) || null;
  }

  /* Web fallback: plain looping <audio> element, used whenever there's no
     native FocusMusicBridge (i.e. running as a web app, not the WebView APK). */
  var _webAudio = null;
  function _webAudioEl() {
    if (!_webAudio) {
      _webAudio = new Audio("./assets/focus_ambient_piano.mp3");
      _webAudio.loop = true;
    }
    return _webAudio;
  }

  function startPianoMusic(volume) {
    var b = _bridge();
    if (b) {
      try { b.startMusic(typeof volume === "number" ? volume : 0.5); } catch (_) {}
      return;
    }
    var el = _webAudioEl();
    el.volume = typeof volume === "number" ? volume : 0.5;
    el.play().catch(function () {});
  }

  function stopPianoMusic() {
    var b = _bridge();
    if (b) {
      try { b.stopMusic(); } catch (_) {}
      return;
    }
    if (_webAudio) { _webAudio.pause(); _webAudio.currentTime = 0; }
  }

  function setPianoVolume(volume) {
    var b = _bridge();
    if (b) {
      try { b.setVolume(typeof volume === "number" ? volume : 0.5); } catch (_) {}
      return;
    }
    if (_webAudio) { _webAudio.volume = typeof volume === "number" ? volume : 0.5; }
  }

  /* ── Render ───────────────────────────────────────────────────────────── */

  /* Mirror the focus timer natively so the accessibility service can guard
     social apps even while the WebView is in the background. */
  /* Native "Stop the focus timer" calls this in the background WebView. */
  window.__ltStopFocusMusic = function () {
    try { if (_focusInterval) { clearInterval(_focusInterval); _focusInterval = null; } } catch (e) {}
    try { stopPianoMusic(); } catch (e) {}
  };

  function syncFocusNative(st) {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.setFocusMode === "function") {
        var ends = Number(st && st.endsAt) || 0;
        b.setFocusMode(ends, ends > Date.now());
      }
    } catch (e) {}
  }
  function renderFocusMode() {
    var state   = readJson(FOCUS_STATE_KEY, null);
    var isRunning = !!(state && state.endsAt && state.endsAt > Date.now());
    var musicOn   = !!(state && state.musicOn);          /* is music playing?  */
    var volume    = (state && typeof state.volume === "number") ? state.volume : 0.5;
    syncFocusNative(state);

    /* Helper: render the volume slider row */
    function volSliderHtml(vol) {
      return '<div style="margin-top:12px;">' +
               '<label style="font-size:13px;color:#6B7280;display:flex;align-items:center;gap:8px;">' +
                 '\uD83D\uDD0A Volume' +
                 '<input type="range" min="0" max="1" step="0.05" value="' + vol + '" ' +
                        'data-lt-focus-vol style="flex:1;accent-color:#059669;">' +
               '</label>' +
             '</div>';
    }

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Focus Mode", "25-minute focus timer with ambient piano music.") +
        '<div class="lt-tool-card" style="text-align:center;">' +
          '<div data-lt-focus-clock style="font-size:44px;font-weight:800;font-variant-numeric:tabular-nums;">' +
            (isRunning ? '00:00' : '25:00') +
          '</div>' +
          '<div class="lt-form-actions" style="justify-content:center;">' +
            '<button class="lt-tool-primary" data-lt-focus-start type="button">' +
              (isRunning ? 'Running\u2026' : 'Start') +
            '</button>' +
            '<button class="lt-tool-primary" data-lt-focus-stop type="button" style="background:#DC2626;">Stop</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Ambient Piano Music</p>' +
          '<p style="font-size:13px;color:#6B7280;margin:0 0 12px;">' +
            'Calm piano plays while you focus \u2014 continues even if you close the app.' +
          '</p>' +
          '<div class="lt-form-actions" style="flex-wrap:wrap;gap:8px;">' +
            '<button type="button" class="lt-tool-primary" data-lt-focus-music-toggle ' +
              'style="' + (musicOn ? 'background:#059669;' : 'background:#E5E7EB;color:#374151;') + '">' +
              (musicOn ? '\u23F8 Pause Music' : '\u25B6 Play Music') +
            '</button>' +
          '</div>' +
          (musicOn ? volSliderHtml(volume) : '') +
        /* Native-only test button so the blocking popup can be verified on a
           real device without waiting for a social app to come foreground. */
        (window.AndroidBridge && typeof window.AndroidBridge.showFocusTest === "function"
          ? '<div style="margin-top:14px;text-align:center;">' +
              '<button type="button" class="lt-tool-secondary" data-lt-focus-test ' +
                'style="font-size:12px;opacity:.75;">Test blocking popup</button>' +
            '</div>'
          : '') +
        '</div>' +
      '</div>';

    /* ── Clock ── */
    var clock    = activeOverlay.querySelector("[data-lt-focus-clock]");
    var startBtn = activeOverlay.querySelector("[data-lt-focus-start]");

    function fmt(sec) {
      var m = Math.floor(sec / 60), s = sec % 60;
      return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    }

    function tick() {
      var st = readJson(FOCUS_STATE_KEY, null);
      if (!st || !st.endsAt) { clearInterval(_focusInterval); return; }
      var remain = Math.max(0, Math.round((st.endsAt - Date.now()) / 1000));
      if (clock) clock.textContent = fmt(remain);
      if (remain <= 0) {
        clearInterval(_focusInterval);
        /* Timer done — stop music too */
        stopPianoMusic();
        var done = readJson(FOCUS_STATE_KEY, {});
        done.endsAt  = null;
        done.musicOn = false;
        writeJson(FOCUS_STATE_KEY, done);
    syncFocusNative(done);
        if (startBtn) { startBtn.textContent = "Start"; startBtn.disabled = false; startBtn.style.opacity = ""; }
      }
    }

    /* ── Start button ── */
    activeOverlay.querySelector("[data-lt-focus-start]").addEventListener("click", function () {
      var st = readJson(FOCUS_STATE_KEY, { volume: 0.5 });
      st.endsAt  = Date.now() + 25 * 60 * 1000;
      /* Start music automatically when timer starts (if it wasn't explicitly paused) */
      var wasExplicitlyPaused = st.hasOwnProperty("musicOn") && !st.musicOn;
      if (!wasExplicitlyPaused) {
        st.musicOn = true;
        startPianoMusic(st.volume || 0.5);
      }
      writeJson(FOCUS_STATE_KEY, st);
    syncFocusNative(st);
      if (startBtn) { startBtn.textContent = "Running\u2026"; startBtn.disabled = true; startBtn.style.opacity = "0.6"; }
      if (_focusInterval) clearInterval(_focusInterval);
      _focusInterval = setInterval(tick, 1000);
      tick();
      renderFocusMode();
    });

    /* ── Stop button (stops timer AND music) ── */
    activeOverlay.querySelector("[data-lt-focus-stop]").addEventListener("click", function () {
      clearInterval(_focusInterval);
      stopPianoMusic();
      var st = readJson(FOCUS_STATE_KEY, {});
      st.endsAt  = null;
      st.musicOn = false;
      writeJson(FOCUS_STATE_KEY, st);
    syncFocusNative(st);
      if (clock)    clock.textContent = "25:00";
      if (startBtn) { startBtn.textContent = "Start"; startBtn.disabled = false; startBtn.style.opacity = ""; }
      renderFocusMode();
    });

    var focusTestBtn = activeOverlay.querySelector("[data-lt-focus-test]");
  if (focusTestBtn) {
    focusTestBtn.addEventListener("click", function () {
      try { window.AndroidBridge.showFocusTest(); } catch (e) {}
    });
  }

  /* ── Music toggle (play/pause independently of timer) ── */
    var musicToggle = activeOverlay.querySelector("[data-lt-focus-music-toggle]");
    if (musicToggle) {
      musicToggle.addEventListener("click", function () {
        var st = readJson(FOCUS_STATE_KEY, { volume: 0.5 });
        st.musicOn = !st.musicOn;
        if (st.musicOn) {
          startPianoMusic(st.volume || 0.5);
        } else {
          stopPianoMusic();
        }
        writeJson(FOCUS_STATE_KEY, st);
    syncFocusNative(st);
        renderFocusMode();
      });
    }

    /* ── Volume slider ── */
    var volSlider = activeOverlay.querySelector("[data-lt-focus-vol]");
    if (volSlider) {
      volSlider.addEventListener("input", function () {
        var vol = parseFloat(this.value);
        setPianoVolume(vol);
        var st = readJson(FOCUS_STATE_KEY, {});
        st.volume = vol;
        writeJson(FOCUS_STATE_KEY, st);
    syncFocusNative(st);
      });
    }

    /* ── Resume if already running ── */
    if (isRunning) {
      if (startBtn) { startBtn.textContent = "Running\u2026"; startBtn.disabled = true; startBtn.style.opacity = "0.6"; }
      if (_focusInterval) clearInterval(_focusInterval);
      _focusInterval = setInterval(tick, 1000);
      tick();
      /* Resume music if it was on */
      if (musicOn) startPianoMusic(volume);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE — Time Waste Budget & red alert
  ══════════════════════════════════════════════════════════════════════════ */

  var _wasteBudgetTimer = null;

  /* Logged (stopped/saved) waste minutes today, PLUS — if a timer is
     currently running and was tagged with a waste category at start —
     the live elapsed minutes of that still-running timer. Without this,
     picking "Time Waste" or the "Time Waste / Scrolling" Social Media
     sub-category appeared to do nothing, because nothing is written to
     the log until the timer is actually stopped (see pollRunningTimer). */
  /* Tracked blocks (Home timer / stopwatch) that count as Time Waste today.
     Returns { mins, runningStart } — runningStart is the epoch start of a
     still-running waste block (0 when none), so the NATIVE alarm can keep
     counting forward after the WebView has been killed. */
  function wasteBlocksToday() {
    var out = { mins: 0, runningStart: 0 };
    try {
      var db = JSON.parse(localStorage.getItem(NATIVE_DB_KEY) || "null") || {};
      var activities = Array.isArray(db.activities) ? db.activities : [];
      var blocks = Array.isArray(db.blocks) ? db.blocks : [];
      var byId = {};
      activities.forEach(function (a) { if (a && a.id) byId[a.id] = a; });
      var day = localDayKey();
      blocks.forEach(function (b) {
        if (!b || !b.startTime) return;
        var s = new Date(b.startTime).getTime();
        if (!isFinite(s) || localDayKeyFromTime(s) !== day) return;
        var act = byId[b.activityId] || {};
        var nm = act.name || b.name || "";
        var cat = act.category || b.category || "";
        var isWaste = nameMatches(nm, PRODSCORE_LOSSES) ||
                      WASTE_CATEGORIES.indexOf(cat) !== -1;
        if (!isWaste) return;
        var e = b.endTime ? new Date(b.endTime).getTime() : Date.now();
        if (!isFinite(e) || e < s) e = Date.now();
        out.mins += (e - s) / 60000;
        if (!b.endTime && s > out.runningStart) out.runningStart = s;
      });
    } catch (e) {}
    return out;
  }

  /* Epoch start of a waste timer that is still running (0 when idle).
     Sent to native so it can project minutes while the app is closed. */
  function wasteRunningStart() {
    try {
      var pending = readJson(PENDING_TIMER_CAT_KEY, null);
      var runStart = Number(readJson(RUNNING_TIMER_KEY, 0));
      if (pending && pending.category && WASTE_CATEGORIES.indexOf(pending.category) !== -1 && runStart > 0) {
        return runStart;
      }
    } catch (e) {}
    return wasteBlocksToday().runningStart || 0;
  }

  /* Waste minutes already FINISHED today — excludes any timer that is still
     running, so the live segment can be added exactly once. */
  function wasteBaseMinutesToday() {
    var day = localDayKey();
    var entries = catLogEntries().filter(function (e) { return (e.ldate || e.date) === day; });
    var catMins = entries.reduce(function (s, e) {
      return WASTE_CATEGORIES.indexOf(e.category) !== -1 ? s + (Number(e.minutes) || 0) : s;
    }, 0);

    /* Two independent ways to record waste — category tags and Home timer
       blocks. Take the larger, never the sum, so the same minutes are not
       counted twice when both exist. */
    var tracked = wasteBlocksToday();
    var trackedBase = tracked.mins;
    if (tracked.runningStart > 0) {
      trackedBase -= Math.max(0, (Date.now() - tracked.runningStart) / 60000);
    }
    return Math.max(0, Math.round(Math.max(catMins, trackedBase)));
  }

  function computeWasteMinutesToday() {
    var total = wasteBaseMinutesToday();
    var since = wasteRunningStart();
    if (since > 0) total += Math.max(0, (Date.now() - since) / 60000);
    /* FLOOR, not round: 47 seconds is still 0 full minutes, not 1. Rounding
       made the Time Waste budget claim a minute at 47s and trip the alert
       early. Only COMPLETE minutes count toward the budget. */
    return Math.floor(total);
  }

  /* React screens (Home's startTimer gate) need the same number. */
  try { window.LTWasteMinutesToday = computeWasteMinutesToday; } catch (e) {}
  /* Shared productivity score for the Home card — same source as the tool. */
  try { window.LTProductivityScoreToday = productivityIndexToday; } catch (e) {}

  /* ── Doom scroll stopper ───────────────────────────────────────────────── */
  function ltPermUseOn(key) {
    try {
      var m = JSON.parse(localStorage.getItem("lt_perm_use_v1") || "{}");
      return m[key] !== false;
    } catch (e) { return true; }
  }
  function isAndroidNative() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getPermissionStatus === "function") return true;
      if (window.AndroidBridge && typeof window.AndroidBridge.getDoomScrollEnabled === "function") return true;
      return false;
    } catch (e) { return false; }
  }
  var _doomMode = "day";
  /* Only these apps are counted/shown in the Doom scroll stopper.
     LinkedIn, Snapchat and X/Twitter are intentionally excluded. */
  var DOOM_APPS = [
    { key: "instagram", name: "Instagram",   color: "#E1306C", bg: "#FCE7F3" },
    { key: "youtube",   name: "YouTube",     color: "#FF0000", bg: "#FEE2E2" },
    { key: "facebook",  name: "Facebook",    color: "#1877F2", bg: "#DBEAFE" }
  ];

  function doomLogo(key, color) {
    var head = '<svg width="20" height="20" viewBox="0 0 24 24" fill="' + color + '" aria-hidden="true">';
    if (key === "instagram") {
      return head +
        '<path d="M12 2.2c3.2 0 3.6 0 4.9.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.3 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .3-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.3-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.9c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.3 2.2-.4C8.4 2.2 8.8 2.2 12 2.2zm0 1.8c-3.1 0-3.5 0-4.7.1-1.1.1-1.5.2-1.8.3-.5.2-.8.4-1.1.7-.3.3-.5.6-.7 1.1-.1.3-.2.7-.3 1.8-.1 1.2-.1 1.6-.1 4.7s0 3.5.1 4.7c.1 1.1.2 1.5.3 1.8.2.5.4.8.7 1.1.3.3.6.5 1.1.7.3.1.7.2 1.8.3 1.2.1 1.6.1 4.7.1s3.5 0 4.7-.1c1.1-.1 1.5-.2 1.8-.3.5-.2.8-.4 1.1-.7.3-.3.5-.6.7-1.1.1-.3.2-.7.3-1.8.1-1.2.1-1.6.1-4.7s0-3.5-.1-4.7c-.1-1.1-.2-1.5-.3-1.8-.2-.5-.4-.8-.7-1.1-.3-.3-.6-.5-1.1-.7-.3-.1-.7-.2-1.8-.3-1.2-.1-1.6-.1-4.7-.1zm0 3.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 0 1 0-9.8zm0 8.1a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zm6.2-8.3a1.1 1.1 0 1 1-2.3 0 1.1 1.1 0 0 1 2.3 0z"/></svg>';
    }
    if (key === "snapchat") {
      return head +
        '<path d="M12 2c3 0 5 2.2 5 5.2 0 1.2-.2 2.3-.4 3.1.5.2 1.1.3 1.6.3.6 0 1.1-.2 1.4-.5.5-.4 1.1.1 1 .7-.1.9-1.6 1.6-2.6 1.9.4 1.5 1.7 3.2 3.4 3.6.5.1.6.8.1 1-.9.4-2 .7-2.5 1-.2.2-.2.5-.4.9-.2.4-.6.5-1.1.4-.6-.1-1.3-.2-2 .1-.7.3-1.3 1.1-2.1 1.1-.8 0-1.4-.8-2.1-1.1-.7-.3-1.4-.2-2-.1-.5.1-.9 0-1.1-.4-.2-.4-.2-.7-.4-.9-.5-.3-1.6-.6-2.5-1-.5-.2-.4-.9.1-1 1.7-.4 3-2.1 3.4-3.6-1-.3-2.5-1-2.6-1.9-.1-.6.5-1.1 1-.7.3.3.8.5 1.4.5.5 0 1.1-.1 1.6-.3-.2-.8-.4-1.9-.4-3.1C7 4.2 9 2 12 2z"/></svg>';
    }
    if (key === "youtube") {
      return head +
        '<path d="M23 12s0-3.8-.5-5.6c-.3-1-1-1.7-2-2C18.7 4 12 4 12 4s-6.7 0-8.5.4c-1 .3-1.7 1-2 2C1 8.2 1 12 1 12s0 3.8.5 5.6c.3 1 1 1.7 2 2C5.3 20 12 20 12 20s6.7 0 8.5-.4c1-.3 1.7-1 2-2 .5-1.8.5-5.6.5-5.6z"/>' +
        '<path fill="#fff" d="M9.8 15.3V8.7l6 3.3-6 3.3z"/></svg>';
    }
    if (key === "facebook") {
      return head +
        '<path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.7l-.4 2.9h-2.3v7A10 10 0 0 0 22 12z"/></svg>';
    }
    if (key === "linkedin") {
      return head +
        '<path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.3c0-1.3 0-2.9-1.8-2.9s-2.1 1.4-2.1 2.8V21H9z"/></svg>';
    }
    return head +
      '<path d="M18.9 2H22l-7 8 8.2 12h-6.4l-5-7.3L6 22H2.9l7.5-8.6L2.5 2h6.6l4.5 6.6L18.9 2zm-1.1 18h1.7L7.2 3.9H5.4L17.8 20z"/></svg>';
  }

  function doomStats(spanDays) {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.getDoomScrollStats === "function") {
        var raw = b.getDoomScrollStats(spanDays);
        var o = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (o && o.ok !== false) return o;
      }
    } catch (e) {}
    return null;
  }

  function setDoomToolOpenNative(open) {
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.setDoomToolOpen === "function") b.setDoomToolOpen(!!open);
    } catch (e) {}
  }

  function renderDoomScroll() {
    setDoomToolOpenNative(true);
    var native = false;
    try { native = !!(window.AndroidBridge && window.AndroidBridge.getDoomScrollStats); } catch (e) {}
    var span = _doomMode === "week" ? 7 : 1;
    var stats = doomStats(span);
    var apps = {};
    if (stats) {
      if (_doomMode === "week") apps = stats.totals || {};
      else if (stats.days && stats.days[0]) apps = stats.days[0].apps || {};
    }
    var total = 0;
    DOOM_APPS.forEach(function (a) { total += Number(apps[a.key] || 0) || 0; });
    var max = 1;
    DOOM_APPS.forEach(function (a) { max = Math.max(max, Number(apps[a.key] || 0) || 0); });
    var sorted = DOOM_APPS.slice().sort(function (a, b) {
      return (Number(apps[b.key] || 0) || 0) - (Number(apps[a.key] || 0) || 0);
    });

    var seg = function (mode, label) {
      var on = _doomMode === mode;
      return '<button type="button" data-doom-mode="' + mode + '" class="' + (on ? 'lt-tool-primary' : '') + '" style="flex:1;border:1px solid hsl(var(--border));border-radius:10px;padding:10px 8px;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;' +
        (on ? 'background:hsl(var(--primary));color:hsl(var(--primary-foreground));' : 'background:hsl(var(--card));color:hsl(var(--muted-foreground));') +
        '">' + label + '</button>';
    };

    var rows = sorted.map(function (a) {
      var n = Number(apps[a.key] || 0) || 0;
      var pct = Math.round((n / max) * 100);
      return '<div style="display:flex;align-items:center;gap:12px;padding:12px 14px;background:#fff;border:1px solid #EEF0F4;border-radius:14px;margin-bottom:8px;box-shadow:0 2px 8px rgba(15,23,42,.04);">' +
        '<span style="width:40px;height:40px;border-radius:12px;background:' + a.bg + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.04)">' + doomLogo(a.key, a.color) + '</span>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">' +
            '<div style="font-size:14px;font-weight:700;color:#111827">' + escapeHtml(a.name) + '</div>' +
            '<div style="font-size:16px;font-weight:800;color:' + (n > 0 ? a.color : "#D1D5DB") + '">' + n + '</div>' +
          '</div>' +
          '<div style="height:6px;background:#F3F4F6;border-radius:999px;overflow:hidden">' +
            '<span style="display:block;height:100%;width:' + pct + '%;background:' + a.color + ';border-radius:999px;"></span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join("");

    var emptyHint = total === 0
      ? '<p style="text-align:center;font-size:13px;color:#6B7280;margin:10px 0 0;line-height:1.5">' +
          (native ? 'Nothing counted yet. Watch a reel or short for 1 second and it will appear here.'
                  : 'Live counting runs in the Minutics Android app. This screen shows the same report once installed on your phone.') +
        '</p>'
      : '';
    if (!ltPermUseOn("accessibility")) {
      emptyHint = '<p style="text-align:center;font-size:13px;color:#B45309;margin:10px 0 0;line-height:1.5">' +
        'Counting is paused. Accessibility is turned off in Settings \u2192 Permissions — switch it back on to count again.</p>';
    }

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        /* Status row only on-device: Back on the left, live INACTIVE/ACTIVE
           pill on the right. */
        (isAndroidNative()
          ? (() => {
              var granted = false;
              try {
                var ps = window.AndroidBridge && typeof window.AndroidBridge.getPermissionStatus === "function"
                  ? window.AndroidBridge.getPermissionStatus() : null;
                if (ps) { var o = JSON.parse(ps) || {}; granted = !!o.accessibility; }
              } catch (e) {}
              var on = granted;
              return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px">' +
                '<button class="lt-tool-close" data-lt-action="close" style="height:40px;padding:0 14px">\u2190 Back</button>' +
                '<span style="font-size:10px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;padding:6px 14px;border-radius:999px;background:' + (on ? '#DCFCE7;color:#166534' : '#FEE2E2;color:#991B1B') + ';white-space:nowrap">' + (on ? "\u25CF ACTIVE" : "\u25CF INACTIVE") + '</span>' +
              '</div>';
            })()
          : '') +
        toolHeader("Doom scroll stopper", "Reels and shorts watched.", isAndroidNative() ? false : undefined) +
        '<div style="margin:0 0 12px;min-height:0">' +
          (total > 0 ? '<div style="font-size:28px;font-weight:800;font-variant-numeric:tabular-nums;color:#111827;margin-bottom:4px;">' + total + '</div>' : '') +
          emptyHint +
        '</div>' +
        '<div style="display:flex;gap:6px;margin:0 0 12px;">' +
          seg("day", "Today") + seg("week", "This week") +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">' +
          sorted.map(function (a) {
            var n = Number(apps[a.key] || 0) || 0;
            return '<div style="display:flex;align-items:center;justify-content:center;gap:10px;border:1px solid hsl(var(--border));border-radius:0;padding:12px 10px;background:hsl(var(--card));clip-path:polygon(7% 0%,100% 0%,93% 100%,0% 100%);min-width:0;overflow:hidden">' +
              '<div style="width:34px;height:34px;border-radius:6px;background:' + a.bg + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;">' + doomLogo(a.key, a.color) + '</div>' +
              '<span style="font-size:18px;font-weight:700;color:' + (n > 0 ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))') + ';">' + n + '</span>' +
            '</div>';
          }).join("") +
        '</div>' +
      '</div>';

    var btns = activeOverlay.querySelectorAll("[data-doom-mode]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        _doomMode = this.getAttribute("data-doom-mode");
        renderDoomScroll();
      });
    }
  }

  function renderWasteBudget() {
    var cfg = readJson(WASTE_BUDGET_KEY, { minutes: 45 });
    var wasteMin = computeWasteMinutesToday();
    /* Reaching the limit IS over — same rule the alert uses everywhere else. */
    var over = wasteMin >= cfg.minutes;
    /* Owner often reports "the budget never came" — show the exact live
       grant state (this tool opens normally without pretending) plus a
       test-alert button so it can be verified right here. */
    var permSummary = "Native permission state unknown.";
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getPermissionStatus === "function") {
        var ps = window.AndroidBridge.getPermissionStatus();
        if (typeof ps === "string") ps = JSON.parse(ps);
        if (ps) {
          permSummary = "Notifications: " + (ps.notifications ? "granted" : "NOT granted") +
            " \u00B7 Display over other apps: " + (ps.overlay ? "granted" : "NOT granted") +
            " \u00B7 Accessibility: " + (ps.accessibility ? "on" : "off");
        }
      } else {
        permSummary = "This tool works fully in the Android app.";
      }
    } catch (e) { permSummary = "Could not read permission state."; }

    /* Whether a full-screen alert can actually reach the screen. Checked when
       the tool opens, so the user is asked BEFORE the first alert instead of
       being told afterwards that it failed. */
    var popup = { ready: true, miui: false, blocked: false };
    try {
      var psPop = window.AndroidBridge && window.AndroidBridge.getPermissionStatus
        ? window.AndroidBridge.getPermissionStatus() : null;
      if (typeof psPop === "string") psPop = JSON.parse(psPop);
      var canOverlayNow = !!(psPop && psPop.overlay);
      var canA11yNow = !!(psPop && psPop.accessibility);
      popup.miui = !!(window.AndroidBridge && window.AndroidBridge.isMiuiDevice
        && window.AndroidBridge.isMiuiDevice());
      popup.blocked = !!(window.AndroidBridge && window.AndroidBridge.getPopupBlocked
        && window.AndroidBridge.getPopupBlocked());
      popup.ready = (canOverlayNow || canA11yNow) && !popup.blocked;
    } catch (e) {}

    var puAlerts = readJson("lt_perm_use_v1", {});
    var alertsActive = !!(psPop && psPop.notifications
        && (psPop.overlay || psPop.accessibility) && psPop.popup)
        && puAlerts.notifications !== false && puAlerts.overlay !== false
        && !popup.blocked;

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Time Waste Budget", "Set a daily limit for Time Waste and get an alert when you go over.") +
        '<div class="lt-tool-card" data-lt-waste-live style="text-align:center;' + (over ? "background:#FEF2F2;border-color:#FCA5A5;" : "") + '">' +
          '<p class="lt-card-title">Today\u2019s waste time</p>' +
          '<div data-lt-waste-mins style="font-size:36px;font-weight:800;color:' + (over ? "#DC2626" : "#111827") + ';">' + fvFormatMinutes(wasteMin) + '</div>' +
          '<p data-lt-waste-status style="color:' + (over ? "#DC2626" : "#6B7280") + ';font-weight:' + (over ? "700" : "400") + ';">' +
            (over ? "\u26A0\uFE0F Over your " + cfg.minutes + " min budget!" : "Budget: " + cfg.minutes + " min/day") +
          '</p>' +
        '</div>' +
        (popup.ready ? '' :
          '<div class="lt-tool-card" style="background:#FEF2F2;border-color:#FCA5A5">' +
            '<p class="lt-card-title" style="color:#B91C1C">Full-screen alert is off</p>' +
            '<p style="font-size:12px;color:#7F1D1D;margin:0 0 10px;line-height:1.45">' +
              (popup.miui
                ? 'Xiaomi blocks popups from the background until you turn on \u201COpen new windows while running in the background\u201D in Other permissions. One switch \u2014 without it you only get a notification.'
                : 'Allow \u201CDisplay over other apps\u201D for Minutics so the alert can appear on top of other apps.') +
            '</p>' +
            '<button type="button" data-lt-waste-fix class="lt-tool-primary" style="width:100%">Turn on popup alerts</button>' +
          '</div>') +
        '<div class="lt-tool-card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
            '<div>' +
              '<p class="lt-card-title">Alerts</p>' +
              '<p style="font-size:11.5px;color:#6B7280;margin:3px 0 0;line-height:1.45">Full-screen alert + notification when your Time Waste minutes reach the budget. Resets at midnight.</p>' +
            '</div>' +
            '<span style="flex:none;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:800;white-space:nowrap;background:' +
              (alertsActive ? '#DCFCE7;color:#157347' : '#FEE2E2;color:#B91C1C') + '">' +
              (alertsActive ? 'Active' : 'Not active') +
            '</span>' +
          '</div>' +
        '</div>' +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Daily budget</p>' +
          '<form data-lt-waste-form>' +
            '<div class="lt-calc-grid">' + field("Minutes / day", "minutes", cfg.minutes, "e.g. 45", "number") + '</div>' +
            '<div class="lt-form-actions"><button class="lt-tool-primary" type="submit">Save Budget</button></div>' +
          '</form>' +
        '</div>' +
      '</div>';

    activeOverlay.querySelector("[data-lt-waste-form]").addEventListener("submit", function (e) {
      e.preventDefault();
      var minutes = Math.max(1, Number(this.querySelector('[name="minutes"]').value) || 45);
      var old = Number((cfg && cfg.minutes) || 45);
      writeJson(WASTE_BUDGET_KEY, { minutes: minutes });
      /* Raising the limit clears today's "already alerted / blocked" state,
         so the alert can fire again when the NEW limit is crossed and the
         activity gate stops saying "budget over" while there is time left. */
      if (minutes !== old) {
        try { localStorage.removeItem("lt_waste_blocked_v1"); } catch (e) {}
        _wasteNotifiedDay = "";
        _wasteNotifiedLimit = 0;
        writeJson(WASTE_NOTIFIED_DAY_KEY, "");
        writeJson(WASTE_NOTIFIED_LIMIT_KEY, 0);
        /* Give native the exact current numbers in ONE call. Clearing native
           counters and waiting for the next sync used to lose wasteSince, so
           a still-running timer stopped projecting and never re-alerted. */
        try {
          if (window.AndroidBridge && window.AndroidBridge.setWasteBudget) {
            window.AndroidBridge.setWasteBudget(minutes, wasteRunningStart(),
                wasteBaseMinutesToday(), localDayKey());
          }
        } catch (e) {}
        syncNotifStateBridge(true);
      }
      renderWasteBudget();
    });
    /* Proactive setup: take the user straight to the one switch that makes
       the popup possible, instead of hoping they tap a notification later. */
    var fixPopupBtn = activeOverlay.querySelector("[data-lt-waste-fix]");
    if (fixPopupBtn) fixPopupBtn.addEventListener("click", function () {
      try {
        if (popup.miui && window.AndroidBridge && window.AndroidBridge.openOemPopupSettings) {
          window.AndroidBridge.openOemPopupSettings();
        } else if (window.AndroidBridge && window.AndroidBridge.openPermissionSetting) {
          window.AndroidBridge.openPermissionSetting("overlay");
        }
      } catch (e) {}
      /* They are about to grant it — drop the stale failure flag so the card
         disappears once they come back. */
      try {
        if (window.AndroidBridge && window.AndroidBridge.clearPopupBlocked) {
          window.AndroidBridge.clearPopupBlocked();
        }
      } catch (e) {}
    });
    /* Keep the number live while this card is on screen, but only pay
       the cost of ticking (re-reading storage) when a waste timer is
       actually running — a flat number doesn't need to redraw every
       second, and doing so was adding needless work on every tap. */
    if (_wasteBudgetTimer) clearInterval(_wasteBudgetTimer);
    var pendingNow = readJson(PENDING_TIMER_CAT_KEY, null);
    var runningNow = Number(readJson(RUNNING_TIMER_KEY, 0));
    var waitingOnLiveTimer = pendingNow && pendingNow.category && WASTE_CATEGORIES.indexOf(pendingNow.category) !== -1 && runningNow > 0;
    if (waitingOnLiveTimer) {
      _wasteBudgetTimer = setInterval(function () {
        var card = activeOverlay && activeOverlay.querySelector("[data-lt-waste-live]");
        if (!card) { clearInterval(_wasteBudgetTimer); _wasteBudgetTimer = null; return; }
        var p = readJson(PENDING_TIMER_CAT_KEY, null);
        var r = Number(readJson(RUNNING_TIMER_KEY, 0));
        if (!(p && p.category && WASTE_CATEGORIES.indexOf(p.category) !== -1 && r > 0)) {
          clearInterval(_wasteBudgetTimer); _wasteBudgetTimer = null; return;
        }
        var cfgNow = readJson(WASTE_BUDGET_KEY, { minutes: 45 });
        var minsNow = computeWasteMinutesToday();
        var overNow = minsNow >= cfgNow.minutes;
        card.style.background = overNow ? "#FEF2F2" : "";
        card.style.borderColor = overNow ? "#FCA5A5" : "";
        var minsEl = card.querySelector("[data-lt-waste-mins]");
        if (minsEl) { minsEl.style.color = overNow ? "#DC2626" : "#111827"; minsEl.textContent = fvFormatMinutes(minsNow); }
        var statusEl = card.querySelector("[data-lt-waste-status]");
        if (statusEl) {
          statusEl.style.color = overNow ? "#DC2626" : "#6B7280";
          statusEl.style.fontWeight = overNow ? "700" : "400";
          statusEl.textContent = overNow ? ("\u26A0\uFE0F Over your " + cfgNow.minutes + " min budget!") : ("Budget: " + cfgNow.minutes + " min/day");
        }
      }, 2000);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE — Streaks & Badges page (surfaces the existing self-dev streak
     tracked in STREAK_KEY, plus tiered badges).
  ══════════════════════════════════════════════════════════════════════════ */

  var STREAK_BADGE_TIERS = [
    { days: 7,  name: "7-Day Focus Warrior" },
    { days: 14, name: "14-Day Time Master" },
    { days: 30, name: "30-Day Life Champion" }
  ];

  /* ── Time Waste budget: over-limit notification (once per budget day) ──
     Runs app-wide, not just while the budget tool is open. The budget
     window itself resets at local midnight every 24h (localDayKey above),
     so each new local day re-arms the alert. */
  var WASTE_NOTIFIED_DAY_KEY = "lt_waste_notified_day_v1";
  var WASTE_NOTIFIED_LIMIT_KEY = "lt_waste_notified_limit_v1";
  var _wasteNotifiedDay = readJson(WASTE_NOTIFIED_DAY_KEY, "");
  var _wasteNotifiedLimit = Number(readJson(WASTE_NOTIFIED_LIMIT_KEY, 0)) || 0;
  /* Once-per-day in-app hint when the popup permission is missing. */
  var _overlayHintDay = "";
  var _popupBlockedHintDay = "";

  function notifyWasteOver(mins, limit) {
    var body = "You've spent " + mins + " min on Time Waste \u2014 your " + limit + " min daily limit is crossed. Resets at midnight.";
    var sent = false;
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.showNotification === "function") {
        window.AndroidBridge.showNotification("Time Waste budget exceeded", body);
        sent = true;
      }
    } catch (e) {}
    if (!sent) {
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification("Time Waste budget exceeded", { body: body });
          sent = true;
        }
      } catch (e) {}
    }
    if (!sent) {
      /* In-app banner fallback so the alert is never silently dropped. */
      try {
        var b = document.createElement("div");
        b.style.cssText = "position:fixed;left:12px;right:12px;top:calc(10px + env(safe-area-inset-top,0px));z-index:2147483647;background:#DC2626;color:#fff;padding:12px 14px;border-radius:14px;font:700 13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.35);transform:translateY(-140%);transition:transform .3s ease";
        b.textContent = "\u26A0\uFE0F " + body;
        document.body.appendChild(b);
        requestAnimationFrame(function () { b.style.transform = "translateY(0)"; });
        setTimeout(function () {
          b.style.transform = "translateY(-140%)";
          setTimeout(function () { try { b.remove(); } catch (e) {} }, 400);
        }, 5200);
      } catch (e) {}
    }
  }

  /* Native rejected both popup window types (MIUI/HyperOS background-popup
     toggle off). Show a persistent, one-tap fix banner instead of leaving the
     user with a notification. */
  function showPopupBlockedBanner() {
    try {
      if (document.getElementById("lt-popup-blocked")) return;
      var miui = false;
      try {
        miui = !!(window.AndroidBridge && window.AndroidBridge.isMiuiDevice
          && window.AndroidBridge.isMiuiDevice());
      } catch (e) {}
      var b = document.createElement("div");
      b.id = "lt-popup-blocked";
      b.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483647;background:#111114;color:#fff;padding:13px 14px;border-radius:16px;box-shadow:0 12px 30px rgba(0,0,0,.42);font:600 12.5px/1.4 Inter,system-ui,sans-serif;display:flex;gap:10px;align-items:center";
      var txt = document.createElement("div");
      txt.style.flex = "1";
      txt.textContent = miui
        ? "Popup blocked by Xiaomi. Enable \"Open new windows while running in the background\" in App info \u2192 Other permissions."
        : "Popup blocked. Allow \"Display over other apps\" for Minutics.";
      /* Show the real addView failure so a report is exact instead of a guess. */
      try {
        var perr = window.AndroidBridge && window.AndroidBridge.getPopupError
          ? String(window.AndroidBridge.getPopupError() || "") : "";
        if (perr) {
          var sub = document.createElement("div");
          sub.style.cssText = "margin-top:5px;font:500 10.5px/1.35 ui-monospace,monospace;color:#8B95AD;word-break:break-word";
          sub.textContent = perr;
          txt.appendChild(sub);
        }
      } catch (e) {}
      var fix = document.createElement("button");
      fix.type = "button";
      fix.textContent = "Fix";
      fix.style.cssText = "flex:none;background:#C0392B;color:#fff;border:0;border-radius:10px;padding:9px 14px;font:800 12px Inter,system-ui,sans-serif";
      fix.onclick = function () {
        try {
          if (window.AndroidBridge && window.AndroidBridge.openOemPopupSettings) {
            window.AndroidBridge.openOemPopupSettings();
          }
        } catch (e) {}
        try {
          if (window.AndroidBridge && window.AndroidBridge.clearPopupBlocked) {
            window.AndroidBridge.clearPopupBlocked();
          }
        } catch (e) {}
        try { b.remove(); } catch (e) {}
      };
      var x = document.createElement("button");
      x.type = "button";
      x.textContent = "\u2715";
      x.setAttribute("aria-label", "Dismiss");
      x.style.cssText = "flex:none;background:transparent;color:#9CA3AF;border:0;font:700 16px Inter,system-ui,sans-serif;padding:4px 6px";
      x.onclick = function () { try { b.remove(); } catch (e) {} };
      b.appendChild(txt);
      b.appendChild(fix);
      b.appendChild(x);
      document.body.appendChild(b);
    } catch (e) {}
  }

  (function startWasteBudgetWatch() {
    var check = function () {
      try {
        var cfg = readJson(WASTE_BUDGET_KEY, { minutes: 45 });
        if (!cfg || !(cfg.minutes > 0)) return;
        var day = localDayKey();
        var mins = computeWasteMinutesToday();
        /* Native is authoritative for the latch (day + LIMIT). */
        var nativeDay = nativeWasteNotifiedDay();
        var nativeLimit = 0;
        try {
          if (window.AndroidBridge && window.AndroidBridge.getNotificationLastWasteLimit) {
            nativeLimit = Number(window.AndroidBridge.getNotificationLastWasteLimit()) || 0;
          }
        } catch (e) {}
        /* Keep the native latch mirrored for the NOTIFICATION state shown in
           Settings, but do NOT use it to suppress the in-app popup. The
           background alarm's popup can be missed when the app was closed; the
           crossing must still produce a popup when the user is looking at the
           app and hits the limit. The JS popup latch (below) is authoritative
           for the on-screen alert. */
        if (nativeDay >= day && nativeLimit > 0) {
          writeJson(WASTE_NOTIFIED_DAY_KEY, nativeDay);
          writeJson(WASTE_NOTIFIED_LIMIT_KEY, nativeLimit);
        }
        if (mins >= cfg.minutes) {
          /* Gate is keyed to the LIMIT, not the day — raising it reopens. */
          try { localStorage.setItem("lt_waste_blocked_v1", String(cfg.minutes)); } catch (e) {}
          if (_wasteNotifiedDay !== day || _wasteNotifiedLimit !== cfg.minutes) {
            _wasteNotifiedDay = day;
            _wasteNotifiedLimit = cfg.minutes;
            writeJson(WASTE_NOTIFIED_DAY_KEY, day);
            writeJson(WASTE_NOTIFIED_LIMIT_KEY, cfg.minutes);
            /* When the user is INSIDE Minutics, do NOT open a popup/Activity —
               that stole focus and closed the app. Only post the notification;
               the full-screen alert is reserved for when the app is in the
               background/closed (native alarm path). Web/desktop has no native
               popup, so it still uses the in-page notification there. */
            var hasNative = false;
            try { hasNative = !!(window.AndroidBridge && window.AndroidBridge.isOfficialApp); } catch (e) {}
            if (!hasNative) notifyWasteOver(mins, cfg.minutes);
            syncNotifStateBridge(true);
          }
          /* If the popup grant is missing, say so in-app instead of letting
             the user think the alert was "notification only" by design.
             The accessibility service can draw its own overlay type, so it
             is a valid fallback when SAW is off. */
          if (_overlayHintDay !== day) {
            var ps = readPermStatus();
            if (ps && !ps.overlay && !ps.accessibility) {
              _overlayHintDay = day;
              var miuiNow = false;
              try {
                miuiNow = !!(window.AndroidBridge && window.AndroidBridge.isMiuiDevice
                  && window.AndroidBridge.isMiuiDevice());
              } catch (e) {}
              ltToast(miuiNow
                ? "Enable \"Open new windows while running in the background\" in App info → Other permissions"
                : "Turn on \"Display over other apps\" for Minutics to see the popup");
            }
          }
        }
        /* Native sets this when BOTH window types were rejected. Offer a
           one-tap path to the OEM screen that unblocks it. Checked outside
           the over-budget branch so it also shows after the budget is raised. */
        if (_popupBlockedHintDay !== day) {
          var blocked = false;
          try {
            if (window.AndroidBridge && window.AndroidBridge.getPopupBlocked) {
              blocked = !!window.AndroidBridge.getPopupBlocked();
            }
          } catch (e) {}
          if (blocked) {
            _popupBlockedHintDay = day;
            showPopupBlockedBanner();
          }
        }
        /* Keep native state warm while the app lives on. Throttled (false) so
           a 5s watcher tick does not write prefs every time — the crossing
           alarm is still re-armed on every actual sync. */
        syncNotifStateBridge(false);
      } catch (e) {}
    };
    setInterval(check, 5000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
    setTimeout(check, 2000);
  })();
  /* TimeWasteGuard overlay → see charge in Account: open the tool too.
     The native overlay writes lt_overlay_open_tool=wastebudget when tapped. */
  (function watchOverlayOpenTool() {
    var KEY = "lt_overlay_open_tool";
    var AT_KEY = "lt_overlay_open_tool_at";
    var MAX_AGE = 30000;

    function openBudgetTool() {
      try {
        if (typeof openOverlay !== "function" || typeof renderWasteBudget !== "function") return false;
        if (window.__ltDeepLinkOpen) return true;
        window.__ltDeepLinkOpen = true;
        window.__ltDeepLinkUntil = Date.now() + 8000;
        /* The alert can arrive within the first seconds of a cold start while
           the coded splash is still animating. Dismiss it FIRST so opening the
           tool never leaves a half-finished splash sitting behind (and so a
           Back press can't reveal it again). */
        try {
          if (typeof window.__ltSplashDismiss === "function") window.__ltSplashDismiss();
        } catch (e) {}
        openOverlay(renderWasteBudget);
        /* Keep the marker until the tool is CONFIRMED on screen. A reload or
           a late popstate can otherwise close it while we have already
           cleared the marker — that was the intermittent failure. */
        setTimeout(function () {
          var root = document.getElementById("lt-overlay-root");
          var open = !!(root && root.querySelector("[data-lt-waste-form]"));
          if (open) {
            try { localStorage.removeItem(KEY); localStorage.removeItem(AT_KEY); } catch (e) {}
          }
          window.__ltDeepLinkOpen = false;
        }, 1200);
        return true;
      } catch (e) {
        window.__ltDeepLinkOpen = false;
        return false;
      }
    }

    function openFocusToolFromAlert() {
      try {
        if (typeof openOverlay !== "function" || typeof renderFocusMode !== "function") return false;
        if (window.__ltDeepLinkOpen) return true;
        window.__ltDeepLinkOpen = true;
        window.__ltDeepLinkUntil = Date.now() + 8000;
        try { if (typeof window.__ltSplashDismiss === "function") window.__ltSplashDismiss(); } catch (e) {}
        openOverlay(renderFocusMode);
        setTimeout(function () {
          var root = document.getElementById("lt-overlay-root");
          if (root && root.querySelector("[data-lt-focus-clock]")) {
            try { localStorage.removeItem(KEY); localStorage.removeItem(AT_KEY); } catch (e) {}
          }
          window.__ltDeepLinkOpen = false;
        }, 1200);
        return true;
      } catch (e) { window.__ltDeepLinkOpen = false; return false; }
    }

    window.__ltOpenTool = function (t) {
      if (t !== "wastebudget" && t !== "focus" && t !== "formulas") return false;
      try {
        localStorage.setItem(KEY, t);
        localStorage.setItem(AT_KEY, String(Date.now()));
      } catch (e) {}
      if (t === "formulas") { try { openOverlay(renderFormulas); } catch (e) {} return true; }
      return t === "focus" ? openFocusToolFromAlert() : openBudgetTool();
    };

    function tick() {
      try {
        var t = localStorage.getItem(KEY);
        if (!t) return;
        var at = Number(localStorage.getItem(AT_KEY) || 0);
        if (at && Date.now() - at > MAX_AGE) {
          localStorage.removeItem(KEY);
          localStorage.removeItem(AT_KEY);
          return;
        }
        if (t === "wastebudget") openBudgetTool();
        else if (t === "focus") openFocusToolFromAlert();
      } catch (e) {}
    }
    setInterval(tick, 600);
    setTimeout(tick, 100);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
  })();

  /* ── Primary tool actions turn green for ~3.5s after they succeed ──
     Tools save synchronously to localStorage, so a successful action is
     always confirmed. Covers EVERY confirmation-style label — Save,
     Save & Calculate, Calculate, Calculate Freedom, Show Time Cost,
     Add expense, Save Budget … (the old version only matched labels
     containing "save", so Calculate buttons gave no feedback at all and
     felt like the tool just refreshed). Most tools re-render their
     innerHTML on action, so the flash starts one tick later and re-finds
     the new button by id first, then by its original label. */
  /* Tools call this when an action FAILS validation (nothing was saved) so
     the green confirmation flash below is suppressed for that tap. */
  function ltToolActionFail() {
    try { window.__ltToolFailStamp = Date.now(); } catch (e) {}
  }

  document.addEventListener("click", function (e) {
    try {
      var btn = e.target && e.target.closest && e.target.closest("button.lt-tool-primary");
      if (!btn || btn.disabled) return;
      if (!btn.closest("#lt-overlay-root")) return;
      if (btn.getAttribute("data-lt-flashing")) return;
      var label = (btn.textContent || "").trim();
      if (!label || !/save|calculat|show|project|add|apply/i.test(label)) return;
      btn.setAttribute("data-lt-flashing", "1");
      var btnId = btn.id;
      var t0 = Date.now();
      setTimeout(function () {
        /* A validation failure in the tool's handler (they run right after
           this capture listener) means nothing was saved — no green flash. */
        var failAt = 0;
        try { failAt = Number(window.__ltToolFailStamp) || 0; } catch (err) {}
        if (failAt >= t0) {
          if (btn.isConnected) btn.removeAttribute("data-lt-flashing");
          return;
        }
        var overlay = document.getElementById("lt-overlay-root");
        var next = null;
        if (btnId) {
          var byId = document.getElementById(btnId);
          if (byId && byId.classList.contains("lt-tool-primary") && byId.closest("#lt-overlay-root")) next = byId;
        }
        if (!next && overlay) {
          var cands = overlay.querySelectorAll("button.lt-tool-primary");
          for (var i = 0; i < cands.length; i++) {
            if ((cands[i].textContent || "").trim().indexOf(label) === 0) { next = cands[i]; break; }
          }
          if (!next && cands.length === 1) next = cands[0];
        }
        if (!next) {
          if (btn.isConnected) btn.removeAttribute("data-lt-flashing");
          return;
        }
        var prevBg = next.style.background, prevColor = next.style.color, prevShadow = next.style.boxShadow;
        next.setAttribute("data-lt-flashing", "1");
        next.style.background = "#16A34A";
        next.style.color = "#fff";
        next.style.boxShadow = "0 6px 18px rgba(22,163,74,.35)";
        if (/save/i.test(label)) next.textContent = "Saved \u2713";
        else next.textContent = label + " \u2713";
        setTimeout(function () {
          next.style.background = prevBg;
          next.style.color = prevColor;
          next.style.boxShadow = prevShadow;
          next.textContent = label;
          next.removeAttribute("data-lt-flashing");
        }, 3500);
      }, 150);
    } catch (e2) {}
  }, true);

  function renderStreaksBadges() {
    var streak = readJson(STREAK_KEY, { lastDate: "", count: 0 });

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Streaks & Badges", "Your self-development streak and the badges you\u2019ve unlocked.") +
        '<div class="lt-tool-card" style="text-align:center;">' +
          '<div style="font-size:40px;">\uD83D\uDD25</div>' +
          '<div style="font-size:32px;font-weight:800;">' + (streak.count || 0) + ' day' + (streak.count === 1 ? "" : "s") + '</div>' +
          '<p style="color:#6B7280;">Consecutive days with 1hr+ self-development</p>' +
        '</div>' +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Badges</p>' +
          STREAK_BADGE_TIERS.map(function (t) {
            var earned = (streak.count || 0) >= t.days;
            return '<div class="lt-history-row" style="' + (earned ? "" : "opacity:.45;") + '"><span>' + (earned ? "\uD83C\uDFC6" : "\uD83D\uDD12") + ' ' + escapeHtml(t.name) + '</span><strong>' + t.days + 'd</strong></div>';
          }).join("") +
        '</div>' +
      '</div>';
  }

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE 5 — Achievements: meaningful milestones computed from real
     tracked data (not arbitrary badges).
  ══════════════════════════════════════════════════════════════════════════ */

  function computeAchievementStats() {
    var db = readJson(LOCAL_DB_KEY, { activities: [], blocks: [] });
    var activities = Array.isArray(db.activities) ? db.activities : [];
    var blocks = Array.isArray(db.blocks) ? db.blocks : [];
    var actById = {};
    activities.forEach(function (a) { actById[a.id] = a; });

    var learnRe = /learn|study|studying|course|read|book|class|tutorial/i;
    var fitRe   = /gym|work\s?out|running?|exercise|fitness|yoga|walk|sport|swim|cycl/i;

    var totalSeconds = 0, learningSeconds = 0, fitnessSeconds = 0;
    var datesSet = {};

    blocks.forEach(function (b) {
      if (!b.startTime) return;
      var start = new Date(b.startTime).getTime();
      var end = b.endTime ? new Date(b.endTime).getTime() : Date.now();
      var secs = Math.max(0, Math.floor((end - start) / 1000));
      totalSeconds += secs;
      var act = actById[b.activityId];
      var name = (act && act.name) || "";
      if (learnRe.test(name)) learningSeconds += secs;
      if (fitRe.test(name)) fitnessSeconds += secs;
      datesSet[new Date(b.startTime).toISOString().slice(0, 10)] = true;
    });

    var dates = Object.keys(datesSet).sort();
    var longestStreak = 0, currentRun = 0, prevDate = null;
    dates.forEach(function (d) {
      if (prevDate) {
        var diffDays = Math.round((new Date(d) - new Date(prevDate)) / 86400000);
        currentRun = diffDays === 1 ? currentRun + 1 : 1;
      } else {
        currentRun = 1;
      }
      if (currentRun > longestStreak) longestStreak = currentRun;
      prevDate = d;
    });

    return {
      totalHours: totalSeconds / 3600,
      learningHours: learningSeconds / 3600,
      fitnessHours: fitnessSeconds / 3600,
      consecutiveDays: longestStreak,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     BUCKET LIST — dreams & goals stored in local device storage
  ══════════════════════════════════════════════════════════════════════════ */
  var BUCKET_KEY = "lt_bucket_list_v1";

  function bucketItems() { return readJson(BUCKET_KEY, []); }
  function saveBucketItems(items) { writeJson(BUCKET_KEY, items); }

  function renderBucketList() {
    function openAddSheet() {
      var sheet = document.getElementById("lt-bl-sheet");
      var overlay = document.getElementById("lt-bl-sheet-overlay");
      var fab = document.getElementById("lt-bl-fab");
      if (!sheet || !overlay) return;
      /* Hide the FAB while the sheet is open — the sheet has its own CTA. */
      if (fab) fab.style.display = "none";
      /* Force the backdrop on. */
      overlay.style.display = "block";
      overlay.style.pointerEvents = "auto";
      overlay.style.opacity = "1";
      /* Hidden start, then animate in — the transition MUST start from a
         distinct frame so it actually plays. */
      sheet.style.transform = "translateY(110%)";
      sheet.style.transition = "transform .35s cubic-bezier(.32,.72,0,1)";
      void sheet.offsetHeight;
      requestAnimationFrame(function () {
        sheet.style.transform = "translateY(0)";
      });
      setTimeout(function () {
        var inp = document.getElementById("lt-bl-input");
        if (inp) inp.focus();
      }, 160);
    }
    function closeAddSheet() {
      var sheet = document.getElementById("lt-bl-sheet");
      var overlay = document.getElementById("lt-bl-sheet-overlay");
      var fab = document.getElementById("lt-bl-fab");
      if (!sheet || !overlay) return;
      sheet.style.transform = "translateY(110%)";
      overlay.style.opacity = "0";
      /* pointer-events off so nobody can tap through, and check with display so
         it actually disappears from the AX tree. */
      overlay.style.pointerEvents = "none";
      overlay.style.display = "none";
      if (fab) fab.style.display = "";
    }

    function rebuild() {
      var items = bucketItems();
      activeOverlay.innerHTML =
        '<div class="lt-tool-shell" style="padding-bottom:120px">' +
          toolHeader("Bucket List", "Your dreams and goals \u2014 check them off as you live them.") +
          '<div id="lt-bl-list">' +
            (items.length === 0
              ? '<div style="text-align:center;padding:32px 16px"><div style="font-size:40px;margin-bottom:8px">\u2728</div><p style="color:hsl(var(--muted-foreground));font-size:14px;margin:0">No dreams yet.<br>Tap the button below to add your first dream.</p></div>'
              : items.map(function (item) {
                  var dateStr = item.date ? '<span style="flex-shrink:0;font-size:11px;color:hsl(var(--muted-foreground));display:inline-flex;align-items:center;gap:4px">\uD83D\uDCC5 ' + escapeHtml(item.date) + '</span>' : "";
                  return (
                    '<div class="lt-tool-card" style="display:flex;align-items:center;gap:10px;opacity:' + (item.done ? ".55" : "1") + ';margin-bottom:10px">' +
                      '<button type="button" data-bl-done="' + item.id + '" style="flex-shrink:0;width:24px;height:24px;border-radius:50%;border:2px solid ' + (item.done ? "#22c55e" : "hsl(var(--border))") + ';background:' + (item.done ? "#22c55e" : "transparent") + ';cursor:pointer;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;font-weight:900;padding:0;line-height:0">' + (item.done ? "\u2713" : "") + '</button>' +
                      '<div style="flex:1;min-width:0">' +
                        '<div style="font-size:15px;font-weight:600;color:hsl(var(--foreground));line-height:1.35;text-decoration:' + (item.done ? "line-through" : "none") + '">' + escapeHtml(item.text) + '</div>' +
                        (dateStr ? '<div style="margin-top:4px">' + dateStr + '</div>' : '') +
                      '</div>' +
                      '<button type="button" data-bl-del="' + item.id + '" style="flex-shrink:0;border:none;background:none;color:#dc2626;font-size:20px;cursor:pointer;line-height:1;padding:4px;opacity:.85">\u00d7</button>' +
                    '</div>'
                  );
                }).join("")
            ) +
          '</div>' +
        '</div>' +
        /* Bottom sheet — same pattern as My Tasks: lt-tasks-sheet on the
           panel + absolute backdrop for the tap-outside-to-close surface. */
        '<div id="lt-bl-sheet-overlay" style="position:fixed;inset:0;background:rgba(0,0,0,.4);opacity:0;pointer-events:none;display:none;transition:opacity .3s ease;z-index:90"></div>' +
        '<div class="lt-tasks-sheet" id="lt-bl-sheet" style="position:fixed;bottom:0;left:0;right:0;z-index:100;max-width:480px;margin:0 auto">' +
          '<div class="lt-sheet-grip" style="width:44px;height:4px;border-radius:99px;background:hsl(var(--mutedForeground,rgba(0,0,0,.16)));margin:0 auto 16px;"></div>' +
          '<p style="font-size:18px;font-weight:800;color:hsl(var(--foreground));margin:0 0 4px">Add a dream</p>' +
          '<input id="lt-bl-input" type="text" placeholder="Sky-diving, learn sitar, see the Taj Mahal..." style="width:100%;box-sizing:border-box;border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));border-radius:12px;padding:12px 14px;font-size:15px;font-family:inherit;outline:none;margin-top:4px">' +
          '<div style="display:flex;gap:8px;align-items:center;margin:12px 0 16px">' +
            '<label style="font-size:12px;font-weight:600;color:hsl(var(--muted-foreground))">Target date (optional)</label>' +
            '<input id="lt-bl-date" type="date" style="border:1px solid hsl(var(--border));background:hsl(var(--background));color:hsl(var(--foreground));border-radius:8px;padding:7px 10px;font-size:13px;font-family:inherit;outline:none">' +
          '</div>' +
          '<div class="lt-form-actions" style="gap:10px;justify-content:flex-end;flex-wrap:nowrap;margin-top:6px">' +
            '<button class="lt-tool-secondary" type="button" id="lt-bl-cancel" style="flex:1 1 auto;min-width:0">Cancel</button>' +
            '<button class="lt-tool-primary" type="button" id="lt-bl-save" style="flex:1 1 auto;min-width:0">Add dream</button>' +
          '</div>' +
        '</div>' +
        /* Floating +Add button */
        '<button type="button" id="lt-bl-fab" style="position:fixed;right:18px;bottom:calc(22px + env(safe-area-inset-bottom,0px));z-index:100;width:60px;height:60px;border-radius:50%;border:none;background:#111114;color:#fff;font-size:26px;line-height:1;cursor:pointer;box-shadow:0 10px 26px rgba(0,0,0,.28);">+</button>';

      var fab = document.getElementById("lt-bl-fab");
      var overlay = document.getElementById("lt-bl-sheet-overlay");
      var sheet = document.getElementById("lt-bl-sheet");
      if (fab) fab.addEventListener("click", openAddSheet);
      if (overlay) overlay.addEventListener("click", closeAddSheet);
      function setOpen(open) {
        if (open) openAddSheet();
        else closeAddSheet();
      }
      var cancelBtn = document.getElementById("lt-bl-cancel");
      if (cancelBtn) cancelBtn.addEventListener("click", function () { closeAddSheet(); });
      var saveBtn = document.getElementById("lt-bl-save");
      if (saveBtn) saveBtn.addEventListener("click", function () {
        var inp = document.getElementById("lt-bl-input");
        var datI = document.getElementById("lt-bl-date");
        var text = (inp && inp.value.trim()) || "";
        if (!text) { if (inp) inp.style.borderColor = "#dc2626"; return; }
        var items2 = bucketItems();
        items2.unshift({ id: genId(), text: text, date: datI && datI.value ? datI.value : "", done: false, createdAt: new Date().toISOString() });
        saveBucketItems(items2);
        rebuild();
        openAddSheet();
      });
      /* Inside the opened sheet, watch its visibility via inline transform
         every time rebuild replaces the DOM — sheet always starts closed. */
      setOpen(false);

      if (activeOverlay._blClickFn) {
        activeOverlay.removeEventListener("click", activeOverlay._blClickFn);
        activeOverlay._blClickFn = null;
      }
      activeOverlay._blClickFn = function (e) {
        var t = e.target; if (!t) return;
        var doneBtn = t.closest && t.closest("[data-bl-done]");
        var delBtn  = t.closest && t.closest("[data-bl-del]");
        if (doneBtn) {
          var id = doneBtn.getAttribute("data-bl-done");
          var items3 = bucketItems().map(function (it) { return it.id === id ? Object.assign({}, it, { done: !it.done }) : it; });
          saveBucketItems(items3);
          rebuild();
          return;
        }
        if (delBtn) {
          var id2 = delBtn.getAttribute("data-bl-del");
          saveBucketItems(bucketItems().filter(function (it) { return it.id !== id2; }));
          rebuild();
        }
      };
      activeOverlay.addEventListener("click", activeOverlay._blClickFn);
    }
    rebuild();
  }

  var USER_BADGES_KEY = "lt_user_badges_v1"; /* up to 3 personal badges user adds */

  function getUserBadges() { return readJson(USER_BADGES_KEY, []); }
  function saveUserBadges(b) { writeJson(USER_BADGES_KEY, b); }

  function computeAutoMilestones(stats) {
    var db    = readJson(LOCAL_DB_KEY, { activities: [] });
    var allActs = Array.isArray(db.activities) ? db.activities : [];
    /* Default (seeded) activities don’t count toward achievements */
    var acts  = allActs.filter(function (a) { return !a.isDefault; });
    var catEntries = catLogEntries();
    var hasFirstActivity = acts.length > 0;
    var hasFirstLog      = catEntries.length > 0;
    var totalTrackedDays = Object.keys((function () {
      var d = {}; catEntries.forEach(function (e) { if (e.date) d[e.date] = true; }); return d;
    })()).length;

    return [
      /* ── EASY ──────────────────────────────────────────── */
      { id:"first_act",   tier:"easy",   icon:"🎯", label:"First Activity Created",      desc:"Create your first activity",                current: hasFirstActivity ? 1 : 0,    target:1,   unit:"" },
      { id:"first_log",   tier:"easy",   icon:"📝", label:"First Time Logged",           desc:"Log time for the first time",               current: hasFirstLog ? 1 : 0,         target:1,   unit:"" },
      { id:"days3",       tier:"easy",   icon:"🔥", label:"3-Day Streak",                desc:"Track time 3 days in a row",                current: Math.min(stats.consecutiveDays, 3),  target:3,   unit:"days" },
      { id:"hr5",         tier:"easy",   icon:"⏱️", label:"5 Hours Tracked",             desc:"Track a total of 5 hours",                  current: Math.min(stats.totalHours, 5),       target:5,   unit:"h" },
      { id:"acts5",       tier:"easy",   icon:"📋", label:"5 Activities Created",        desc:"Have at least 5 activities",                current: Math.min(acts.length, 5),            target:5,   unit:"" },
      /* ── MEDIUM ─────────────────────────────────────────── */
      { id:"days7",       tier:"medium", icon:"📅", label:"7-Day Streak",                desc:"Track time 7 days in a row",                current: Math.min(stats.consecutiveDays, 7),  target:7,   unit:"days" },
      { id:"hr50",        tier:"medium", icon:"💪", label:"50 Hours Tracked",            desc:"Track a total of 50 hours",                 current: Math.min(stats.totalHours, 50),      target:50,  unit:"h" },
      { id:"learn10",     tier:"medium", icon:"📚", label:"10 Hours of Learning",        desc:"Log 10h of learning/study activities",       current: Math.min(stats.learningHours, 10),   target:10,  unit:"h" },
      { id:"days30",      tier:"medium", icon:"🗓️", label:"30-Day Streak",               desc:"Track time 30 days in a row",               current: Math.min(stats.consecutiveDays, 30), target:30,  unit:"days" },
      { id:"fit20",       tier:"medium", icon:"🏋️", label:"20 Hours of Fitness",         desc:"Log 20h of fitness/exercise activities",     current: Math.min(stats.fitnessHours, 20),    target:20,  unit:"h" },
      /* ── HARD ───────────────────────────────────────────── */
      { id:"learn100",    tier:"hard",   icon:"🎓", label:"100 Hours of Learning",       desc:"Log 100h of learning activities",            current: stats.learningHours,                 target:100, unit:"h" },
      { id:"fit500",      tier:"hard",   icon:"🏆", label:"500 Hours of Fitness",        desc:"Log 500h of fitness activities",             current: stats.fitnessHours,                  target:500, unit:"h" },
      { id:"total1000",   tier:"hard",   icon:"💎", label:"1,000 Tracked Hours",         desc:"Track a total of 1,000 hours",              current: stats.totalHours,                    target:1000,unit:"h" },
      { id:"streak365",   tier:"hard",   icon:"🌟", label:"365-Day Streak",              desc:"Track time every day for a year",           current: stats.consecutiveDays,               target:365, unit:"days" },
    ];
  }

  function renderAchievements() {
    function rebuild() {
      var stats      = computeAchievementStats();
      var milestones = computeAutoMilestones(stats);
      var userBadges = getUserBadges();

      var TIER_COLOR = { easy:"#22c55e", medium:"#f59e0b", hard:"#6366f1" };
      var TIER_LABEL = { easy:"Easy", medium:"Medium", hard:"Hard" };

      function renderMilestone(m) {
        var pct      = Math.min(100, Math.round((m.current / m.target) * 100));
        var unlocked = m.current >= m.target;
        return (
          '<div class="lt-tool-card" style="opacity:' + (unlocked ? "1" : ".85") + ';margin-bottom:8px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
              '<div style="display:flex;align-items:center;gap:8px">' +
                '<span style="font-size:20px;line-height:1">' + m.icon + '</span>' +
                '<div>' +
                  '<div style="font-weight:700;font-size:13px">' + escapeHtml(m.label) + '</div>' +
                  '<div style="font-size:11px;opacity:.6;margin-top:1px">' + escapeHtml(m.desc) + '</div>' +
                '</div>' +
              '</div>' +
              '<div style="text-align:right;flex-shrink:0;margin-left:8px">' +
                '<span style="display:inline-block;font-size:9px;font-weight:800;padding:2px 6px;border-radius:20px;background:' + TIER_COLOR[m.tier] + '22;color:' + TIER_COLOR[m.tier] + ';margin-bottom:2px">' + TIER_LABEL[m.tier] + '</span><br>' +
                (unlocked ? '<span style="color:#4cd97b;font-weight:800;font-size:12px">✓ Done</span>' : '<span style="opacity:.6;font-size:11px">' + (m.unit ? Math.floor(m.current) + ' / ' + m.target + ' ' + m.unit : (m.current >= 1 ? "Done" : "Pending")) + '</span>') +
              '</div>' +
            '</div>' +
            '<div style="height:7px;background:hsl(var(--border));border-radius:20px;overflow:hidden">' +
              '<div style="height:100%;width:' + pct + '%;background:' + (unlocked ? "#4cd97b" : TIER_COLOR[m.tier]) + ';border-radius:20px;transition:width .5s"></div>' +
            '</div>' +
          '</div>'
        );
      }

      /* Group milestones by tier */
      var byTier = { easy: [], medium: [], hard: [] };
      milestones.forEach(function (m) { byTier[m.tier].push(m); });

      /* Only show already-saved badges (with remove button) — no dashed "add" slots */
      var savedBadgesHtml = "";
      if (userBadges.length > 0) {
        savedBadgesHtml = userBadges.map(function (b, i) {
          return (
            '<div class="lt-tool-card" style="display:flex;align-items:center;gap:10px;margin-bottom:8px">' +
              '<span style="font-size:24px">' + escapeHtml(b.icon || "\uD83C\uDFC5") + '</span>' +
              '<div style="flex:1">' +
                '<div style="font-weight:700;font-size:13px">' + escapeHtml(b.name) + '</div>' +
                (b.desc ? '<div style="font-size:11px;opacity:.6">' + escapeHtml(b.desc) + '</div>' : '') +
              '</div>' +
              '<button type="button" data-badge-del="' + i + '" style="border:none;background:none;color:#ff4d4d;font-size:18px;cursor:pointer;line-height:1">\xd7</button>' +
            '</div>'
          );
        }).join("");
      }

      /* Milestone cards that are selectable (unlocked → pin/unpin, locked → error) */
      function renderSelectableMilestone(m) {
        var pct      = Math.min(100, Math.round((m.current / m.target) * 100));
        var unlocked = m.current >= m.target;
        var badges3  = getUserBadges();
        var isPinned = badges3.some(function (b) { return b.milestoneId === m.id; });
        var pinnedMark = isPinned ? ' <span style="font-size:10px;color:#4cd97b;font-weight:800">\u2605 Pinned</span>' : '';
        /* Show a lock badge on achievements the user hasn't unlocked yet */
        var lockBadge = !unlocked
          ? '<span style="display:inline-block;font-size:9px;font-weight:800;padding:2px 6px;border-radius:20px;background:rgba(150,150,150,.15);color:rgba(150,150,150,.9);margin-left:4px">\uD83D\uDD12 Locked</span>'
          : '';
        return (
          '<div class="lt-tool-card" data-milestone-id="' + m.id + '" style="opacity:' +
            (unlocked ? "1" : ".7") + ';margin-bottom:8px;cursor:' + (unlocked ? 'pointer' : 'default') + ';' +
            (isPinned ? 'border-color:#4cd97b;' : (unlocked ? 'border-color:hsl(var(--primary)/.3);' : 'border-style:dashed;')) +
          '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
              '<div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">' +
                '<span style="font-size:20px;line-height:1;flex-shrink:0">' + (unlocked ? m.icon : '\uD83D\uDD12') + '</span>' +
                '<div style="min-width:0">' +
                  '<div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHtml(m.label) + pinnedMark + '</div>' +
                  '<div style="font-size:11px;opacity:.6;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHtml(m.desc) + '</div>' +
                '</div>' +
              '</div>' +
              '<div style="text-align:right;flex-shrink:0;margin-left:8px">' +
                '<span style="display:inline-block;font-size:9px;font-weight:800;padding:2px 6px;border-radius:20px;background:' + TIER_COLOR[m.tier] + '22;color:' + TIER_COLOR[m.tier] + ';margin-bottom:2px">' + TIER_LABEL[m.tier] + '</span><br>' +
                (unlocked
                  ? '<span style="color:#4cd97b;font-weight:800;font-size:12px">\u2713 Done</span>'
                  : '<span style="opacity:.6;font-size:11px">' + (m.unit ? Math.floor(m.current) + ' / ' + m.target + ' ' + m.unit : (m.current >= 1 ? "Done" : "Pending")) + '</span>') +
              '</div>' +
            '</div>' +
            '<div style="height:7px;background:hsl(var(--border));border-radius:20px;overflow:hidden">' +
              '<div style="height:100%;width:' + pct + '%;background:' + (unlocked ? "#4cd97b" : TIER_COLOR[m.tier]) + ';border-radius:20px;transition:width .5s"></div>' +
            '</div>' +
          '</div>'
        );
      }

      activeOverlay.innerHTML =
        '<div class="lt-tool-shell">' +
          toolHeader("Achievements", "Real milestones from your tracked time \u2014 plus your own badges.") +

          /* Milestones by tier */
          '<p style="font-size:11px;font-weight:800;letter-spacing:.06em;color:hsl(var(--muted-foreground));margin:0 0 8px">EASY</p>' +
          byTier.easy.map(renderMilestone).join("") +
          '<p style="font-size:11px;font-weight:800;letter-spacing:.06em;color:hsl(var(--muted-foreground));margin:12px 0 8px">MEDIUM</p>' +
          byTier.medium.map(renderMilestone).join("") +
          '<p style="font-size:11px;font-weight:800;letter-spacing:.06em;color:hsl(var(--muted-foreground));margin:12px 0 8px">HARD</p>' +
          byTier.hard.map(renderMilestone).join("") +
        '</div>';

      /* Helper: small toast message */
      function showAchToast(msg) {
        var t = document.getElementById("lt-ach-toast");
        if (t) t.remove();
        t = document.createElement("div");
        t.id = "lt-ach-toast";
        t.style.cssText = "position:fixed;bottom:90px;left:16px;right:16px;z-index:2147483647;" +
          "background:#1a2036;color:#fff;border-radius:12px;padding:13px 16px;" +
          "font-size:13px;font-weight:700;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.5)";
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.remove(); }, 2800);
      }

      /* Click handler: remove saved badge OR tap a milestone card.
         Important: remove any previously attached handler before adding a
         fresh one so that multiple rebuild() calls don't stack listeners and
         cause double-firing or stale-closure issues. */
      if (activeOverlay._achClickFn) {
        activeOverlay.removeEventListener("click", activeOverlay._achClickFn);
        activeOverlay._achClickFn = null;
      }
      activeOverlay._achClickFn = function (e) {
        /* Remove a saved/pinned badge */
        var delBtn = e.target.closest("[data-badge-del]");
        if (delBtn) {
          var idx = parseInt(delBtn.getAttribute("data-badge-del"), 10);
          var badges2 = getUserBadges();
          badges2.splice(idx, 1);
          saveUserBadges(badges2);
          rebuild();
          return;
        }
        /* Tap a milestone card */
        var milCard = e.target.closest("[data-milestone-id]");
        if (milCard) {
          /* Re-compute milestones fresh so rebuild() closures are never stale */
          var freshStats = computeAchievementStats();
          var freshMilestones = computeAutoMilestones(freshStats);
          var milId   = milCard.getAttribute("data-milestone-id");
          var mil     = freshMilestones.filter(function (m) { return m.id === milId; })[0];
          if (!mil) return;
          var badges3 = getUserBadges();
          var already = badges3.some(function (b) { return b.milestoneId === milId; });
          if (mil.current < mil.target) {
            showAchToast("You don\u2019t own this achievement / badge yet");
            return;
          }
          if (already) {
            /* Unpin */
            saveUserBadges(badges3.filter(function (b) { return b.milestoneId !== milId; }));
            rebuild();
            return;
          }
          if (badges3.length >= 3) {
            showAchToast("Max 3 badges. Tap \xd7 on a pinned badge to remove it first.");
            return;
          }
          badges3.push({ milestoneId: milId, icon: mil.icon, name: mil.label, desc: mil.desc });
          saveUserBadges(badges3);
          rebuild();
        }
      };
      activeOverlay.addEventListener("click", activeOverlay._achClickFn);
    }
    rebuild();
  }

  /* ══════════════════════════════════════════════════════════════════════════
     CURRENCY PICKER — bottom sheet, callable from anywhere
  ══════════════════════════════════════════════════════════════════════════ */

  function showCurrencyPicker(onChanged) {
    addStyle3();
    var existing = document.getElementById("lt-curr-sheet");
    if (existing) existing.remove();

    var cur = getCurrency();

    function buildOptions(filter) {
      var list = CURRENCIES.filter(function (c) {
        if (!filter) return true;
        var q = filter.toLowerCase();
        return c.code.toLowerCase().indexOf(q) !== -1 || c.label.toLowerCase().indexOf(q) !== -1;
      });
      return list.map(function (c) {
        return (
          '<div class="lt-curr-option' + (c.code === cur.code ? " lt-selected" : "") + '" data-code="' + c.code + '">' +
            '<span class="lt-curr-flag">' + c.flag + '</span>' +
            '<div class="lt-curr-info">' +
              '<div class="lt-curr-name">' + c.label + '</div>' +
              '<div class="lt-curr-sub">' + c.symbol + ' \u00b7 ' + c.code + '</div>' +
            '</div>' +
            '<span class="lt-curr-check">\u2713</span>' +
          '</div>'
        );
      }).join("") || '<p style="color:rgba(255,255,255,.4);padding:16px;text-align:center;font-size:13px">No results</p>';
    }

    var sheet = document.createElement("div");
    sheet.id = "lt-curr-sheet";
    sheet.innerHTML =
      '<div id="lt-curr-sheet-card">' +
        '<div class="lt-sheet-grip" id="lt-curr-grip" aria-hidden="true"></div>' +
        '<h3>Currency <button id="lt-curr-close">\u2715</button></h3>' +
        '<input id="lt-curr-search" placeholder="\uD83D\uDD0D Search currency\u2026" type="text">' +
        '<div id="lt-curr-list">' + buildOptions("") + '</div>' +
      '</div>';
    document.body.appendChild(sheet);

    var searchEl = document.getElementById("lt-curr-search");
    var listEl   = document.getElementById("lt-curr-list");

    searchEl.addEventListener("input", function () {
      listEl.innerHTML = buildOptions(searchEl.value.trim());
    });

    sheet.addEventListener("click", function (e) {
      var opt = e.target.closest(".lt-curr-option");
      if (opt) {
        var code = opt.getAttribute("data-code");
        setCurrency(code);
        cur = getCurrency();
        sheet.remove();
        if (typeof onChanged === "function") onChanged(code);
        if (activeOverlay && activeOverlay._ltRenderFn) activeOverlay._ltRenderFn();
      }
      if (e.target.closest("#lt-curr-close") || e.target === sheet) sheet.remove();
    });
  }

  /* Injects a small "₹ INR ▾" chip into overlay headers so user can
     change currency without leaving the screen they're on. */
  function injectCurrencyChip(targetEl, onChanged) {
    if (!targetEl || targetEl.querySelector(".lt-curr-chip")) return;
    var cur = getCurrency();
    var chip = document.createElement("button");
    chip.className = "lt-curr-chip";
    chip.type = "button";
    chip.innerHTML = cur.symbol + " " + cur.code + " \u25BE";
    chip.addEventListener("click", function (e) {
      e.stopPropagation();
      showCurrencyPicker(function (code) {
        var newCur = getCurrency();
        chip.innerHTML = newCur.symbol + " " + newCur.code + " \u25BE";
        if (typeof onChanged === "function") onChanged(code);
      });
    });
    targetEl.appendChild(chip);
  }

  /* When Settings changes currency, re-run the global symbol sweep so any
     rendered-but-static "Rs." / ₹ text updates immediately everywhere. */
  try {
    window.addEventListener("lt-currency-changed", function () {
      setTimeout(function () { safeRun(replaceRupeeGlobally); }, 50);
    });
  } catch (e) {}

  /* Currency switcher only lives in Settings. */
  function injectCurrencyChipsIntoOverlays() {
    if (location.pathname === "/settings") {
      safeRun(injectAccountCard);
      safeRun(gateTelegramSettings);
    } else {
      var stray = document.getElementById("lt-account-card");
      if (stray && stray.parentNode) stray.parentNode.removeChild(stray);
      removeTelegramGateVisuals();
    }
  }

  /* ── Unified account card: Account / Plan / Currency, single light card ── */
  function injectAccountCard() {
    if (document.getElementById("lt-account-card")) return; /* don't tear down + rebuild every poll tick */
    var main = document.querySelector("main, [class*='settings'], [class*='content']") || document.querySelector("#root > div") || document.body;
    if (!main) return;
    addStyle3();

    var user = (window.LTAuth && window.LTAuth.currentUser()) || null;
    var cur = getCurrency();

    var card = document.createElement("div");
    card.id = "lt-account-card";
    card.setAttribute("data-lt-tile-injected", "1");
    card.setAttribute("data-lt-enh-tile", "1");
    card.style.cssText = "background:#fff;border:1px solid hsl(220 13% 88%);margin:0 0 16px;font-family:'Inter',sans-serif;";

    function rowLabel(text) {
      return '<p style="color:hsl(220 10% 48%);font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin:0 0 8px">' + text + '</p>';
    }

    card.innerHTML =
      '<div style="padding:16px 20px;border-bottom:1px solid hsl(220 13% 92%)">' +
        rowLabel("Account") +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
          '<div style="min-width:0">' +
            '<p style="color:hsl(230 40% 16%);font-size:14px;font-weight:700;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (user && user.email ? escapeHtml(user.email) : "Signed in") + '</p>' +
            '<p style="color:hsl(220 10% 55%);font-size:11px;margin:2px 0 0">Your data stays on this device</p>' +
          '</div>' +
          '<button id="lt-logout-btn" style="flex-shrink:0;background:#fff;border:1px solid hsl(0 72% 80%);color:hsl(0 72% 45%);padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">Log out</button>' +
        '</div>' +
      '</div>' +
      '<div style="padding:16px 20px;border-bottom:1px solid hsl(220 13% 92%)">' +
        rowLabel("Plan") +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
          '<p style="color:hsl(230 40% 16%);font-size:14px;font-weight:700;margin:0">' + (isPro() ? "\u2B50 " + getPlanName() : "Free") + '</p>' +
          (isPro() && isSubscription()
            ? '<button id="lt-plan-cancel-btn" class="lt-cancel-btn" style="flex-shrink:0;background:#fff;border:1px solid #c0392b;color:#c0392b;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">Cancel</button>'
            : '<button id="lt-plan-toggle-btn" style="flex-shrink:0;background:#fff;border:1px solid hsl(230 40% 16%);color:hsl(230 40% 16%);padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">' + (isPro() ? "Manage" : "View Plans") + '</button>'
          ) +
        '</div>' +
      '</div>' +
      '<div style="padding:16px 20px">' +
        rowLabel("Display Currency") +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
          '<div style="display:flex;align-items:center;gap:10px;min-width:0">' +
            '<span style="font-size:22px">' + cur.flag + '</span>' +
            '<div style="min-width:0">' +
              '<p style="color:hsl(230 40% 16%);font-size:14px;font-weight:700;margin:0" id="lt-curr-settings-name">' + cur.label + '</p>' +
              '<p style="color:hsl(220 10% 55%);font-size:11px;margin:2px 0 0" id="lt-curr-settings-sub">' + cur.symbol + ' \u00b7 ' + cur.locale + '</p>' +
            '</div>' +
          '</div>' +
          '<button id="lt-curr-settings-btn" style="flex-shrink:0;background:#fff;border:1px solid hsl(220 13% 80%);color:hsl(230 40% 16%);padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">Change</button>' +
        '</div>' +
      '</div>' +
      '<div style="padding:16px 20px;border-top:1px solid hsl(220 13% 92%)">' +
        rowLabel("Goal Type") +
        '<div id="lt-goal-type-options" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px"></div>' +
        '<div id="lt-goal-milestone-input-wrap" style="display:none">' +
          '<input id="lt-goal-milestone-input" type="text" maxlength="24" placeholder="e.g. Buy a house" style="width:100%;background:hsl(220 15% 97%);border:1px solid hsl(220 13% 88%);padding:10px 12px;font-size:13px;color:hsl(230 40% 16%);font-family:inherit;box-sizing:border-box">' +
        '</div>' +
      '</div>';

    var goalOptions = [
      { type: "retirement", label: "\uD83C\uDFD6\uFE0F Retirement" },
      { type: "age",        label: "\uD83C\uDF82 Age Goal" },
      { type: "fire",       label: "\uD83D\uDD25 Freedom" },
      { type: "milestone",  label: "\uD83C\uDFAF Milestone" }
    ];
    var goalOptWrap = card.querySelector("#lt-goal-type-options");
    var storedGoal = readJson(GOAL_TYPE_KEY, { type: "retirement", milestoneLabel: "Milestone" });
    goalOptions.forEach(function (opt) {
      var active = storedGoal.type === opt.type;
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = opt.label;
      b.style.cssText = "padding:10px 8px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid " + (active ? "hsl(230 40% 16%)" : "hsl(220 13% 85%)") + ";background:" + (active ? "hsl(230 40% 16%)" : "#fff") + ";color:" + (active ? "#fff" : "hsl(230 40% 16%)") + ";";
      b.addEventListener("click", function () {
        setGoalType(opt.type, readJson(GOAL_TYPE_KEY, {}).milestoneLabel || "Milestone");
        card.remove();
        setTimeout(function () { safeRun(injectAccountCard); }, 0);
      });
      goalOptWrap.appendChild(b);
    });
    var milestoneWrap = card.querySelector("#lt-goal-milestone-input-wrap");
    if (storedGoal.type === "milestone") {
      milestoneWrap.style.display = "block";
      var mInput = card.querySelector("#lt-goal-milestone-input");
      mInput.value = storedGoal.milestoneLabel || "";
      mInput.addEventListener("change", function () {
        setGoalType("milestone", mInput.value.trim() || "Milestone");
      });
      mInput.addEventListener("blur", function () {
        setGoalType("milestone", mInput.value.trim() || "Milestone");
      });
    }

    /* IMPORTANT: never insert this as a *child* of `main` when `main` is
       a persistent, React-managed element (the app's own <main> route
       container, whose children React fully re-renders on every route
       change). Doing so used to add an untracked extra child into that
       node's child list; the next time React reconciled that subtree
       (e.g. leaving Settings and coming back to it) it could no longer
       match its expected DOM structure and would throw mid-commit,
       leaving the Settings screen stuck half-rendered (missing Profile /
       Browser permissions / Telegram sections and the bottom nav) until
       a full page reload started a fresh React tree. Inserting the card
       as a sibling BEFORE `main` keeps it completely outside React's own
       child list for that node, so it can never conflict with React's
       reconciliation no matter how many times Settings mounts/unmounts. */
    if (main !== document.body && main.parentNode) {
      main.parentNode.insertBefore(card, main);
    } else {
      main.insertBefore(card, main.firstChild);
    }

    document.getElementById("lt-logout-btn").addEventListener("click", function () {
      if (window.LTAuth) window.LTAuth.logout();
    });

    document.getElementById("lt-plan-toggle-btn").addEventListener("click", function () {
      showPlansScreen();
    });
    var cancelBtn = document.getElementById("lt-plan-cancel-btn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", function () {
        showCancelSubscriptionDialog(function () {
          cancelSubscription();
          refreshPlanGatedUI();
        });
      });
    }

    document.getElementById("lt-curr-settings-btn").addEventListener("click", function () {
      showCurrencyPicker(function () {
        var newCur = getCurrency();
        var nameEl = document.getElementById("lt-curr-settings-name");
        var subEl  = document.getElementById("lt-curr-settings-sub");
        var flagEl = card.querySelector("span[style*='font-size:22px']");
        if (nameEl) nameEl.textContent = newCur.label;
        if (subEl)  subEl.textContent  = newCur.symbol + " \u00b7 " + newCur.locale;
        if (flagEl) flagEl.textContent = newCur.flag;
      });
    });
  }

  /* ── Plans purchase flow ───────────────────────────────────────────────
     Everyone (Early Access demo accounts and real sign-ups alike) reaches
     the plan chooser and the dummy checkout: the "payment" is test mode —
     a fake card, no money, no server charge — and activating the plan
     unlocks premium on the device. The old "under construction — use the
     demo" wall is gone. */

  /* Subscription plans selection screen (normal app — dummy payment). */
  function showPlansScreen() {
    addStyle3();
    var existing = document.getElementById("lt-plans-modal");
    if (existing) existing.remove();

    /* Use the REAL localized prices from Play when available (₹99 in India,
       $4.99 elsewhere). Fall back to text only on web / before Play loads. */
    var playPrices = {};
    try {
      var b = window.AndroidBridge;
      if (b && typeof b.getPlayPrices === "function") playPrices = JSON.parse(b.getPlayPrices() || "{}");
    } catch (e) {}
    var curCode = playPrices.currency || "";
    var plans = [
      { id: "basic",    name: "Basic",    price: playPrices.basic    || "$4.99",  period: "/month", desc: "Essential premium access for one month.",
        features: ["Budget Tracker", "Life Value Calculator", "Telegram daily reports", "Full journal history", "Queued Eat the Frog (unlimited starred tasks)", "All Minutics tools", "1 month access"] },
      { id: "yearly",   name: "1 Year",   price: playPrices.yearly   || "$29.99", period: "/year",  desc: "Full premium access for 12 months with one payment.",
        features: ["Budget Tracker", "Life Value Calculator", "Telegram daily reports", "Full journal history", "Queued Eat the Frog (unlimited starred tasks)", "All Minutics tools", "12 months access", "One payment"] },
      { id: "lifetime", name: "Lifetime", price: playPrices.lifetime || "$99",    period: "",       desc: "Premium access with no expiration.",
        features: ["Budget Tracker", "Life Value Calculator", "Telegram daily reports", "Full journal history", "Queued Eat the Frog (unlimited starred tasks)", "All Minutics tools", "Lifetime access", "No expiration"] },
    ];

    var planCards = plans.map(function (p, i) {
      var isCurrentPlan = getPlanId() === p.id;
      return '<div class="lt-plan-card" data-plan="' + p.id + '" style="background:#fff;border:2px solid ' + (isCurrentPlan ? "#16A34A" : (i === 1 ? "hsl(230 40% 16%)" : "hsl(220 13% 88%)")) + ';border-radius:14px;padding:20px;cursor:pointer;transition:border-color .2s,box-shadow .2s;position:relative">' +
        '<div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:8px">' +
          '<div>' +
            '<p style="color:hsl(230 40% 16%);font-size:18px;font-weight:800;margin:0">' + p.name + (isCurrentPlan ? ' <span style="color:#16A34A;font-size:11px;font-weight:700">Current</span>' : '') + '</p>' +
            '<p style="color:hsl(230 40% 16%);font-size:' + (p.price.length > 14 ? '18px' : p.price.length > 10 ? '22px' : '28px') + ';font-weight:800;margin:4px 0 0;letter-spacing:-.02em;line-height:1.2;overflow-wrap:anywhere">' + escapeHtml(p.price) + '<span style="font-size:12px;color:hsl(220 10% 55%);font-weight:600">' + p.period + '</span></p>' +
          '</div>' +
          '<div class="lt-plan-check" style="width:26px;height:26px;border-radius:50%;border:2px solid ' + (isCurrentPlan ? "#16A34A" : (i === 1 ? "hsl(230 40% 16%)" : "hsl(220 13% 80%)")) + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:4px;transition:all .2s">' +
            (isCurrentPlan ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' : '') +
          '</div>' +
        '</div>' +
        '<p style="color:hsl(220 10% 50%);font-size:13px;margin:0 0 12px;line-height:1.4">' + p.desc + '</p>' +
        '<div class="lt-plan-features" data-plan-features="' + p.id + '" style="display:flex;flex-direction:column;gap:6px">' +
          p.features.map(function (f) {
            return '<div style="display:flex;align-items:center;gap:8px;font-size:13px;color:hsl(220 10% 40%)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="hsl(152 60% 45%)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' + f + '</div>';
          }).join("") +
        '</div>' +
      '</div>';
    }).join("");

    var modal = document.createElement("div");
    modal.id = "lt-plans-modal";
    modal.style.cssText = "position:fixed;inset:0;z-index:2147483648;background:rgba(20,24,45,.6);display:flex;align-items:center;justify-content:center;padding:20px;font-family:'Inter',sans-serif;";
    modal.innerHTML =
      '<style>' +
        '@keyframes ltPlOvIn{from{opacity:0}to{opacity:1}}' +
        '@keyframes ltPlIn{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}' +
        '#lt-plans-modal{animation:ltPlOvIn .2s ease}' +
        '#lt-plans-card,#lt-checkout-card{animation:ltPlIn .26s cubic-bezier(.2,.9,.3,1.15)}' +
        '@media (prefers-reduced-motion:reduce){#lt-plans-modal,#lt-plans-card,#lt-checkout-modal,#lt-checkout-card{animation:none}}' +
      '</style>' +
      '<div style="width:100%;max-width:520px;background:linear-gradient(180deg,#f8f7f4,#fff);border-radius:20px;box-shadow:0 25px 60px -12px rgba(0,0,0,.25);display:flex;flex-direction:column;max-height:90vh" id="lt-plans-card">' +
        '<div style="text-align:center;margin-bottom:16px;padding:32px 28px 0;flex-shrink:0">' +
          '<p style="color:hsl(230 40% 16%);font-size:22px;font-weight:800;margin:0 0 4px">' + (isPro() ? "Your " + getPlanName() + " Plan" : "Choose your plan") + '</p>' +
          '<p style="color:hsl(220 10% 50%);font-size:13px;margin:0">' + (isPro() ? "Manage your subscription" : "Unlock all Minutics premium features") + '</p>' +
        '</div>' +
        '<div id="lt-plans-list" style="display:flex;flex-direction:column;gap:12px;padding:0 28px;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:0">' + planCards + '</div>' +
        '<div style="flex-shrink:0;padding:20px 28px 28px;border-top:1px solid hsl(220 13% 92%);margin-top:16px">' +
          (isPro() && isSubscription()
            ? '<div id="lt-plans-cta-wrap" style="text-align:center">' +
                '<button id="lt-plans-cta" style="width:100%;max-width:280px;display:block;margin:0 auto;background:#c0392b;border:none;color:#fff;padding:10px 18px;font-size:13.5px;font-weight:700;cursor:pointer;font-family:inherit;border-radius:10px;transition:opacity .15s">Cancel Subscription</button>' +
              '</div>'
            : (isPro()
                ? '<div id="lt-plans-cta-wrap" style="text-align:center"><p style="color:#16A34A;font-size:13px;font-weight:700;margin:0">You have ' + getPlanName() + ' \u2014 no expiration</p></div>'
                : '<div id="lt-plans-cta-wrap" style="text-align:center">' +
                    '<button id="lt-plans-cta" style="width:100%;max-width:280px;background:hsl(230 40% 16%);border:none;color:#fff;padding:10px 18px;font-size:13.5px;font-weight:700;cursor:pointer;font-family:inherit;border-radius:10px;transition:opacity .15s">Continue with 1 Year</button>' +
                  '</div>'
              )
          ) +
          '<button id="lt-plans-close" style="width:100%;max-width:280px;display:block;margin:6px auto 0;background:#fff;border:1px solid hsl(220 13% 85%);border-radius:10px;color:hsl(230 40% 16%);padding:10px;font-size:13px;font-weight:600;cursor:pointer;margin-top:4px;font-family:inherit;transition:background .15s">Close</button>' +
          (curCode ? '<p style="color:hsl(220 10% 55%);font-size:10px;text-align:center;margin:8px 0 0">Prices shown in ' + escapeHtml(curCode) + ' (your Play country)</p>' : '') +
        '<p style="color:hsl(220 10% 68%);font-size:10px;text-align:center;margin:8px 0 0">' + (window.AndroidBridge && typeof window.AndroidBridge.purchasePlan === "function" ? "Purchases are processed securely via Google Play Billing." : "Test mode — no real payment will be taken") + '</p>' +
        '</div>' +
      '</div>';
    document.documentElement.appendChild(modal);
    var plansOpenedAt = Date.now();
    function plansTap(e) {
      if (Date.now() - plansOpenedAt < 450) { e.stopPropagation(); e.preventDefault(); return false; }
      return true;
    }

    var selectedPlan = "yearly";

    function highlightPlan(planId) {
      selectedPlan = planId;
      modal.querySelectorAll(".lt-plan-card").forEach(function (card) {
        var isActive = card.getAttribute("data-plan") === planId;
        card.style.borderColor = isActive ? "hsl(230 40% 16%)" : "hsl(220 13% 88%)";
        card.style.boxShadow = isActive ? "0 0 0 1px hsl(230 40% 16%), 0 4px 12px rgba(0,0,0,.08)" : "none";
        var check = card.querySelector(".lt-plan-check");
        if (check) {
          check.style.background = isActive ? "hsl(230 40% 16%)" : "transparent";
          check.style.borderColor = isActive ? "hsl(230 40% 16%)" : "hsl(220 13% 80%)";
          check.innerHTML = isActive ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' : '';
        }
      });
      var cta = document.getElementById("lt-plans-cta");
      if (cta && !isPro()) {
        var p = plans.find(function (x) { return x.id === planId; });
        cta.textContent = "Continue with " + (p ? p.name : planId);
      }
    }

    highlightPlan(isPro() ? getPlanId() : "yearly");

    /* Card click handler — SELECT only. The checkout opens exclusively via
       the Continue button (user complaint: tapping an already-selected plan
       twice jumped straight to the payment screen). */
    if (!isPro()) {
      modal.querySelectorAll(".lt-plan-card").forEach(function (card) {
        card.addEventListener("click", function (e) {
          if (!plansTap(e)) return;
          highlightPlan(card.getAttribute("data-plan"));
        });
      });
    }

    /* CTA button */
    var ctaBtn = document.getElementById("lt-plans-cta");
    if (ctaBtn) {
      ctaBtn.addEventListener("click", function (e) {
        if (!plansTap(e)) return;
        if (isPro() && isSubscription()) {
          showCancelSubscriptionDialog(function () {
            modal.remove();
            cancelSubscription();
            refreshPlanGatedUI();
          });
          return;
        }
        modal.remove();
        showDummyCheckoutForPlan(selectedPlan);
      });
    }

    /* Close / backdrop */
    document.getElementById("lt-plans-close").addEventListener("click", function (e) { if (!plansTap(e)) return; modal.remove(); });
    modal.addEventListener("click", function (e) { if (!plansTap(e)) return; if (e.target === modal) modal.remove(); });
  }

  function setPlanFromPurchase(planId) {
    try { setPlan(planId); } catch (e) {}
    try { refreshPlanGatedUI(); } catch (e) {}
    try { if (window.LTAuth && window.LTAuth.syncPlan) window.LTAuth.syncPlan(planId); } catch (e) {}
  }
  /* Native Play Billing delivers completed purchases here. */
  window.onMinuticsPurchase = function (planId) {
    if (!planId) return;
    setPlanFromPurchase(planId);
    try { showMinuticsPurchaseToast("Purchase complete — welcome to " + planId.charAt(0).toUpperCase() + planId.slice(1) + "!"); } catch (e) {}
  };
  window.onMinuticsRestore = function (planId) {
    if (!planId) return;
    setPlanFromPurchase(planId);
  };
  /* THE ONLY WAY A PLAN GETS UNLOCKED ON ANDROID.
     Native hands us Google's purchase token + product id. We do NOT touch
     the local plan until app.minutics.com has verified that token with the
     Google Play API and written the account's ledger row. A modified APK
     calling onMinuticsPurchase / LTPlan.setPlan directly can only fake it
     on that one device — it can never forge a server-side entitlement. */
  window.onMinuticsPlayPurchase = function (productId, purchaseToken) {
    if (!productId || !purchaseToken) {
      window.onMinuticsPurchaseError && window.onMinuticsPurchaseError("", "Purchase details were incomplete — please try again.");
      return Promise.resolve(null);
    }
    var origin = (window.LTAuth && window.LTAuth.apiOrigin) ? window.LTAuth.apiOrigin() : "";
    var tp = (window.LTAuth && window.LTAuth.getToken) ? window.LTAuth.getToken(false) : Promise.resolve(null);
    return Promise.resolve(tp).then(function (tok) {
      if (!tok) throw new Error("Please log in again to confirm your purchase.");
      return fetch(origin + "/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
        body: JSON.stringify({ mode: "billing-verify", productId: productId, purchaseToken: purchaseToken })
      });
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok || !d.plan) throw new Error((d && d.error) || "Your purchase could not be confirmed.");
      setPlan(d.plan); /* local cache of a SERVER-VERIFIED entitlement only */
      try { refreshPlanGatedUI(); } catch (e) {}
      try { showMinuticsPurchaseToast("Purchase complete — welcome to " + d.plan.charAt(0).toUpperCase() + d.plan.slice(1) + "!"); } catch (e) {}
      return d;
    }).catch(function (e) {
      window.onMinuticsPurchaseError && window.onMinuticsPurchaseError("", (e && e.message) || "Purchase could not be verified.");
      return null;
    });
  };
  window.onMinuticsPurchaseError = function (planId, message) {
    try { showUpgradePrompt(message || "Purchase could not be completed."); } catch (e) { alert(message || "Purchase failed."); }
  };
  function showMinuticsPurchaseToast(msg) {
    try { window.LTToast && window.LTToast(msg); } catch (e) {}
    try {
      var t = document.createElement("div");
      t.textContent = msg;
      t.style.cssText = "position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#111114;color:#fff;padding:10px 16px;border-radius:12px;z-index:2147483000;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)";
      document.body.appendChild(t);
      setTimeout(function () { t.style.opacity = "0"; setTimeout(function(){ t.remove(); }, 300); }, 2600);
    } catch (e) {}
  }

  function showDummyCheckoutForPlan(planId) {
    /* Real purchase route — Play Billing on Android. Falls through to the
       test-mode dummy flow on web/demo so the product page still works. */
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.purchasePlan === "function") {
        window.AndroidBridge.purchasePlan(planId);
        return;
      }
    } catch (e) {}
    /* Block purchasing another plan while a subscription is active */
    if (isPro() && isSubscription()) {
      showUpgradePrompt("You already have an active " + getPlanName() + " subscription. Cancel it first to switch plans.");
      return;
    }
    var plans = { basic: { label: "Basic", price: "$1", sub: "/month" }, yearly: { label: "1 Year", price: "$9", sub: "/year" }, lifetime: { label: "Lifetime", price: "$99", sub: "" } };
    var plan = plans[planId] || plans.yearly;
    addStyle3();
    var existing = document.getElementById("lt-checkout-modal");
    if (existing) existing.remove();
    var modal = document.createElement("div");
    modal.id = "lt-checkout-modal";
    modal.style.cssText = "position:fixed;inset:0;z-index:2147483648;background:rgba(20,24,45,.6);display:flex;align-items:center;justify-content:center;padding:24px;font-family:'Inter',sans-serif;";
    modal.innerHTML =
      '<style>' +
        '#lt-checkout-modal #lt-checkout-cancel-btn{background:#DC2626!important;color:#fff!important;border:none!important;border-radius:12px;font-weight:700}' +
        '@keyframes ltPlOvIn{from{opacity:0}to{opacity:1}}' +
        '@keyframes ltPlIn{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}' +
        /* No fade on the veil itself: during the old .2s fade the previous screen showed through the translucent overlay — a visible flash. The veil is instant; only the card animates. */
        '#lt-checkout-card{animation:ltPlIn .26s cubic-bezier(.2,.9,.3,1.15)}' +
        '@media (prefers-reduced-motion:reduce){#lt-checkout-modal,#lt-checkout-card{animation:none}}' +
      '</style>' +
      '<div style="width:100%;max-width:340px;background:#fff;border:1px solid rgba(17,17,20,.08);padding:26px;border-radius:24px;box-shadow:0 24px 60px -12px rgba(0,0,0,.35)" id="lt-checkout-card">' +
        '<p style="display:inline-block;padding:3px 10px;border-radius:999px;background:#FEF3C7;color:#92400E;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin:0 0 10px">Minutics ' + plan.label + '</p>' +
        '<p style="color:hsl(230 40% 16%);font-size:26px;font-weight:800;margin:0 0 2px">' + plan.price + '<span style="font-size:14px;color:hsl(220 10% 55%);font-weight:600">' + plan.sub + '</span></p>' +
        '<p style="color:hsl(220 10% 50%);font-size:12px;margin:0 0 22px">Budget Tracker, Telegram reports, full history & more</p>' +
        '<div id="lt-checkout-body">' +
          '<div style="background:hsl(220 15% 97%);border:1px solid hsl(220 13% 88%);padding:12px 14px;border-radius:12px;margin-bottom:10px">' +
            '<p style="color:hsl(220 10% 50%);font-size:10px;font-weight:700;text-transform:uppercase;margin:0 0 4px">Card number</p>' +
            '<p style="color:hsl(230 40% 16%);font-size:14px;margin:0;letter-spacing:.05em">4242 4242 4242 4242</p>' +
          '</div>' +
          '<div style="display:flex;gap:10px;margin-bottom:20px">' +
            '<div style="flex:1;background:hsl(220 15% 97%);border:1px solid hsl(220 13% 88%);padding:12px 14px;border-radius:12px">' +
              '<p style="color:hsl(220 10% 50%);font-size:10px;font-weight:700;text-transform:uppercase;margin:0 0 4px">Expiry</p>' +
              '<p style="color:hsl(230 40% 16%);font-size:14px;margin:0">12/29</p>' +
            '</div>' +
            '<div style="flex:1;background:hsl(220 15% 97%);border:1px solid hsl(220 13% 88%);padding:12px 14px;border-radius:12px">' +
              '<p style="color:hsl(220 10% 50%);font-size:10px;font-weight:700;text-transform:uppercase;margin:0 0 4px">CVV</p>' +
              '<p style="color:hsl(230 40% 16%);font-size:14px;margin:0">•••</p>' +
            '</div>' +
          '</div>' +
          '<button id="lt-checkout-pay-btn" style="width:100%;background:hsl(230 40% 16%);border:none;color:#fff;padding:14px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;border-radius:12px">Pay ' + plan.price + '</button>' +
          '<button id="lt-checkout-cancel-btn" class="lt-cancel-btn" style="width:100%;background:transparent;border:none;color:#DC2626;padding:10px;font-size:12px;cursor:pointer;margin-top:6px;font-family:inherit">Cancel</button>' +
          '<p style="color:hsl(220 10% 68%);font-size:9px;text-align:center;margin:10px 0 0">Test mode \u2014 no real payment will be taken</p>' +
        '</div>' +
      '</div>';
    document.documentElement.appendChild(modal);
    var checkoutOpenedAt = Date.now();
    function checkoutTap(e) {
      if (Date.now() - checkoutOpenedAt < 450) { e.stopPropagation(); e.preventDefault(); return false; }
      return true;
    }
    document.getElementById("lt-checkout-cancel-btn").addEventListener("click", function (e) { if (!checkoutTap(e)) return; modal.remove(); });
    modal.addEventListener("click", function (e) { if (!checkoutTap(e)) return; if (e.target === modal) modal.remove(); });
    document.getElementById("lt-checkout-pay-btn").addEventListener("click", function (e) {
      if (!checkoutTap(e)) return;
      var body = document.getElementById("lt-checkout-body");
      body.innerHTML = '<div style="text-align:center;padding:30px 0"><div style="width:32px;height:32px;border:3px solid hsl(220 13% 88%);border-top-color:hsl(230 40% 16%);border-radius:50%;margin:0 auto 14px;animation:lt-spin 0.8s linear infinite"></div><p style="color:hsl(220 10% 50%);font-size:13px;margin:0">Processing payment...</p></div>';
      if (!document.getElementById("lt-spin-kf")) {
        var kf = document.createElement("style");
        kf.id = "lt-spin-kf";
        kf.textContent = "@keyframes lt-spin{to{transform:rotate(360deg)}}";
        document.head.appendChild(kf);
      }
      setTimeout(function () {
        body.innerHTML =
          '<div style="text-align:center;padding:16px 0">' +
            '<div style="font-size:38px;margin-bottom:10px">\u2705</div>' +
            '<p style="color:hsl(230 40% 16%);font-size:15px;font-weight:800;margin:0 0 4px">Payment successful</p>' +
            '<p style="color:hsl(220 10% 50%);font-size:12px;margin:0 0 20px">You\u2019re now on Minutics ' + plan.label + '</p>' +
            '<button id="lt-checkout-done-btn" style="width:100%;background:hsl(230 40% 16%);border:none;color:#fff;padding:13px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;border-radius:12px">Done</button>' +
          '</div>';
        document.getElementById("lt-checkout-done-btn").addEventListener("click", function () {
          modal.remove();
          setPlan(planId);
          refreshPlanGatedUI();
          /* Report the purchase to the admin ledger (fire-and-forget) — silent offline. */
          try { if (window.LTAuth && window.LTAuth.syncPlan) window.LTAuth.syncPlan(planId); } catch (e) {}
        });
      }, 1400);
    });
  }

  /* Re-render every plan-gated UI element after the plan changes.
     React now owns the Settings UI — don't inject the compiled account card.
     Dispatch a custom event so React Settings re-renders with the new plan. */
  function refreshPlanGatedUI() {
    /* Only remove tiles WE injected. React owns the real Life Hub tiles and
       also marks them data-lt-tile-injected — deleting those left the
       "Premium" heading on screen with no tiles under it. */
    document.querySelectorAll("[data-lt-enh-tile]").forEach(function (el) { el.remove(); });
    var lp = document.getElementById("lt-life-progress");
    if (lp) lp.remove();
    try { window.dispatchEvent(new Event("lt-plan-changed")); } catch (e) {}
  }

  /* ── Gate Telegram settings the same way Budget Tracker is gated: dim it,
     add a lock badge, and intercept taps with an upgrade prompt — instead
     of hiding it outright. ─────────────────────────────────────────────── */
  function removeTelegramGateVisuals() {
    var overlay = document.getElementById("lt-telegram-gate-overlay");
    if (overlay) overlay.remove();
    var badge = document.getElementById("lt-telegram-gate-badge");
    if (badge) badge.remove();
    var dimmed = document.querySelectorAll("[data-lt-telegram-dimmed]");
    for (var d = 0; d < dimmed.length; d++) {
      dimmed[d].style.opacity = "";
      dimmed[d].style.filter = "";
      dimmed[d].style.pointerEvents = "";
      dimmed[d].removeAttribute("data-lt-telegram-dimmed");
    }
  }

  function gateTelegramSettings() {
    if (isPro()) { removeTelegramGateVisuals(); return; }

    var headers = document.querySelectorAll("h2,h3,p");
    var headerWrap = null;
    for (var i = 0; i < headers.length; i++) {
      if (/telegram daily reports/i.test(headers[i].textContent || "")) {
        headerWrap = headers[i].closest("div") || headers[i];
        break;
      }
    }
    if (!headerWrap) {
      /* Not on this screen (or it hasn't rendered yet this pass) --
         clean up any leftover gate visuals so nothing lingers elsewhere. */
      removeTelegramGateVisuals();
      return;
    }
    var settingsBlock = headerWrap.nextElementSibling;

    /* Dim the real content IN PLACE, by setting styles directly on the
       nodes React already rendered -- never move/reparent them into a
       wrapper we create. Reparenting nodes React itself manages is
       unsafe: the next time React reconciles this part of the tree (e.g.
       leaving Settings and coming back to it) it can throw trying to
       update/remove a node that's no longer where it expects, which is
       exactly what could leave the whole Settings screen stuck
       half-rendered until a hard reload. */
    headerWrap.style.opacity = ".4";
    headerWrap.style.filter = "grayscale(.3)";
    headerWrap.style.pointerEvents = "none";
    headerWrap.setAttribute("data-lt-telegram-dimmed", "1");
    if (settingsBlock) {
      settingsBlock.style.opacity = ".4";
      settingsBlock.style.filter = "grayscale(.3)";
      settingsBlock.style.pointerEvents = "none";
      settingsBlock.setAttribute("data-lt-telegram-dimmed", "1");
    }

    /* Badge + click-catching overlay are free-floating elements appended
       to <body> (same pattern used everywhere else in this file for
       modals/overlays) instead of being inserted into the React-managed
       parent -- so they can be added, repositioned, or removed on every
       pass with zero risk to Settings' own DOM. Position is recomputed
       every call via positionVisuals() below (clamped so the overlay's
       click-catcher never reaches past the top of the fixed bottom nav
       bar), so it tracks the real content even if the layout shifts. */
    var overlay = document.getElementById("lt-telegram-gate-overlay");
    var badge = document.getElementById("lt-telegram-gate-badge");
    var isFirstAppearance = !overlay;

    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "lt-telegram-gate-overlay";
      overlay.style.cssText = "position:absolute;z-index:1500;cursor:pointer;background:transparent;";
      overlay.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        showUpgradePrompt("Telegram daily reports are a premium feature. Upgrade to unlock.");
      });
      document.body.appendChild(overlay);
    }
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "lt-telegram-gate-badge";
      badge.style.cssText = "position:absolute;z-index:1501;background:hsl(230 40% 16%);color:#fff;font-size:10px;font-weight:800;letter-spacing:.05em;padding:4px 9px;display:flex;align-items:center;gap:4px;pointer-events:none;";
      badge.innerHTML = "\uD83D\uDD12 PRO";
      document.body.appendChild(badge);
    }

    function positionVisuals() {
      var hRect = headerWrap.getBoundingClientRect();
      var bRect = (settingsBlock || headerWrap).getBoundingClientRect();
      var t = hRect.top + window.scrollY;
      var b = bRect.bottom + window.scrollY;
      var nav = document.querySelector(".fixed.bottom-0.left-0.right-0.z-50");
      if (nav) {
        var navT = nav.getBoundingClientRect().top + window.scrollY;
        if (b > navT) b = navT;
      }
      overlay.style.left = (hRect.left + window.scrollX) + "px";
      overlay.style.top = t + "px";
      overlay.style.width = hRect.width + "px";
      overlay.style.height = (b - t) + "px";
      badge.style.left = Math.max(0, hRect.right + window.scrollX - 78) + "px";
      badge.style.top = (t + 10) + "px";
    }

    /* First time this badge/overlay pair is created (e.g. right after
       navigating into Settings), the Telegram row's header text is
       already in the DOM but the rest of the screen -- the injected
       account card above it, the Goal Type buttons, etc. -- can still be
       a beat away from its final layout (React effects/data still
       settling). Positioning off that not-yet-settled rect is what put
       the badge up near the navy "Settings" banner for ~1s before the
       next poll/mutation pass recomputed it correctly and it visibly
       jumped down onto the Telegram row. Hide the pair on this first
       paint and reveal them only after multiple animation frames, by which
       point layout has settled, so they simply appear once, already in
       the right place -- no teleport. Every later call still repositions
       them live via positionVisuals() above, exactly as before. */
    if (isFirstAppearance) {
      overlay.style.visibility = "hidden";
      badge.style.visibility = "hidden";
      overlay.style.opacity = "0";
      badge.style.opacity = "0";
      
      // Use multiple animation frames to ensure layout is fully settled
      var framesToWait = 4;
      var frameCount = 0;
      
      function waitForSettledLayout() {
        frameCount++;
        if (frameCount < framesToWait) {
          requestAnimationFrame(waitForSettledLayout);
          return;
        }
        
        positionVisuals();
        overlay.style.visibility = "";
        badge.style.visibility = "";
        overlay.style.transition = "opacity 0.2s ease";
        badge.style.transition = "opacity 0.2s ease";
        overlay.style.opacity = "1";
        badge.style.opacity = "1";
      }
      
      requestAnimationFrame(waitForSettledLayout);
    } else {
      positionVisuals();
    }
  }

  /* Sweeps every text node in the document and swaps the literal "₹"
     glyph for the user's chosen currency symbol. Needed because the
     hardcoded ₹ in screens like the Time Value Calculator is baked
     into the compiled app bundle and re-renders as "₹" on every
     React update — this keeps it in sync with the saved currency. */
  function replaceRupeeGlobally() {
    var cur = getCurrency();
    var target = cur.code === "INR" ? "Rs." : cur.symbol;
    /* Both the ₹ glyph AND the literal "Rs." are hardcoded across screens.
       Replace whichever is present with the user's chosen symbol. */
    var hasOld = function (s) { return s && (s.indexOf("\u20B9") !== -1 || s.indexOf("Rs.") !== -1); };
    var swap = function (s) { return s.split("\u20B9").join(target).split("Rs.").join(target); };
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!hasOld(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        var p = node.parentNode;
        if (p && (p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.isContentEditable)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var node, hits = [];
    while ((node = walker.nextNode())) hits.push(node);
    hits.forEach(function (n) { n.nodeValue = swap(n.nodeValue); });
    document.querySelectorAll("input[placeholder], button, [title]").forEach(function (el) {
      if (el.placeholder && hasOld(el.placeholder)) el.placeholder = swap(el.placeholder);
      if (el.title && hasOld(el.title)) el.title = swap(el.title);
    });
  }

  var nativeConfirm = window.confirm;
  window.confirm = function (msg) {
    if (typeof msg === "string" && msg.indexOf("date of birth and retire date") !== -1) {
      var goal = getGoalType();
      msg = msg.replace(/date of birth and retire date/g, "date of birth and " + goal.dateLabel.toLowerCase());
    }
    return nativeConfirm(msg);
  };

  /* ══════════════════════════════════════════════════════════════════════════
     FEATURE — 6 Jars Money Management System
     Implements T. Harv Eker's 6-jar system inside Life Hub.
     Reads the monthly salary from the Time Value Calculator (TIMEVALUE_KEY).
     If not set, shows a "setup required" gate identical to Life Value.
  ══════════════════════════════════════════════════════════════════════════ */

  var JARS_DEFAULTS = [
    { id: "nec",  name: "Necessities",       pct: 55, color: "#22c55e", light: "#dcfce7" },
    { id: "ffa",  name: "Freedom", pct: 10, color: "#f59e0b", light: "#fef3c7" },
    { id: "ltss", name: "Long-Term Savings", pct: 10, color: "#8b5cf6", light: "#ede9fe" },
    { id: "ent",  name: "Entertainment/Fun", pct: 10, color: "#ef4444", light: "#fee2e2" },
    { id: "edu",  name: "Education/Knowledge", pct: 10, color: "#3b82f6", light: "#dbeafe" },
    { id: "give", name: "Donation",          pct:  5, color: "#ec4899", light: "#fce7f3" }
  ];

  function getJarsConfig() {
    var saved = readJson(JARS_KEY, null);
    if (!saved || !Array.isArray(saved.jars) || saved.jars.length < 1) {
      var now = today();
      return {
        jars: JARS_DEFAULTS.map(function (d) {
          return { id: d.id, name: d.name, pct: d.pct, color: d.color, light: d.light, setupDate: now };
        }),
        setupDate: now
      };
    }
    return saved;
  }

  function saveJarsConfig(config) { writeJson(JARS_KEY, config); }

  /* 6 Jars now keeps its own monthly salary, set directly from within 6 Jars
     via the Edit button — it is completely independent of the Time Value
     Calculator now (no gate, no read/write coupling either direction).
     If nothing has been entered yet, this returns null and the UI shows an
     empty monthly-salary state instead of the old "setup required" gate. */
  function getJarsSalary() {
    var saved = readJson(JARS_SALARY_KEY, null);
    var v = saved && Number(saved.salary);
    return v > 0 ? v : null;
  }
  function setJarsSalary(v) {
    var n = Number(v);
    writeJson(JARS_SALARY_KEY, { salary: n > 0 ? n : null, updatedAt: Date.now() });
  }
  /* Back-compat alias used elsewhere in this file. */
  function getMonthlySalary() { return getJarsSalary(); }

  /* Fill = how far through the current calendar month we are (0 → 92 %). */
  function currentMonthFillPct() {
    var now  = new Date();
    var day  = now.getDate();                                          /* 1-31 */
    var last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(); /* days in month */
    return Math.min(92, (day / last) * 92);
  }

  /* Whole months elapsed since the 6 Jars were configured (0 if set up this month).
     Used to accumulate each jar's "so far" amount month-by-month. */
  function monthsSinceJarsSetup(config) {
    var s = (config && config.setupDate) || today();
    var start;
    try { start = new Date(s.replace(/-/g, "/")); } catch (e) { start = new Date(); }
    var now = new Date();
    var months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
    return Math.max(0, months);
  }

  /* Render a single jar card HTML string.
     Primary number = monthly allocation (salary × pct%).
     Sub-label = estimated amount received so far this month. */
  function buildJarCard(jar, monthlySalary, idx, monthsSinceSetup) {
    var monthly     = monthlySalary * jar.pct / 100;
    var fillPct     = Math.min(100, monthsSinceSetup);
    /* Accumulated over whole months since setup */
    var soFarAmt    = monthly * monthsSinceSetup;
    var delay       = (idx * 0.18).toFixed(2);
    return (
      '<div class="lt-jar-card">' +
        '<div class="lt-jar-body-wrap">' +
          '<div class="lt-jar-track">' +
            '<div class="lt-jar-liquid" id="lt-jliq-' + jar.id + '" style="background:' + jar.color + ';height:0%;transition-delay:' + delay + 's" data-fill="' + fillPct.toFixed(1) + '">' +
              '<div class="lt-jar-shine"></div>' +
              '<div class="lt-jar-bubble" style="animation-delay:' + (idx * 0.4).toFixed(1) + 's"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<span class="lt-jar-pct-pill" style="background:' + jar.color + '">' + jar.pct + '%</span>' +
        '<p class="lt-jar-name">' + escapeHtml(jar.name) + '</p>' +
        '<p class="lt-jar-saved">' + money0(monthly) + '/mo</p>' +
        '<p class="lt-jar-monthly">' + money0(soFarAmt) + ' accumulated</p>' +
      '</div>'
    );
  }

  var _jarsAnimTimer = null;
  function triggerJarAnimation() {
    if (_jarsAnimTimer) clearTimeout(_jarsAnimTimer);
    _jarsAnimTimer = setTimeout(function () {
      document.querySelectorAll('.lt-jar-liquid[data-fill]').forEach(function (el) {
        el.style.height = (parseFloat(el.getAttribute('data-fill')) || 0) + '%';
      });
    }, 80);
  }

  function renderSixJars() {
    var monthlySalary = getJarsSalary();
    var config   = getJarsConfig();
    var totalPct = config.jars.reduce(function (s, j) { return s + (Number(j.pct) || 0); }, 0);

    var salaryValHtml = monthlySalary
      ? '<span class="lt-jars-sum-val">' + money0(monthlySalary) + '</span>'
      : '<span class="lt-jars-sum-val lt-jars-sum-empty">\u2014</span>';

    /* Actions live directly UNDER the summary — one clean row, left = Jar
       Settings, right = Edit salary. A single tap-target each. */
    var summaryActions =
      '<div style="display:flex;gap:8px;align-items:stretch;margin:0 0 14px">' +
        '<button class="lt-jars-settings-btn" id="lt-jars-open-settings" style="flex:1;margin-bottom:0;width:auto">\u2699\uFE0F\u2003Jar Settings</button>' +
        (monthlySalary
          ? '<button class="lt-jars-edit-salary-btn lt-jars-edit-salary-btn--small" id="lt-jars-edit-salary" style="flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;padding:0 14px;border-radius:12px;font-size:13px;margin:0">\u270F\uFE0F Edit salary</button>'
          : '<button class="lt-jars-edit-salary-btn lt-jars-edit-salary-btn--small" id="lt-jars-edit-salary" style="flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;padding:0 14px;border-radius:12px;font-size:13px;margin:0;background:#111114;color:#fff">\u270F\uFE0F Set salary</button>') +
      '</div>';

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("6 Jars", "Your monthly salary split across your purposeful jars.") +
        '<div class="lt-jars-summary">' +
          '<div class="lt-jars-sum-item"><span class="lt-jars-sum-label">Monthly Salary</span>' + salaryValHtml + '</div>' +
          '<div class="lt-jars-sum-item"><span class="lt-jars-sum-label">Allocated</span><span class="lt-jars-sum-val" style="font-size:15px">' + totalPct + '% of salary</span></div>' +
        '</div>' +
        summaryActions +
        (monthlySalary
          ? '<div class="lt-jars-grid">' +
              config.jars.map(function (jar, i) { return buildJarCard(jar, monthlySalary, i, monthsSinceJarsSetup(config)); }).join("") +
            '</div>'
          : '<div class="lt-tool-card" style="text-align:center;padding:24px 16px;margin-bottom:16px">' +
              '<div style="display:flex;justify-content:center;align-items:center;margin-bottom:10px"><img src="assets/icons/jar-savings.png" style="width:64px;height:64px;object-fit:contain;opacity:.7"/></div>' +
              '<p class="lt-card-subtitle">Set your monthly salary above to see it split across the 6 jars.</p>' +
            '</div>')
      '</div>';

    if (monthlySalary) triggerJarAnimation();

    var settingsBtn = document.getElementById("lt-jars-open-settings");
    if (settingsBtn) settingsBtn.addEventListener("click", renderJarSettings);
    var editSalaryBtn = document.getElementById("lt-jars-edit-salary");
    if (editSalaryBtn) editSalaryBtn.addEventListener("click", renderJarSalaryEdit);
  }

  /* Small in-place sheet for setting/editing the 6 Jars monthly salary.
     Fully independent from the Time Value Calculator in both directions. */
  function renderJarSalaryEdit() {
    var current = getJarsSalary();
    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        toolHeader("Monthly Salary", "Used only for 6 Jars \u2014 separate from the Time Value Calculator.", "lt-jars-salary-back") +
        '<div class="lt-tool-card">' +
          '<label class="lt-form-label" for="lt-jars-salary-input">Monthly salary</label>' +
          '<input id="lt-jars-salary-input" class="lt-form-input" type="number" inputmode="decimal" min="0" step="1" placeholder="e.g. 50000" value="' + (current ? current : "") + '"/>' +
          '<div class="lt-form-actions" style="margin-top:16px;gap:10px">' +
            '<button class="lt-tool-secondary lt-cancel-btn" id="lt-jars-salary-cancel">Cancel</button>' +
            '<button class="lt-tool-primary" id="lt-jars-salary-save">Save</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var input = document.getElementById("lt-jars-salary-input");
    var saveBtn = document.getElementById("lt-jars-salary-save");
    var cancelBtn = document.getElementById("lt-jars-salary-cancel");
    var backBtn = document.getElementById("lt-jars-salary-back");
    /* ← Back steps back into 6 Jars instead of closing the whole tool. */
    if (backBtn) backBtn.addEventListener("click", renderSixJars);
    if (input) setTimeout(function () { input.focus(); }, 50);
    if (cancelBtn) cancelBtn.addEventListener("click", renderSixJars);
    if (saveBtn) saveBtn.addEventListener("click", function () {
      var v = input ? Number(input.value) : 0;
      setJarsSalary(v > 0 ? v : null);
      renderSixJars();
    });
  }

  function renderJarSettings() {
    var config = getJarsConfig();
    var JAR_COLORS = ["#22c55e","#f59e0b","#8b5cf6","#ef4444","#3b82f6","#ec4899","#06b6d4","#f97316","#84cc16","#a855f7"];

    function buildRowsHtml(jars) {
      return jars.map(function (jar, i) {
        return (
          '<div class="lt-jar-set-row" data-idx="' + i + '">' +
            '<div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">' +
              '<div class="lt-jar-swatch" style="background:' + jar.color + '"></div>' +
              '<input class="lt-jar-set-name" data-idx="' + i + '" type="text" value="' + escapeHtml(jar.name) + '" maxlength="20" placeholder="Jar name"/>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0">' +
              '<input class="lt-jar-set-pct" data-idx="' + i + '" type="number" min="0" max="100" step="1" value="' + jar.pct + '"/>' +
              '<span style="font-size:12px;color:hsl(var(--muted-foreground));font-weight:700">%</span>' +
              '<button class="lt-jar-remove-btn" data-idx="' + i + '" style="border:none;background:transparent;color:#ef4444;font-size:16px;cursor:pointer;padding:2px 4px;line-height:1">&times;</button>' +
            '</div>' +
          '</div>'
        );
      }).join("");
    }

    var initTotal = config.jars.reduce(function (s, j) { return s + j.pct; }, 0);

    activeOverlay.innerHTML =
      '<div class="lt-tool-shell">' +
        '<div class="lt-tool-top">' +
          '<button class="lt-tool-close" id="lt-jar-back">\u2190 Back</button>' +
          '<div>' +
            '<p class="lt-tool-kicker">Life Hub</p>' +
            '<h1 class="lt-tool-heading">Jar Settings</h1>' +
            '<p class="lt-tool-description">Rename jars and set monthly percentages. They should add up to 100%.</p>' +
          '</div>' +
        '</div>' +
        '<div class="lt-tool-card">' +
          '<p class="lt-card-title">Your ' + config.jars.length + ' jars</p>' +
          '<p class="lt-card-subtitle" id="lt-jar-total-msg">Total: ' + initTotal + '%' + (Math.abs(initTotal - 100) < 0.1 ? ' \u2713' : ' (should be 100%)') + '</p>' +
          '<div id="lt-jar-set-rows">' + buildRowsHtml(config.jars) + '</div>' +
          '<button id="lt-jar-add" style="width:100%;margin-top:12px;padding:10px;border:2px dashed hsl(var(--border));background:transparent;border-radius:10px;font-weight:700;font-size:13px;color:hsl(var(--muted-foreground));cursor:pointer">+ Add Jar</button>' +
        '</div>' +
        '<div class="lt-form-actions">' +
          '<button class="lt-tool-secondary" id="lt-jar-reset">Reset defaults</button>' +
          '<button class="lt-tool-primary" id="lt-jar-save">Save Settings</button>' +
        '</div>' +
      '</div>';

    function refreshRows() {
      var newConfig = getJarsConfig();
      var rowsEl = document.getElementById("lt-jar-set-rows");
      var titleEl = activeOverlay.querySelector(".lt-card-title");
      if (rowsEl) rowsEl.innerHTML = buildRowsHtml(newConfig.jars);
      if (titleEl) titleEl.textContent = "Your " + newConfig.jars.length + " jars";
      updateTotalLabel();
      bindEvents();
    }

    function updateTotalLabel() {
      var total = 0;
      activeOverlay.querySelectorAll('.lt-jar-set-pct').forEach(function (inp) { total += Number(inp.value) || 0; });
      var msg = document.getElementById("lt-jar-total-msg");
      if (msg) {
        msg.textContent = "Total: " + total + "%" + (Math.abs(total - 100) < 0.1 ? " \u2713" : " (should be 100%)");
        msg.style.color = Math.abs(total - 100) < 0.1 ? "#22c55e" : "#ef4444";
      }
    }

    function bindEvents() {
      activeOverlay.querySelectorAll('.lt-jar-set-pct').forEach(function (inp) {
        inp.addEventListener('input', updateTotalLabel);
      });
      activeOverlay.querySelectorAll('.lt-jar-remove-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-idx'));
          var cfg = getJarsConfig();
          if (cfg.jars.length <= 1) {
            var msgEl = document.getElementById("lt-jar-total-msg");
            if (msgEl) {
              msgEl.textContent = "You need at least one jar.";
              msgEl.style.color = "#ef4444";
              msgEl.style.fontWeight = "800";
            }
            return;
          }
          cfg.jars.splice(idx, 1);
          saveJarsConfig(cfg);
          refreshRows();
        });
      });
    }

    updateTotalLabel();
    bindEvents();

    function goBackToJars() {
      /* Remove our back-stack entry (once only) and re-render. */
      if (window.LTBackStack && window.LTBackStack.length) {
        var i = window.LTBackStack.indexOf(goBackToJars);
        if (i >= 0) window.LTBackStack.splice(i, 1);
      }
      renderSixJars();
      return true;
    }
    if (window.LTBackStack) {
      window.LTBackStack = (window.LTBackStack || []).filter(function (h) { return h !== goBackToJars; });
      window.LTBackStack.push(goBackToJars);
    } else {
      window.LTBackStack = [goBackToJars];
    }

    var backBtn = document.getElementById("lt-jar-back");
    if (backBtn) backBtn.addEventListener("click", goBackToJars);

    var addBtn = document.getElementById("lt-jar-add");
    if (addBtn) addBtn.addEventListener("click", function () {
      var cfg = getJarsConfig();
      var colorIdx = cfg.jars.length % JAR_COLORS.length;
      cfg.jars.push({ id: "jar_" + Date.now(), name: "New Jar", pct: 0, color: JAR_COLORS[colorIdx], light: "#f3f4f6", setupDate: today() });
      saveJarsConfig(cfg);
      refreshRows();
    });

    var resetBtn = document.getElementById("lt-jar-reset");
    if (resetBtn) resetBtn.addEventListener("click", function () {
      var now = today();
      saveJarsConfig({
        jars: JARS_DEFAULTS.map(function (d) {
          return { id: d.id, name: d.name, pct: d.pct, color: d.color, light: d.light, setupDate: now };
        }),
        setupDate: now
      });
      renderSixJars();
    });

    var saveBtn = document.getElementById("lt-jar-save");
    if (saveBtn) saveBtn.addEventListener("click", function () {
      var cfg = getJarsConfig();
      var newJars = cfg.jars.map(function (jar, i) {
        var nameEl = activeOverlay.querySelector('.lt-jar-set-name[data-idx="' + i + '"]');
        var pctEl  = activeOverlay.querySelector('.lt-jar-set-pct[data-idx="' + i + '"]');
        var newName = (nameEl ? nameEl.value.trim() : "") || jar.name;
        var newPct  = pctEl ? Math.max(0, Math.min(100, Math.round(Number(pctEl.value) || 0))) : jar.pct;
        var setupDate = (newPct !== jar.pct) ? today() : (jar.setupDate || today());
        return { id: jar.id, name: newName, pct: newPct, color: jar.color, light: jar.light, setupDate: setupDate };
      });
      var total = newJars.reduce(function (s, j) { return s + j.pct; }, 0);
      if (total <= 0 || total > 100) {
        /* In-tool error banner — NOT app-wide popover, it lives inside the
           jar settings card. */
        var msgEl = document.getElementById("lt-jar-total-msg");
        if (msgEl) {
          msgEl.textContent = "\u26A0\uFE0F Percentages must add up to 100% or less. Currently: " + total + "%";
          msgEl.style.color = "#ef4444";
          msgEl.style.fontWeight = "800";
          var card = activeOverlay.querySelector(".lt-tool-card");
          if (card) {
            card.style.animation = "none";
            void card.offsetHeight; /* reflow */
            card.style.animation = "lt-shell-in .3s cubic-bezier(.22,.61,.36,1)";
          }
        }
        return;
      }
      saveJarsConfig({ jars: newJars, setupDate: cfg.setupDate || today() });
      renderSixJars();
    });
  }

  /* Expose back-button handler for Android's onBackPressed */
  window.LTHandleBack = function () {
    /* Nested back stack for tools with internal screens (e.g. Jar Settings).
       Consumers pop a handler (it runs renderSixJars etc.) before we close
       the outer overlay. */
    if (window.LTBackStack && window.LTBackStack.length) {
      var h = window.LTBackStack.pop();
      try { if (h) return h() === true; } catch (e) { /* fall through */ }
    }
    /* Category tag sheet first — it sits above every other overlay. */
    if (catModalRoot) {
      closeCategoryModal("cancel");
      return true;
    }
    if (activeOverlay) {
      /* Native Back calls US (LTHandleBack) and returns without touching WebView
         history — so WE must pop the entry openOverlay() pushed. Otherwise one
         dead entry remains per tool and Back needs an extra press to leave
         Life Hub. (The popstate path passes true because there the entry was
         already consumed — this path does not.) */
      closeOverlay();
      return true;
    }
    /* Full View report/share overlays (they push their own history). */
    if (fvHandleBack()) return true;
    /* React bottom sheets (activity picker / log block / etc.) — they are
       fixed full-screen overlays with a backdrop, not activeOverlay. */
    var reactSheet = document.querySelector('[class*="fixed inset-0"][class*="z-["]');
    if (reactSheet && reactSheet.offsetParent !== null) {
      var dismiss = reactSheet;
      /* Backdrop click dismisses these sheets (same as tapping outside). */
      try { dismiss.click(); } catch (e) {}
      return true;
    }
    /* Step back through SPA history */
    if (window.history && window.history.length > 1) {
      window.history.back();
      return true;
    }
    return false;
  };

  /* Also listen for popstate so Android back button works for SPA navigation
     even when LTHandleBack is not called directly by the WebView */
  window.addEventListener("popstate", function () {
    /* A deep link from the alert is opening a tool — ignore the popstate
       caused by handing control back from the full-screen alert. */
    if (window.__ltDeepLinkUntil && Date.now() < window.__ltDeepLinkUntil) return;
    if (catModalRoot) {
      closeCategoryModal("popstate");
      return;
    }
    if (activeOverlay) {
      closeOverlay(true); /* popstate already consumed the history entry */
      return;
    }
    /* Full View: a pop (← flow or Android back) closes the top overlay.
       Close ONLY — never history.back() from inside popstate (that would
       double-pop a report+share stack and close both at once). */
    var fvTop = document.getElementById("lt-fv-share-overlay") || document.getElementById("lt-fv-report-overlay");
    if (fvTop) {
      if (_fvPushes > 0) _fvPushes--;
      fvCloseOverlay(fvTop);
    }
  });

  /* P12 REMOVED: applyTimerZoom, scheduleZoom, lockTimerPageScroll
     The Timer tab now uses normal scroll like every other tab.
     React owns all layout and navigation. */

  function normalizeMinuteUnits() { /* removed — fmtMins uses consistent 'm' everywhere */ }

  /* ── Expose back-button handler for Android's onBackPressed */

  /* Every step below patches a live React tree that can re-render out from
     under us mid-pass (an element we looked up a line ago can already be
     gone). Each step used to run unguarded, so a single stale-element
     exception would abort the whole pass — including the later steps that
     restore normal scrolling and (crucially) whatever step the nav-mask
     handler was waiting on to call hideNavMask(). That's what caused the
     Settings screen to go permanently white: the mask went up, the pass
     threw partway through on that route, and nothing ever ran to lift it
     until a full reload reset everything. Wrapping every step individually
     means one bad step just gets skipped for this tick — everything else
     still runs, and the caller still gets back a normal return so its own
     cleanup (hideNavMask, etc.) always fires. */
  function safeRun(fn) {
    try { fn(); } catch (e) { if (window.console) console.error("[minutics enhancements]", fn.name || "step", e); }
  }


  /* ADDITIVE: inject the Focus Formulas tile (mountLifeHubTools is not
     invoked by this app version, so add ours independently). */
  function addFormulasTile() {
    try {
      if (activeOverlay) return;
      var grid = findTileGrid();
      if (!grid) {
        var anyTile = document.querySelector('[data-lifetime-tool]');
        grid = anyTile ? anyTile.parentElement : null;
      }
      if (!grid) return;
      if (grid.querySelector('[data-lifetime-tool="formulas"]')) return;
      grid.appendChild(makeTile("formulas", "\uD83E\uDDE0", "Focus Formulas",
        "Switch Tax, Hemingway, Parkinson, Buffett, Ultradian, 10-10-10.",
        "#EEF2FF", "#4F46E5", false, "productivity"));
    } catch (e) {}
  }
  function runEnhancements(structural) {
    addFormulasTile();
    /* structural === false means this pass was triggered by pure TEXT
       re-renders (the 1s nav clock, elapsed counters) — the full-DOM text
       normalizers below only matter when real ELEMENTS mount (new rows,
       new screens) or on a route change, so a tick-triggered pass skips
       them entirely. That, plus the data-lt-tick observer exclusion, is
       what stopped the app burning CPU every half second while idle. */
    var deep = structural !== false;
    var p = location.pathname + location.hash;
    sweepStuckUi();
    var onHome = (location.pathname === "/" && !location.hash) || location.hash === "#/" || location.hash === "#";
    var onActivity = p.indexOf("/activity") !== -1;
    var onTimerOrActivity = onHome || onActivity || location.pathname === "/";
    var onLifeHub = p.indexOf("/life-hub") !== -1 || p.indexOf("/timeline") !== -1;
    var onJournal = p.indexOf("/journal") !== -1;
    /* During a hold-slide swipe, a peek copy of the target page is mounted
       before the route commits. If that peek is the Journal, treat it as the
       journal page so its Full view buttons inject into the live preview too
       (otherwise the peeked Journal was missing its Full view pill). */
    if (!onJournal) {
      try {
        var _peekPane = document.querySelector("[data-lt-peek]");
        if (_peekPane && (_peekPane.getAttribute("data-lt-peek") || "").indexOf("journal") !== -1) onJournal = true;
      } catch (e) {}
    }
    /* One-time setup — always run */
    safeRun(migrateOldProPlan);
    safeRun(checkPlanExpiry);
    safeRun(addStyle);
    safeRun(addStyle2);
    safeRun(addStyle3);
    safeRun(seedDefaultActivities);
    safeRun(fixDarkActivityColors);
    safeRun(fixDuplicateActivityColors);
    safeRun(enforceActivityGraceIfNeeded);
    safeRun(normalizeMinuteUnits);
    /* Remove any stray compiled account card (React now owns Settings) */
    var stray = document.getElementById("lt-account-card");
    if (stray && stray.parentNode) stray.parentNode.removeChild(stray);
    /* Timer / Activity page */
    if (onTimerOrActivity) {
      if (deep) {
        safeRun(normalizeOriginalLabels);
        safeRun(ensureActivityActionDescriptions);
        safeRun(replaceRupeeGlobally);
      }
      safeRun(hijackDateInputs);
      safeRun(pollRunningTimer);
      safeRun(checkIdleNudge);
      safeRun(updateStreak);
    }
    /* Journal page */
    if (onJournal) {
      safeRun(injectJournalFullView);
    }
  }

  /* Runs the full enhancement pass, but throttled + de-duplicated so a burst
     of DOM mutations can't pile up multiple runs back-to-back (see notes at
     the bottom near where this is wired up to the MutationObserver). Kept
     at module scope so navigation handlers can also call the *immediate*
     variant below when a tab switch needs instant cleanup. */
  var _enhanceScheduled = false;
  var _lastEnhanceRun = 0;
  /* Route the last pass ran on — the throttle only holds when the route is
     UNCHANGED. The MutationObserver microtask fires BEFORE React's passive
     effect (the lt-route-change dispatch), so the first post-navigation
     mutation can arrive before _routeFreshUntil is set; comparing routes
     directly closes that race ("Full view injected ~1s late on the first
     switch"). */
  var _lastRunRoute = null;
  var _enhanceBusyRetries = 0;
  var _enhanceInputRetries = 0;
  /* Set by the MutationObserver when a batch added REAL elements (rows,
     tiles, sheets mounting); pure characterData ticks leave it false so
     the pass can skip the full-DOM text walks. */
  var _lastMutStructural = false;
  /* How many times the 500ms throttle has re-armed back-to-back on the
     same route. Capped below: the old "always reschedule, never drop"
     rule let continuous text ticks re-run the FULL pass every 500ms
     forever — the idle CPU machine behind the lag. */
  var _enhanceChainCount = 0;
  function scheduleEnhance() {
    if (_enhanceScheduled) return;
    _enhanceScheduled = true;
    window.requestAnimationFrame(function () {
      _enhanceScheduled = false;
      /* Swipe tracking/glide in progress: mutating the DOM now re-rasters
         the composited panes and can pop content into a moving page (the
         slide-switch flicker). Never run MID-swipe — but never DROP the
         pass either: the swipe's own manual pass can race React's row
         mount (e.g. the Journal mounting after the immediate pass already
         ran), and a dropped mutation never came back, so the "Full view"
         pill stayed gone until some unrelated mutation re-triggered a run.
         Retry on a timer instead (async — zero work on the touch path)
         until the glide ends. Bounded so a stuck flag can't loop forever. */
      if (document.body && document.body.dataset && document.body.dataset.ltSwipe) {
        if (_enhanceBusyRetries < 15) {
          _enhanceBusyRetries++;
          _enhanceScheduled = true;
          setTimeout(function () { _enhanceScheduled = false; scheduleEnhance(); }, 150);
        } else {
          _enhanceBusyRetries = 0;
        }
        return;
      }
      _enhanceBusyRetries = 0;
      /* Inside the post-navigation freshness window the pass runs NOW: the
         rows mounting at this moment (Journal list, Life Hub tiles) ARE the
         content the user is waiting for. */
      var freshNav = Date.now() < _routeFreshUntil;
      /* Input-wins for the MUTATION path only (typing re-renders etc.):
         never START a heavy pass while a finger is moving or an interaction
         is <400ms old. Deferred250ms at a time; 6s floor so a non-stop
         interaction stream can't defer it forever. Automation dispatches no
         pointer events (_sawPointer false) → runs immediately. */
      if (!freshNav && _sawPointer && _inputBusy() && _enhanceInputRetries < 24) {
        _enhanceInputRetries++;
        _enhanceScheduled = true;
        setTimeout(function () { _enhanceScheduled = false; scheduleEnhance(); }, 250);
        return;
      }
      _enhanceInputRetries = 0;
      var now = Date.now();
      var routeNow = location.pathname + location.hash;
      if (!freshNav && now - _lastEnhanceRun < 500 && routeNow === _lastRunRoute) {
        /* Throttled window: this used to DISCARD the pass forever. If React
           mounted the target DOM right after a just-finished pass (the exact
           post-swipe Journal case), that discarded mutation was the only
           trigger and nothing re-ran — enhancements silently missing until
           reload. Reschedule the remainder instead; one pending timer max.
           BURST CAP: at most 2 re-arms per route, then it stops — anything
           genuinely new gets a fresh observer trigger or the 3s safety net;
           continuous tick mutations no longer chain full passes forever. */
        if (_enhanceChainCount >= 2) { _enhanceChainCount = 0; return; }
        _enhanceChainCount++;
        _enhanceScheduled = true;
        setTimeout(function () {
          _enhanceScheduled = false;
          scheduleEnhance();
        }, Math.max(50, 500 - (now - _lastEnhanceRun)));
        return;
      }
      _enhanceChainCount = 0;
      _lastEnhanceRun = now;
      _lastRunRoute = routeNow;
      window.__ltLastEnhanceRun = now;
      try { window.__ltPassDebug = { path: 'mutation', retries: _enhanceInputRetries, structural: _lastMutStructural }; } catch (e) {}
      var _struct = _lastMutStructural;
      _lastMutStructural = false;
      if (!activeOverlay) runEnhancements(_struct);
    });
  }
  /* Bypasses the throttle entirely. Used right when we KNOW a tab/route
     changed (nav tap, pushState, popstate) — a normal throttled run can
     land up to ~500ms late, and if another tab switch happens inside that
     window the stray-tile cleanup in mountLifeHubTools() never gets a
     chance to run before the next mutation burst, which is exactly what
     let Life Hub tiles visibly leak into the Timer tab when switching
     quickly. This runs on the spot instead of waiting. */
  function runEnhancementsImmediate() {
    _enhanceScheduled = false;
    _lastEnhanceRun = Date.now();
    _lastRunRoute = location.pathname + location.hash;
    window.__ltLastEnhanceRun = _lastEnhanceRun;
    sweepStuckUi(); /* runs even while a (possibly stale) overlay is flagged —
                       the !activeOverlay gate below would otherwise never
                       let a stuck pass recover on navigation */
    if (!activeOverlay) runEnhancements();
  }

  /* ── Non-blocking navigation pass ────────────────────────────────────────
     runEnhancements is a full-DOM scan + writes. Two bugs lived in HOW this
     was scheduled:
       1) "switch tabs → 1.5s where nothing scrolls or clicks" — the rIC
          250ms deadline force-started the heavy pass right on top of the
          user's FIRST tap/scroll after a switch, freezing the page for the
          pass's whole runtime (and mutation-driven re-runs stacked another
          one ~500ms later).
       2) "the Full view pill only teleports in AFTER I release the slide" —
          while body[data-lt-swipe] was set the pass backed off 200ms ×15 and
          gave up at 3s, so a normal 1–2.5s hold NEVER got its peek
          injection; the pill appeared the instant the flag cleared.
     Scheduling rules now (input ALWAYS wins):
       • finger actively moving, or any interaction <400ms old → WAIT;
       • finger PARKED holding the slide peek (panes frozen) → RUN NOW —
         that's the safe controlled moment the manual pass always wanted;
       • glide/other gesture ownership → wait, unless the finger is parked;
       • 6s hard floor → run anyway so non-stop activity can't starve it;
       • automation (.click() / dispatched TouchEvents) never produces
         pointer events (_sawPointer stays false) → tests see an
         always-quiet page and keep their original timing. */
  var _navPassPending = null;
  var _sawPointer = false;
  var _inDown = false, _inMoved = 0, _inEnd = 0;
  /* Post-navigation freshness window: the tap that CAUSED a route change is
     always <400ms old, so the old "input wins" gate delayed EVERY nav pass
     by 400ms+ of retries, and the follow-up pass (Journal rows mount when
     their query data lands) got throttled behind it again — the "Full view
     takes ~1.5s to show after switching tabs" / "Life Hub tools missing
     right after opening" lag. For 2s after a route change, mutation-driven
     passes skip the input gate and the 500ms throttle (single-flight still
     applies). The swipe this gate protected no longer exists. */
  var _routeFreshUntil = 0;
  /* Trailing finger-position samples (last ~4×80ms) — "is the user LOOKING
     at the peek (held / drifting slowly) or THROWING the page (flick)?"
     Recency-of-move can't tell: a held finger on a touchscreen keeps firing
     sub-pixel pointermove jitter, and a flick pauses for a frame. Velocity
     can: a hold drifts ≤20px per 320ms; a flick moves hundreds. */
  var _posT = [], _posX = [], _posY = [];
  function _inNow() { try { return performance.now(); } catch (e) { return Date.now(); } }
  try {
    document.addEventListener('pointerdown', function () {
      _sawPointer = true; _inDown = true;
      _posT.length = 0; _posX.length = 0; _posY.length = 0;
    }, true);
    document.addEventListener('pointermove', function (ev) {
      if (_inDown) _inMoved = _inNow();
      try {
        var mt = _inNow();
        if (mt - (_posT.length ? _posT[_posT.length - 1] : 0) >= 80) {
          _posT.push(mt); _posX.push(ev.clientX); _posY.push(ev.clientY);
          while (_posT.length > 4) { _posT.shift(); _posX.shift(); _posY.shift(); }
        }
      } catch (e) {}
    }, true);
    var _inUp = function () { _inDown = false; _inEnd = _inNow(); };
    document.addEventListener('pointerup', _inUp, true);
    document.addEventListener('pointercancel', _inUp, true);
    window.addEventListener('blur', _inUp);
  } catch (e) {}
  function _inputBusy() {
    if (!_sawPointer) return false;
    var n = _inNow();
    if (_inDown && n - _inMoved < 260) return true; /* finger moving right now */
    if (!_inDown && n - _inEnd < 400) return true; /* just finished interacting */
    return false;
  }
  /* Finger DOWN and effectively still (hold / slow look-drag): displacement
     across the trailing ~320ms window ≤20px. Jitter (1–2px) counts as still;
     a flick (hundreds of px) does not. */
  function _fingerSettled() {
    if (!_sawPointer || !_inDown) return false;
    if (_posT.length < 2) return true; /* down, no meaningful movement sampled */
    var maxd = 0;
    for (var i = 0; i < _posX.length; i++) {
      for (var j = i + 1; j < _posX.length; j++) {
        var ax = _posX[i] - _posX[j]; if (ax < 0) ax = -ax;
        var ay = _posY[i] - _posY[j]; if (ay < 0) ay = -ay;
        if (ax > maxd) maxd = ax;
        if (ay > maxd) maxd = ay;
      }
    }
    return maxd <= 20;
  }
  function _scheduleNavPass(tries) {
    if (_navPassPending) return;
    var t = tries || 0;
    var attempt = function () {
      _navPassPending = null;
      var n = _inNow();
      var parked = _sawPointer && _inDown && n - _inMoved >= 260;
      /* Peek preview live ([data-lt-peek] mounted): the peek pane is the
         injection target, so the pass is allowed while the gesture owns the
         screen — but ONLY when the user is actually LOOKING at it: the
         finger is down and settled (hold, touch-jitter, or slow look-drag).
         A fast FLICK keeps the finger flying → falls through to the normal
         gates (a full DOM pass under a flick stuttered the slide and popped
         content mid-flight: "teleporting / screen flashing"). Post-release,
         the flag branch holds the pass until the glide commits. */
      var peekLive = !!document.querySelector('[data-lt-peek]');
      if (peekLive && (!_sawPointer || _fingerSettled())) {
        try { window.__ltPassDebug = { path: 'navpeek', t: t, busy: _inputBusy(), down: _inDown, sinceMove: Math.round(n - _inMoved), saw: _sawPointer }; } catch (e) {}
        runEnhancementsImmediate();
        return;
      }
      if (t >= 24) { try { window.__ltPassDebug = { path: 'navfloor', t: t, busy: _inputBusy(), down: _inDown, sinceMove: Math.round(n - _inMoved), saw: _sawPointer }; } catch (e) {} runEnhancementsImmediate(); return; } /* 6s floor */
      /* The tab switch IS the interaction — the old input gate here delayed
         every single nav pass by 400ms+ ("Full view / Life Hub tools show
         ~1.5s late"). Nothing to protect mid-gesture anymore: the slide
         switcher is gone. Only the (dead) swipe flag could ever defer. */
      if (document.body && document.body.dataset && document.body.dataset.ltSwipe &&
          !parked && _sawPointer) {
        _scheduleNavPass(t + 1);
        return;
      }
      try { window.__ltPassDebug = { path: 'nav', t: t, busy: _inputBusy(), down: _inDown, sinceMove: Math.round(n - _inMoved), saw: _sawPointer }; } catch (e) {}
      runEnhancementsImmediate();
    };
    /* rAF (post-commit, pre-paint) instead of requestIdleCallback's 250ms
       deadline: the new screen's DOM is already mounted when RouteWatcher
       dispatches, so the pass can inject right into it — the pill/tiles land
       in the FIRST painted frames of the new tab. A 120ms timeout mirrors it
       as a FALLBACK: rAF is frozen in hidden windows/background tabs (the
       pass then waited forever and only the slow throttle chain injected the
       pill — the residual "Full view takes over a second" on backgrounded
       sessions). Whichever fires first wins; `runOnce` keeps it single-shot. */
    if (t > 0) _navPassPending = setTimeout(attempt, 250);
    else {
      var _runOnce = false;
      var _firstRun = function () {
        if (_runOnce) return;
        _runOnce = true;
        _navPassPending = null;
        attempt();
      };
      _navPassPending = requestAnimationFrame(_firstRun);
      setTimeout(_firstRun, 120);
    }
  }

  /* P3+P4+P5 REMOVED: Nav mask system, installOverlayNavGuard, history patches
     The nav mask covered the screen during route transitions to hide
     unstyled React content. With React owning all UI, this is no longer
     needed. History patches (pushState/replaceState) and click interception
     are removed — React Router handles all navigation natively. */

  function killHighlighting() {
    if (document.getElementById("lt-no-highlight-style")) return;
    var s = document.createElement("style");
    s.id = "lt-no-highlight-style";
    s.textContent =
      "*{-webkit-tap-highlight-color:transparent!important;" +
      "outline:none!important;box-shadow:none!important;}" +
      /* NO :active here and NO border-color kill — holding a box (selected
         onboarding cards, Eat the Frog, selects) must keep its outline/border
         until release. Focus keeps outline suppressed (design) but borders
         stay visible so focused inputs/selects still show their state. */
      "*:focus,*:focus-visible{outline:none!important;" +
      "box-shadow:none!important;}";
    document.head.appendChild(s);
  }

  /* ── Display-over-other-apps (SYSTEM_ALERT_WINDOW) permission prompt ────
     Shown once profile setup is complete, for BOTH brand-new users (right
     after they finish onboarding) and pre-existing users who already have
     a profile from before this feature existed. Keeps re-checking on every
     load until the permission is actually granted OR the user explicitly
     skips it — a skip is permanent and the prompt never resurfaces after
     that (they can still grant it later from the phone's app settings). */
  var OVERLAY_SKIP_KEY = "lt_overlay_perm_skipped_v1";
  var _overlayModalShown = false;

  function overlayPermissionSkipped() {
    try { return localStorage.getItem(OVERLAY_SKIP_KEY) === "1"; } catch (e) { return false; }
  }

  function hasProfile() {
    try { return !!localStorage.getItem("lifetime_profile"); } catch (e) { return false; }
  }

  function showOverlayPermissionModal() {
    if (_overlayModalShown) return;
    if (document.getElementById("lt-overlay-perm-modal")) return;
    _overlayModalShown = true;

    var wrap = document.createElement("div");
    wrap.id = "lt-overlay-perm-modal";
    wrap.style.cssText =
      "position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-end;" +
      "justify-content:center;background:rgba(0,0,0,0.5);";
    wrap.innerHTML =
      '<div style="width:100%;max-width:430px;background:#fff;border-top-left-radius:20px;' +
      'border-top-right-radius:20px;padding:24px 20px 20px;box-sizing:border-box;font-family:inherit;">' +
        '<p style="font-size:18px;font-weight:800;margin:0 0 10px;color:#111;">Allow notifications?</p>' +
        '<p style="font-size:14px;line-height:1.5;color:#555;margin:0 0 20px;">' +
        'Minutics uses browser notifications to show routine reminders and your daily report, ' +
        'even when this tab isn\u2019t focused. You can change this anytime in your browser\u2019s site settings.' +
        '</p>' +
        '<button id="lt-overlay-perm-allow" style="width:100%;padding:14px;border:none;border-radius:12px;' +
        'background:#0369A1;color:#fff;font-weight:700;font-size:15px;margin-bottom:10px;">Allow</button>' +
        '<button id="lt-overlay-perm-skip" style="width:100%;padding:14px;border:1px solid #dc2626;' +
        'border-radius:12px;background:transparent;color:#dc2626;font-weight:700;font-size:15px;">' +
        'Skip, I will waste my time</button>' +
      '</div>';
    document.body.appendChild(wrap);

    document.getElementById("lt-overlay-perm-allow").addEventListener("click", function () {
      try {
        if (typeof window !== "undefined" && "Notification" in window) {
          window.Notification.requestPermission().then(function() {
            wrap.remove();
            _overlayModalShown = false;
          }).catch(function() {
            wrap.remove();
            _overlayModalShown = false;
          });
          return;
        }
      } catch (e) {}
      wrap.remove();
      _overlayModalShown = false;
    });
    document.getElementById("lt-overlay-perm-skip").addEventListener("click", function () {
      try { localStorage.setItem(OVERLAY_SKIP_KEY, "1"); } catch (e) {}
      wrap.remove();
      _overlayModalShown = false;
    });
  }

  function maybeShowOverlayPermissionModal() {
    /* REMOVED: notifications (and every other permission) are now collected
       by the onboarding permissions step, so nothing asks again after setup. */
    return;
  }

  /* Re-check periodically: covers the moment a brand-new user finishes the
     onboarding form (profile appears mid-session) and covers returning to
     the app after granting/denying via the system Settings screen. */
  setInterval(maybeShowOverlayPermissionModal, 2000);

  document.addEventListener("DOMContentLoaded", function () {
    /* P3+P4+P5 REMOVED: installOverlayNavGuard() and initial data-lt-route
       React Router handles all navigation natively. Body attribute is no
       longer needed since React owns route-based visibility. */
    killHighlighting();
    runEnhancements();
    ltUniversalGripDrag();
    /* React Router swapped screens (nav tap) → run the pass right now. The
       MutationObserver path above is throttled to one run per 500ms, so a
       fast tab switch right after another one dropped the new screen's
       pass entirely and painted the previous screen's injected UI for up
       to the next poll. RouteWatcher in _slice_shell.js dispatches this on
       every pathname change. */
    window.addEventListener("lt-route-change", function () {
      /* A tab switch must never leave an old screen's overlay, category
         prompt, or clock picker sitting on top of the new one (the overlay
         would also pause all enhancement passes while looking like a
         frozen, unscrollable app). */
      if (activeOverlay) closeOverlay();
      if (catModalRoot) { catModalPushedHistory = false; closeCategoryModal("popstate"); }
      if (document.getElementById("lt-clockpicker-overlay")) closeClockPicker();
      /* Fresh-navigation window: the tap that caused this switch is always
         <400ms old — mutations that mount the new screen's content (Journal
         rows, Life Hub tiles) inside this window run their enhancement
         pass instantly instead of waiting out input/age gates. */
      _routeFreshUntil = Date.now() + 2000;
      _enhanceChainCount = 0;
      _lastMutStructural = true; /* new screen = real elements → deep pass */
      /* Heavy pass runs right after paint (see _scheduleNavPass) — never on
         the navigation's critical path. */
      _scheduleNavPass();
    });
    setTimeout(maybeShowOverlayPermissionModal, 1200);
    /* Guard against a feedback loop: runEnhancements() itself writes to the
       DOM (restyled nav, replaced currency text, etc.), some of which is
       NOT wrapped in a [data-lt-enhancement]/[data-lt-tile-injected]
       container. Those writes count as "relevant" mutations, which used to
       immediately re-schedule another full runEnhancements() run, which
       writes to the DOM again, re-triggering the observer again — an
       unthrottled loop that quietly eats more and more CPU the longer the
       app sits idle, until an actual tap has to wait behind a backlog of
       queued runs (the multi-second freeze). Now: only one run may be
       scheduled at a time, and runs are throttled to at most one per 500ms
       (nav taps bypass this throttle via runEnhancementsImmediate above,
       so a fast tab switch still gets instant cleanup). */
    /* ── MutationObserver + polling ───────────────────────────────────────
       The observer watches for React re-renders and re-applies enhancements.
       normalizeMinuteUnits() is expensive (walks every text node in the DOM)
       so it's only called inside the throttled scheduleEnhance path, NOT
       directly in the observer callback. Fast poll covers cold-start where
       React paints in stages; slow poll is a safety net for edge cases. */
    var observer = new MutationObserver(function (mutations) {
      if (activeOverlay) return;
      /* Mid-gesture mutations wait: no auto pass while a swipe owns the DOM. */
      if (document.body && document.body.dataset && document.body.dataset.ltSwipe) return;
      var structural = false;
      var relevant = mutations.some(function (m) {
        /* characterData mutations report the TEXT node — which has NO
           .closest — so the old guard ("skip anything inside an
           enhancement container") always passed for text edits, and the
           nav clock's 1s re-render alone re-ran the FULL pass ~twice a
           second forever: the idle CPU machine behind "the app is super
           laggy even when doing nothing". Resolve to the owning element,
           ignore the app's own ticking readouts, and note whether any
           mutation added REAL elements (structural) so the pass knows if
           the expensive full-DOM text walks are worth running at all. */
        if (m.type === "childList" && m.addedNodes && m.addedNodes.length) structural = true;
        var el = (m.target && m.target.nodeType === 1) ? m.target
               : (m.target && m.target.parentElement) || null;
        if (!el || !el.closest) return true;
        return !el.closest("[data-lt-enhancement],[data-lt-tile-injected],[data-lt-tick]");
      });
      if (relevant) {
        if (structural) _lastMutStructural = true;
        scheduleEnhance();
      }
    });
    observer.observe(document.body, { childList:true, subtree:true, characterData:true });
    /* Fast-poll for the first 3 seconds after cold start (covers splash
       + initial paint) — reduced from 9s/100ms to 3s/200ms to cut CPU. */
    var fastPolls = 0;
    var fastTimer = setInterval(function () {
      fastPolls++;
      if (!document.body.dataset.ltSwipe && !activeOverlay) runEnhancements();
      if (fastPolls >= 8) clearInterval(fastTimer); /* ~1.6s at 200ms */
    }, 200);
    setInterval(function () {
      /* Skip the tick while a swipe is mid-flight — a background full pass
         during the glide would re-raster the panes (flicker). The next
         3s tick, or the route-change pass, catches anything it missed.
         LIGHT pass (structural=false): no full-DOM text walks — this is a
         forever-timer and must stay cheap; deep walks run on route
         changes and real element mounts only. */
      if (document.body.dataset.ltSwipe) return;
      sweepStuckUi();
      if (!activeOverlay) runEnhancements(false);
    }, 3000);
  });


/* ──────────────────────────────────────────────────────────────────────────
   FOCUS FORMULAS (ADDITIVE - nothing existing is removed or changed)
   Six productivity + behavioral-psychology features, separate storage key.
   ────────────────────────────────────────────────────────────────────────── */
var FORMULAS_KEY = "lt_formulas_v1";
function readFormulas() { try { return readJson(FORMULAS_KEY, {}) || {}; } catch (e) { return {}; } }
function writeFormulas(patch) {
  try { var d = readFormulas(); for (var k in patch) d[k] = patch[k]; writeJson(FORMULAS_KEY, d); } catch (e) {}
}
function formulasHourlyRate() { var tv = getTimeValue() || {}; return (Number(tv.perMinute) || 0) * 60; }
function formulasMoney(n) {
  var c = getCurrency(); var num = Number(n) || 0;
  return c.symbol + (Math.round(num * 100) / 100).toFixed(2);
}
function formulasTodayKey() { return localDayKey ? localDayKey() : new Date().toISOString().slice(0, 10); }

/* 1. Switch Tax (attention residue ~23m15s per switch) */
var SWITCH_RESIDUE_MIN = 23 + 15 / 60;
function formulasLogSwitch() {
  var d = readFormulas();
  var day = formulasTodayKey();
  var sw = d.switchTax || {};
  if (sw.day !== day) sw = { day: day, count: 0, total: sw.total || 0 };
  sw.count = (sw.count || 0) + 1;
  sw.total = (sw.total || 0) + 1;
  writeFormulas({ switchTax: sw });
}
function formulasResetSwitch() { var sw = (readFormulas().switchTax) || {}; writeFormulas({ switchTax: { day: formulasTodayKey(), count: 0, total: sw.total || 0 } }); }

/* 3. Saved Life Bank + 20% shrink */
function formulasBankedMinutes() { return (readFormulas().savedLifeBank || {}).minutes || 0; }
function formulasShrink(originalMinutes, actualMinutes) {
  var orig = Number(originalMinutes) || 0;
  var act = Number(actualMinutes) || 0;
  var saved = Math.max(0, orig - act);
  var bank = (readFormulas().savedLifeBank || {});
  bank.minutes = (bank.minutes || 0) + saved;
  writeFormulas({ savedLifeBank: bank });
  return saved;
}

function renderFormulas() {
  var d = readFormulas();
  var cur = getCurrency();
  var hourly = formulasHourlyRate();
  /* Switch Tax */
  var sw = d.switchTax || {}; var swCount = sw.count || 0;
  var lostMin = swCount * SWITCH_RESIDUE_MIN;
  var lostMoney = (lostMin / 60) * hourly;
  /* Hemingway Bridge */
  var hb = d.hemingway || {};
  /* Parkinson */
  var banked = (d.savedLifeBank || {}).minutes || 0;
  /* Buffett */
  var buff = d.buffett || { top5: [], avoid: [] };
  /* Ultradian */
  var ultra = d.ultradian || {};
  var remain = ultra.endsAt ? Math.max(0, Math.round((ultra.endsAt - Date.now()) / 1000)) : 0;
  function fmtU(s) { var m = Math.floor(s / 60), sec = s % 60; return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec; }
  /* 10-10-10 */
  var filter = d.filter || {};

  var html =
    '<div class="lt-tool-shell">' +
      toolHeader('Focus Formulas', 'Six psychology-based productivity tools.') +

      /* ── 1. Switch Tax ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">Switch Tax</p>' +
        '<p class="lt-card-subtitle">Each task switch loses ~23m 15s of deep focus. Converted to value.</p>' +
        '<p style="font-size:22px;font-weight:900;margin:8px 0 2px;">' + swCount + ' switches today</p>' +
        '<p style="font-size:13px;color:#6B7280;margin:0 0 10px;">' + Math.round(lostMin) + ' min lost · ' + formulasMoney(lostMoney) + ' wasted</p>' +
        '<div class="lt-form-actions" style="gap:8px;">' +
          '<button class="lt-tool-primary" data-f-switch type="button">+ Log a switch</button>' +
          '<button class="lt-tool-secondary" data-f-switch-reset type="button">Reset today</button>' +
        '</div>' +
        (hourly <= 0 ? '<p style="font-size:11px;color:#9CA3AF;margin:8px 0 0;">Set salary in Time Value Calculator to see value lost.</p>' : '') +
      '</div>' +

      /* ── 2. Hemingway Bridge ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">Hemingway Bridge</p>' +
        '<p class="lt-card-subtitle">Stop mid-thought. Note the exact 2-minute step to restart tomorrow.</p>' +
        (hb.trigger ? '<div style="background:#F0F7F2;border-radius:12px;padding:10px 12px;margin:8px 0;font-size:13px;">' +
            '<b>Restart tomorrow with this 2-minute step:</b><br>' + escapeHtml(hb.trigger) + '</div>' : '') +
        '<textarea class="lt-input" data-f-hemingway placeholder="e.g. Open the doc and type the next sentence." style="width:100%;min-height:64px;border:1px solid #E5E7EB;border-radius:10px;padding:10px;font-family:inherit;">' + escapeHtml(hb.trigger || '') + '</textarea>' +
        '<button class="lt-tool-primary" data-f-hemingway-save type="button" style="margin-top:8px;">Save restart step</button>' +
      '</div>' +

      /* ── 3. Parkinson 20% + Saved Life Bank ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">Parkinson 20% Challenge</p>' +
        '<p class="lt-card-subtitle">Work expands to fill time. Shrink a task by 20% and bank the saved minutes.</p>' +
        '<div class="lt-form-grid" style="margin-top:8px;">' +
          '<div class="lt-field"><label>Planned minutes</label><input class="lt-input" type="number" data-f-orig value="60" min="1"></div>' +
          '<div class="lt-field"><label>Actual minutes</label><input class="lt-input" type="number" data-f-actual value="48" min="0"></div>' +
        '</div>' +
        '<button class="lt-tool-primary" data-f-shrink type="button" style="margin-top:8px;">Apply 20% shrink &amp; bank saved time</button>' +
        '<p style="font-size:13px;color:#059669;font-weight:800;margin:10px 0 0;">Saved Life Bank: ' + banked + ' min (' + Math.round(banked / 60 * 100) / 100 + ' hrs)</p>' +
      '</div>' +

      /* ── 4. Buffett 5/25 Avoid-at-all-Costs Lock ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">Buffett 5/25 Lock</p>' +
        '<p class="lt-card-subtitle">Pick 5 top priorities. The rest are treated as dangerous distractions, locked until your top 5 clear.</p>' +
        '<textarea class="lt-input" data-f-top5 placeholder="One priority per line (5 max)" style="width:100%;min-height:80px;border:1px solid #E5E7EB;border-radius:10px;padding:10px;font-family:inherit;">' + escapeHtml((buff.top5 || []).join('\n')) + '</textarea>' +
        '<textarea class="lt-input" data-f-avoid placeholder="Avoid-at-all-costs list (one per line)" style="width:100%;min-height:60px;border:1px solid #E5E7EB;border-radius:10px;padding:10px;margin-top:8px;font-family:inherit;">' + escapeHtml((buff.avoid || []).join('\n')) + '</textarea>' +
        '<button class="lt-tool-primary" data-f-buffett-save type="button" style="margin-top:8px;">Save</button>' +
      '</div>' +

      /* ── 5. Ultradian 90/20 Bio-Flow ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">Ultradian 90/20 Bio-Flow</p>' +
        '<p class="lt-card-subtitle">90 min deep work + 20 min recovery, matching natural rhythm (not arbitrary 25-min).</p>' +
        '<p data-f-ultra-clock style="font-size:34px;font-weight:900;font-variant-numeric:tabular-nums;margin:8px 0;">' + (ultra.endsAt ? fmtU(remain) : '90:00') + '</p>' +
        '<p data-f-ultra-phase style="font-size:12px;color:#6B7280;margin:0 0 10px;">' + (ultra.endsAt ? (ultra.phase === 'recovery' ? 'Recovery - rest your eyes' : 'Deep work') : 'Ready') + '</p>' +
        '<div class="lt-form-actions" style="gap:8px;">' +
          '<button class="lt-tool-primary" data-f-ultra-start type="button">Start 90/20</button>' +
          '<button class="lt-tool-secondary" data-f-ultra-stop type="button">Stop</button>' +
        '</div>' +
      '</div>' +

      /* ── 6. 10-10-10 Impulse Pause ── */
      '<div class="lt-tool-card" style="margin-bottom:14px;">' +
        '<p class="lt-card-title">10-10-10 Impulse Pause</p>' +
        '<p class="lt-card-subtitle">Before spending, ask: how will I feel in 10 minutes, 10 months, 10 years?</p>' +
        '<div class="lt-field"><label>What is the spend?</label><input class="lt-input" type="text" data-f-spend placeholder="e.g. ₹2,000 gadget"></div>' +
        '<div class="lt-form-actions" style="gap:8px;margin-top:8px;">' +
          '<button class="lt-tool-primary" data-f-filter type="button">Run 10-10-10 check</button>' +
        '</div>' +
        (filter.result ? '<div style="background:#FFF7ED;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:13px;">' + escapeHtml(filter.result) + '</div>' : '') +
      '</div>' +

    '</div>';

  activeOverlay.innerHTML = html;
  try { activeOverlay.scrollTop = 0; } catch (e) {}

  /* wire */
  var q = function (sel) { return activeOverlay.querySelector(sel); };
  if (q('[data-f-switch]')) q('[data-f-switch]').addEventListener('click', function () { formulasLogSwitch(); renderFormulas(); });
  if (q('[data-f-switch-reset]')) q('[data-f-switch-reset]').addEventListener('click', function () { formulasResetSwitch(); renderFormulas(); });
  if (q('[data-f-hemingway-save]')) q('[data-f-hemingway-save]').addEventListener('click', function () {
    var v = (q('[data-f-hemingway]') || {}).value || '';
    writeFormulas({ hemingway: { trigger: v, date: formulasTodayKey() } });
    renderFormulas();
  });
  if (q('[data-f-shrink]')) q('[data-f-shrink]').addEventListener('click', function () {
    var orig = Number((q('[data-f-orig]') || {}).value) || 0;
    var act = Number((q('[data-f-actual]') || {}).value) || 0;
    formulasShrink(orig, act);
    renderFormulas();
  });
  if (q('[data-f-buffett-save]')) q('[data-f-buffett-save]').addEventListener('click', function () {
    function lines(sel) { return ((q(sel) || {}).value || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean); }
    var top5 = lines('[data-f-top5]').slice(0, 5);
    var avoid = lines('[data-f-avoid]');
    writeFormulas({ buffett: { top5: top5, avoid: avoid } });
    renderFormulas();
  });
  /* ultradian */
  var _ultraInterval = null;
  if (q('[data-f-ultra-start]')) q('[data-f-ultra-start]').addEventListener('click', function () { startUltra('work'); });
  if (q('[data-f-ultra-stop]')) q('[data-f-ultra-stop]').addEventListener('click', function () { stopUltra(); });
  function startUltra(phase) {
    var dur = phase === 'recovery' ? 20 * 60 * 1000 : 90 * 60 * 1000;
    writeFormulas({ ultradian: { endsAt: Date.now() + dur, phase: phase } });
    if (_ultraInterval) clearInterval(_ultraInterval);
    _ultraInterval = setInterval(function () {
      var st = (readFormulas().ultradian) || {};
      var clk = activeOverlay.querySelector('[data-f-ultra-clock]');
      var ph = activeOverlay.querySelector('[data-f-ultra-phase]');
      if (!st.endsAt) { if (_ultraInterval) clearInterval(_ultraInterval); return; }
      var r = Math.max(0, Math.round((st.endsAt - Date.now()) / 1000));
      if (clk) clk.textContent = fmtU(r);
      if (ph) ph.textContent = st.phase === 'recovery' ? 'Recovery - rest your eyes' : 'Deep work';
      if (r <= 0) {
        if (_ultraInterval) clearInterval(_ultraInterval);
        if (st.phase !== 'recovery') { startUltra('recovery'); ltAlert('Deep work done! Start your 20-minute recovery.'); }
        else { writeFormulas({ ultradian: {} }); renderFormulas(); ltAlert('Cycle complete!'); }
      }
    }, 1000);
  }
  function stopUltra() { if (_ultraInterval) clearInterval(_ultraInterval); writeFormulas({ ultradian: {} }); renderFormulas(); }
  /* 10-10-10 */
  if (q('[data-f-filter]')) q('[data-f-filter]').addEventListener('click', function () {
    var spend = ((q('[data-f-spend]') || {}).value || '').trim() || 'this purchase';
    var result = 'In 10 minutes: will I regret ' + spend + '?\nIn 10 months: will it still be useful?\nIn 10 years: will it matter?';
    writeFormulas({ filter: { result: result, spend: spend } });
    renderFormulas();
  });
}

})();
