const minutes = Number(import.meta.env.VITE_SESSION_IDLE_MINUTES) || 180;
export const IDLE_MS = minutes * 60000;
export const WARNING_MS = 2 * 60000;

const ACTIVITY_KEY = "sf:last-activity";
const REASON_KEY = "sf:signout-reason";
const WRITE_EVERY_MS = 15000;
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("sf-auth");
let lastWrite = 0;

export function lastActivity() {
  return Number(localStorage.getItem(ACTIVITY_KEY)) || 0;
}

export function idleRemaining() {
  const last = lastActivity();
  return last ? IDLE_MS - (Date.now() - last) : IDLE_MS;
}

export const idleExpired = () => idleRemaining() <= 0;

export function markActivity(force = false) {
  const now = Date.now();
  if (!force && now - lastWrite < WRITE_EVERY_MS) return;
  lastWrite = now;
  localStorage.setItem(ACTIVITY_KEY, String(now));
}

export function clearActivity() {
  lastWrite = 0;
  localStorage.removeItem(ACTIVITY_KEY);
}

export function announceSignOut(reason: "idle" | "manual") {
  channel?.postMessage({ type: "signout", reason });
}

export function onSignOutElsewhere(handler: (reason: "idle" | "manual") => void) {
  const listener = (event: MessageEvent) => { if (event.data?.type === "signout") handler(event.data.reason); };
  channel?.addEventListener("message", listener);
  return () => channel?.removeEventListener("message", listener);
}

export function rememberSignOutReason(reason: "idle" | "manual") {
  if (reason === "idle") sessionStorage.setItem(REASON_KEY, reason);
}

export const signOutReason = () => sessionStorage.getItem(REASON_KEY);
export const clearSignOutReason = () => sessionStorage.removeItem(REASON_KEY);

export const idleLabel = minutes % 60 === 0 ? `${minutes / 60} hour${minutes === 60 ? "" : "s"}` : `${minutes} minutes`;
