import { api, setAccessToken } from "./api";
import type { SessionUser } from "@/data/sessionStore";

export interface SessionInfo {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export const authService = {
  async login(email: string, password: string) {
    const response = await api.post<{ data: { accessToken: string; user: SessionUser } }>(
      "/auth/login", { email, password }, { skipAuth: true },
    );
    setAccessToken(response.data.accessToken);
    return response;
  },
  async logout(reason: "idle" | "manual" = "manual") {
    try { await api.post("/auth/logout", { reason }, { skipAuth: true }); }
    finally { setAccessToken(null); }
  },
  async getMe() {
    const response = await api.get<{ data: { user: SessionUser } }>("/auth/me");
    return response.data.user;
  },
  async setPin(pin: string, currentPassword: string) {
    await api.put("/auth/pin", { pin, currentPassword });
  },
  async clearPin() {
    await api.delete("/auth/pin");
  },
  async verifyPin(pin: string) {
    await api.post("/auth/pin/verify", { pin });
  },
  async listSessions() {
    return (await api.get<{ data: SessionInfo[] }>("/auth/sessions")).data;
  },
  async revokeSession(id: string) {
    await api.delete(`/auth/sessions/${id}`);
  },
  async checkSession() {
    await api.get("/auth/session/check");
  },
};
