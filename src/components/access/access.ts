import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { setExportBusiness } from "@/lib/exportCsv";
import { useSession } from "@/data/sessionStore";
import { api } from "@/lib/api";

export type Level = "none" | "view" | "edit" | "manage";
export type Area = "shifts" | "setup" | "finance" | "staff" | "reports" | "users";
export type Business = { name: string; kraPin: string | null; regNo: string | null; phone: string | null; email: string | null; address: string | null };
export type Access = {
  system: boolean; owner: boolean; role: { id: string; name: string }; permissions: Record<Area, Level>; allStations: boolean; homeLocation: string | null;
  areas: { key: Area; label: string; note: string }[]; levels: Level[]; business: Business | null;
};

const rank: Record<Level, number> = { none: 0, view: 1, edit: 2, manage: 3 };

export const accessRead = async <T,>(path: string) => (await api.get<{ data: T }>(`/operations${path}`)).data;
export const accessWrite = async <T,>(path: string, body: object) => (await api.post<{ data: T }>(`/operations${path}`, body)).data;
const load = () => accessRead<Access>("/access");

export function useAccess() {
  const { user } = useSession();
  const query = useQuery({ queryKey: ["operations", "access", user.id], queryFn: load, enabled: !!user.id, staleTime: 60_000 });
  const access = query.data;
  useEffect(() => { setExportBusiness(access?.business?.name); }, [access?.business?.name]);
  const can = (area: Area | undefined, level: Level = "view") => !area || !!access && (access.owner || rank[access.permissions[area] ?? "none"] >= rank[level]);
  return { access, loading: query.isLoading, owner: !!access?.owner, can };
}
