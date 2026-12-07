import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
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
const SESSION_CHECK_MS = 60 * 1000;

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

  const handleLogout = useCallback(async (silent = false) => {
    if (!silent) {
      try { await authService.logout(); } catch { /* best-effort */ }
    }
    setAccessToken(null);
    sessionStore.reset();
    setIsAuthenticated(false);
    setIsLocked(false);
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
    const id = setInterval(() => { refreshAccessToken(); }, PROACTIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [isAuthenticated]);

  // Revoked-session detection — a session revoked from another device/by an
  // admin (SecuritySettingsModal "Revoke"/"Force Logout") only marks the DB
  // row; the still-open tab's access token remains valid until it naturally
  // expires. Polling this cheap read-only endpoint closes that gap so the
  // revoked device is logged out within seconds instead of up to 15 minutes,
  // without the user needing to refresh the page. checkSession()'s own logout
  // side-effect (via the shared "auth:logout" event in api.ts) does the actual
  // work — this just surfaces a clearer, reason-specific toast.
  useEffect(() => {
    if (!isAuthenticated) return;
    const id = setInterval(() => {
      authService.checkSession().catch(error => {
        if (error instanceof ApiError && error.status === 401) toast.error("Your session has ended.");
      });
    }, SESSION_CHECK_MS);
    return () => clearInterval(id);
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
        const refreshed = await refreshAccessToken();
        if (refreshed) {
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
    const handler = () => handleLogout(true);
    window.addEventListener("auth:logout", handler);
    return () => window.removeEventListener("auth:logout", handler);
  }, [handleLogout]);

  const finishSession = useCallback(async (user: SessionUser) => {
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
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
