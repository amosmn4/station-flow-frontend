import { useSyncExternalStore } from "react";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  activeRole: "Admin" | "Manager" | "SystemAdmin";
  hasPin: boolean;
}

const emptyUser: SessionUser = { id: "", name: "", email: "", activeRole: "Manager", hasPin: false };
let user = emptyUser;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function setUser(next: SessionUser) {
  user = next;
  listeners.forEach(listener => listener());
}

export const sessionStore = { user: () => user, setUser, reset: () => setUser(emptyUser) };

export function useSession() {
  return { user: useSyncExternalStore(subscribe, sessionStore.user) };
}
