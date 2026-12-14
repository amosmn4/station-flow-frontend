import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { IdleWarning } from "./IdleWarning";
import {
  WARNING_MS, announceSignOut, clearActivity, idleExpired, idleRemaining, lastActivity, markActivity,
  onSignOutElsewhere, rememberSignOutReason,
} from "@/lib/sessionActivity";
import { authService } from "@/lib/authService";
import { sessionStore } from "@/data/sessionStore";
import type { SessionUser } from "@/data/sessionStore";
import { ApiError, setAccessToken, refreshAccessToken } from "@/lib/api";

// Access tokens live 15 minutes — refresh proactively at roughly 2/3 of that so
// an in-flight POS action (e.g. the checkout submit itself) never races an
// expiry. This is in addition to, not instead of, the reactive 401-retry in api.ts.
const PROACTIVE_REFRESH_MS = 10 * 60 * 1000;

// Auto-lock the screen after this long with no mouse/keyboard/touch activity —
// only takes effect once the user has set a quick-unlock PIN (see LockScreen).
const IDLE_LOCK_MS = 10 * 60 * 1000;

// How often to poll for a revoked session. Access tokens stay cryptographically
// valid for their full 15-minute life regardless of what happens to the
// underlying refresh-token session, so without this an admin's "Revoke session"
// / "Force logout" action would silently do nothing until the token happened to
// expire. This is a deliberately cheap, read-only check (no token rotation).

interface AuthContextValue {
  isAuthenticated: boolean;
  isLoading: boolean;
  isLocked: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  lock: () => void;
  unlockWithPin: (pin: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState(false);
  const queryClient = useQueryClient();
  const warningRef = useRef(false);
  const lockedRef = useRef(false);
  const endingRef = useRef(false);
  useEffect(() => { warningRef.current = warning; }, [warning]);
  useEffect(() => { lockedRef.current = isLocked; }, [isLocked]);

  const handleLogout = useCallback(async (silent = false, reason: "idle" | "manual" = "manual", broadcast = true) => {
    if (endingRef.current) return;
    endingRef.current = true;
    if (!silent) {
      try { await authService.logout(reason); } catch { /* best-effort */ }
    }
    setAccessToken(null);
    sessionStore.reset();
    queryClient.clear();
    clearActivity();
    rememberSignOutReason(reason);
    if (broadcast) announceSignOut(reason);
    setWarning(false);
    setIsAuthenticated(false);
    setIsLocked(false);
    endingRef.current = false;
  }, [queryClient]);

  const signOutIdle = useCallback(() => { handleLogout(false, "idle"); }, [handleLogout]);

  const staySignedIn = useCallback(() => {
    markActivity(true);
    setWarning(false);
    refreshAccessToken();
  }, []);

  const lock = useCallback(() => {
    if (!sessionStore.user().hasPin) return; // nothing to unlock with — don't strand the user
    setIsLocked(true);
  }, []);

  const unlockWithPin = useCallback(async (pin: string) => {
    await authService.verifyPin(pin); // throws on wrong/missing PIN — caller shows the error
    setIsLocked(false);
  }, []);

  // Proactive access-token refresh — runs on a fixed timer the whole time the
  // user is authenticated, independent of the lock screen (the underlying
  // session must stay alive even while locked, or unlocking would fail).
  useEffect(() => {
    if (!isAuthenticated) return;
    const id = setInterval(() => { if (idleExpired()) signOutIdle(); else refreshAccessToken(); }, PROACTIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [isAuthenticated, signOutIdle]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const check = () => {
      const remaining = idleRemaining();
      if (remaining <= 0) signOutIdle();
      else setWarning(remaining <= WARNING_MS);
    };
    const active = () => {
      if (idleExpired()) signOutIdle();
      else if (!warningRef.current && !lockedRef.current) markActivity();
    };
    const visible = () => { if (document.visibilityState === "visible") check(); };
    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"];
    events.forEach(e => window.addEventListener(e, active, { passive: true }));
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", visible);
    const id = setInterval(check, 15000);
    check();
    return () => {
      clearInterval(id);
      events.forEach(e => window.removeEventListener(e, active));
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [isAuthenticated, signOutIdle]);

  useEffect(() => onSignOutElsewhere(reason => { handleLogout(true, reason, false); }), [handleLogout]);

  useEffect(() => {
    if (!isAuthenticated) return;
    function checkOnFocus() {
      authService.checkSession().catch(error => {
        if (error instanceof ApiError && error.status === 401) toast.error("Your session has ended.");
      });
    }
    window.addEventListener("focus", checkOnFocus);
    return () => window.removeEventListener("focus", checkOnFocus);
  }, [isAuthenticated]);

  // Idle auto-lock — only meaningful once a PIN exists to unlock with again.
  // hasPin is read fresh from the store on every fired timeout (not captured in
  // the effect closure) so setting a PIN mid-session takes effect immediately.
  useEffect(() => {
    if (!isAuthenticated || isLocked) return;
    let timer: ReturnType<typeof setTimeout>;
    const tryLock = () => { if (sessionStore.user().hasPin) lock(); };
    const reset = () => { clearTimeout(timer); timer = setTimeout(tryLock, IDLE_LOCK_MS); };
    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"];
    events.forEach(e => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach(e => window.removeEventListener(e, reset)); };
  }, [isAuthenticated, isLocked, lock]);

  // Attempt silent refresh on mount to restore session. Reuses the same
  // refreshAccessToken() as the proactive-refresh timer below (not a duplicate
  // fetch with its own hardcoded base URL) so a page reload always resolves the
  // same backend the rest of the app talks to.
  useEffect(() => {
    async function restoreSession() {
      try {
        if (lastActivity() && idleExpired()) {
          await authService.logout("idle").catch(() => undefined);
          clearActivity();
          rememberSignOutReason("idle");
          return;
        }
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          markActivity(true);
          const user = await authService.getMe();
          sessionStore.setUser(user);
          setIsAuthenticated(true);
        }
      } catch {
        // No valid session — will show login
      } finally {
        setIsLoading(false);
      }
    }
    restoreSession();
  }, []);

  // Listen for auth:logout events fired by the API client on unrecoverable 401
  useEffect(() => {
    const handler = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: "idle" | "manual" }>).detail?.reason ?? "manual";
      handleLogout(false, reason);
    };
    window.addEventListener("auth:logout", handler);
    return () => window.removeEventListener("auth:logout", handler);
  }, [handleLogout]);

  const finishSession = useCallback(async (user: SessionUser) => {
    markActivity(true);
    sessionStore.setUser(user);
    setIsAuthenticated(true);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<void> => {
    setError(null);
    try {
      const res = await authService.login(email, password);
      await finishSession(res.data.user);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Login failed. Please try again.";
      setError(msg);
      throw err;
    }
  }, [finishSession]);

  const logout = useCallback(() => handleLogout(false), [handleLogout]);

  return (
    <AuthContext.Provider value={{
      isAuthenticated,
      isLoading,
      isLocked,
      login,
      logout,
      lock,
      unlockWithPin,
      error,
      clearError: () => setError(null),
    }}>
      {children}
      {isAuthenticated && warning && <IdleWarning onStay={staySignedIn} onSignOut={() => handleLogout(false, "manual")} />}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
