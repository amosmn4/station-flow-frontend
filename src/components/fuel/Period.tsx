import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { today } from "@/components/station/operations";
import { dayLabel, monthLabel } from "./fuelData";
import { Icon } from "./FuelUi";

type PeriodState = { mode: "month"; month: string } | { mode: "custom"; from: string; to: string };
const key = "fuel.period";
const listeners = new Set<() => void>();
let cached: PeriodState | null = null;

function load(): PeriodState {
  if (cached) return cached;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved?.mode === "month" && /^\d{4}-\d{2}$/.test(saved.month)) cached = saved;
    if (saved?.mode === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(saved.from) && /^\d{4}-\d{2}-\d{2}$/.test(saved.to)) cached = saved;
  } catch { cached = null; }
  return cached ??= { mode: "month", month: today().slice(0, 7) };
}

function save(next: PeriodState) {
  cached = next;
  try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { }
  listeners.forEach(listener => listener());
}

export function monthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export const shiftMonth = (month: string, step: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7);
};

export function usePeriod() {
  const state = useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, load, load);
  const range = state.mode === "month" ? monthRange(state.month) : { from: state.from, to: state.to };
  const label = state.mode === "month" ? monthLabel(state.month) : `${dayLabel(state.from)} to ${dayLabel(state.to)}`;
  const asAt = range.to < today() ? range.to : today();
  return { ...range, label, asAt, state, setPeriod: save };
}

export function PeriodPicker() {
  const { state, from, to, setPeriod } = usePeriod();
  const month = state.mode === "month" ? state.month : from.slice(0, 7);
  const current = today().slice(0, 7);
  return <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Period">
    <div className="inline-flex rounded-md border bg-background p-0.5">
      <button type="button" aria-pressed={state.mode === "month"} onClick={() => setPeriod({ mode: "month", month })}
        className={`rounded px-3 py-1.5 text-sm font-medium ${state.mode === "month" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>Month</button>
      <button type="button" aria-pressed={state.mode === "custom"} onClick={() => setPeriod({ mode: "custom", from, to })}
        className={`rounded px-3 py-1.5 text-sm font-medium ${state.mode === "custom" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>Custom</button>
    </div>
    {state.mode === "month" ? <div className="flex items-center gap-1">
      <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label="Previous month" onClick={() => setPeriod({ mode: "month", month: shiftMonth(month, -1) })}><Icon name="chevron_left" /></Button>
      <Input type="month" aria-label="Month" className="h-9 w-[10.5rem]" value={month} max={current}
        onChange={event => event.target.value && setPeriod({ mode: "month", month: event.target.value })} />
      <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label="Next month" disabled={month >= current}
        onClick={() => setPeriod({ mode: "month", month: shiftMonth(month, 1) })}><Icon name="chevron_right" /></Button>
    </div> : <div className="flex items-center gap-1">
      <Input type="date" aria-label="From" className="h-9 w-[9.5rem]" value={from} max={to}
        onChange={event => event.target.value && setPeriod({ mode: "custom", from: event.target.value, to })} />
      <span className="text-sm text-muted-foreground">to</span>
      <Input type="date" aria-label="To" className="h-9 w-[9.5rem]" value={to} min={from}
        onChange={event => event.target.value && setPeriod({ mode: "custom", from, to: event.target.value })} />
    </div>}
  </div>;
}
