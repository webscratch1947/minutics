/* Referral helpers: all state lives server-side (api/referral.js).
   No localStorage source of truth here. */

export function apiOrigin() {
  if (typeof window !== "undefined" && /(android|iphone|ipad)/i.test(navigator.userAgent)) {
    return "https://app.minutics.com";
  }
  return typeof location !== "undefined" ? location.origin : "https://app.minutics.com";
}

async function call(mode, extra, getToken) {
  const tok = typeof getToken === "function" ? await getToken() : null;
  if (!tok) throw new Error("Not signed in");
  const r = await fetch(apiOrigin() + "/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify(Object.assign({ mode: "referral-" + mode }, extra || {})),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Request failed");
  return data;
}

export function getReferral(getToken) { return call("me", null, getToken); }
export function claimReferral(code, getToken) { return call("claim", { code }, getToken); }
export function qualifyReferral(getToken) { return call("qualify", null, getToken); }

/** Read a referral code from ?ref=... or minutics://referral/... and remember it for signup. */
export function captureReferralFromLocation() {
  try {
    const q = new URLSearchParams(location.search || "");
    let code = q.get("ref");
    if (!code && /^minutics:\/\/referral\//i.test(location.href)) {
      code = decodeURIComponent(location.href.replace(/^minutics:\/\/referral\//i, "").split("?")[0]);
    }
    if (code && /^\d+$/.test(code)) {
      sessionStorage.setItem("lt_pending_referral", code.trim());
      return code.trim();
    }
  } catch (e) {}
  return null;
}

export function takePendingReferral() {
  try { return sessionStorage.getItem("lt_pending_referral") || ""; } catch (e) { return ""; }
}
export function clearPendingReferral() {
  try { sessionStorage.removeItem("lt_pending_referral"); } catch (e) {}
}

export function referralLink(code) {
  return "minutics://referral/" + code;
}
export function referralWebLink(code) {
  return "https://minutics.com/download?ref=" + code;
}

export async function shareReferral(code) {
  const text = "Track your time with Minutics. Use my referral code " + code + ": " + referralWebLink(code);
  if (navigator.share) {
    try { await navigator.share({ title: "Minutics", text, url: referralWebLink(code) }); return true; } catch (e) { return false; }
  }
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
}
