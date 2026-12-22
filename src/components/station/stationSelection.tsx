import { useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { PeriodPicker } from "@/components/fuel/Period";
import { financePages, fuelPages, peoplePages } from "./navigation";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/data/sessionStore";
import { Icon } from "@/components/fuel/FuelUi";
import { read, type StationList } from "./operations";

const listeners = new Set<() => void>();
const storeKey = (userId: string) => `operations.station.${userId}`;

function choose(userId: string, id: string) {
  try { sessionStorage.setItem(storeKey(userId), id); } catch { }
  listeners.forEach(listener => listener());
}

export function useStationSelection() {
  const { user } = useSession();
  const system = user.activeRole === "SystemAdmin";
  const selection = useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); },
    () => sessionStorage.getItem(storeKey(user.id)) ?? "");
  const list = useQuery({ queryKey: ["operations", "stations", user.id], enabled: !system, queryFn: () => read<StationList>("") });
  const stations = list.data?.stations ?? [];
  const station = stations.find(item => item.id === selection) ?? (stations.length === 1 ? stations[0] : undefined);
  return { list, station, select: (id: string) => choose(user.id, id), switchable: !system && (!!list.data?.admin || stations.length > 1) };
}

export function StationSwitcher() {
  const { list, station, select, switchable } = useStationSelection();
  if (!switchable || !list.data?.stations.length) return null;
  return <label className="flex min-w-0 items-center gap-2 rounded-md border bg-background px-2 py-1 text-sm">
    <Icon name="local_gas_station" size={18} className="shrink-0 text-muted-foreground" />
    <span className="hidden text-xs text-muted-foreground sm:inline">Station</span>
    <select aria-label="Viewing station" className="min-w-0 max-w-[14rem] truncate bg-transparent py-1 font-semibold focus:outline-none"
      value={station?.id ?? ""} onChange={event => select(event.target.value)}>
      {!station && <option value="">Select station</option>}
      {list.data.stations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label>;
}

export function TopPeriod() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const section = pathname.replace(/\/$/, "").split("/").pop() ?? "";
  const page = [...fuelPages, ...financePages, ...peoplePages].find(item => item.section === section);
  if (user.activeRole === "SystemAdmin" || !page?.period) return null;
  return <div className="hidden lg:block"><PeriodPicker /></div>;
}
