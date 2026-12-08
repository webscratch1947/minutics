export function isOffline() {
  if (navigator.onLine === false) return true;
  try {
    return window.AndroidBridge?.hasInternetConnection?.() === false;
  } catch {
    return false;
  }
}
