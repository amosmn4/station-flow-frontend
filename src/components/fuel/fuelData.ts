import { useQuery } from "@tanstack/react-query";
import { read, write, type FuelPrice } from "@/components/station/operations";

export type FuelNozzle = { id: string; pumpId: string; name: string; fuelType: string; lastMeter: string | null; lastCash: string | null; lastManual: number | null };
export type FuelPump = { id: string; name: string; fuelType: string; nozzles: FuelNozzle[] };
export type Tank = { id: string; name: string; fuelType: string; capacity: string; stock: string };
export type StaffMember = { id: string; name: string; module: string; phone: string | null; staffNo: string | null; nationalId: string | null; pumpIds: string[] };
export type Supplier = {
  id: string; name: string; kraPin: string; regNo: string | null; epraLicence: string | null; contactName: string | null; phone: string | null;
  email: string | null; address: string | null; fuels: string; transportMode: "supplier" | "transporter"; transporterName: string | null;
  transporterPhone: string | null; transporterPin: string | null; transportRate: number; owed: number; transportOwed: number;
};
export type Client = {
  id: string; code: string; name: string; vehicles: string | null; discount: number; contactName: string | null; phone: string | null;
  email: string | null; kraPin: string | null; creditLimit: number;
};
export type ShiftLine = {
  id: string; nozzleId: string; pumpId: string; pumpName: string; nozzleName: string; fuelType: string; employeeId: string; staffName: string;
  price: number; openElectronic: string; openCash: string; openManual: number;
};
export type CrewMember = { employeeId: string; name: string; pumpIds: string[]; pumpNames: string[] };
export type Reading = { e: string; c: string; m: string };
export type Sheet = {
  readings: Record<string, Reading>;
  dips: Record<string, { cm: string; stock: string }>;
  invoices: { employeeId: string; vehicle: string; fuelType: string; litres: string }[];
  adjustments: { employeeId: string; fuelType: string; kind: "return" | "internal" | "expense"; litres: string; note: string; category?: string; amount?: string }[];
  settlements: Record<string, { cash: string; mpesa: string; bank: string; discount: string; charged: string }>;
};
export type OpenShift = {
  id: string; number: number; day: string; label: string; startsAt: string; endsAt: string; openedAt: string;
  prices: Record<string, number>; crew: CrewMember[]; draft: Partial<Sheet> | null; nozzles: ShiftLine[]; received: Record<string, number>;
};
export type ShiftHours = { label: string; startsAt: string; endsAt: string };
export type Setup = {
  settings: { shifts: ShiftHours[]; fixedAssets: number };
  pumps: FuelPump[]; tanks: Tank[]; staff: StaffMember[]; suppliers: Supplier[]; clients: Client[]; prices: FuelPrice[];
  shift: OpenShift | null; legacyOpen: number;
  last: { id: string; number: number; day: string; label: string; closedAt: string; endsAt: string } | null;
};
export type FuelTotals = { litres: number; amount: number; returns: number; tankSold: number; hasTank: boolean; variance: number };
export type Settlement = {
  employeeId: string; staffName: string; pumps: string; expected: number; cash: number; mpesa: number; bank: number; discount: number;
  returns: number; internalUse: number; expenses?: number; invoices: number; charged: number;
};
export type ShiftSummary = {
  imported?: boolean; id: string; number: number; day: string; label: string; startsAt: string; endsAt: string; openedAt: string; closedAt: string | null;
  crew: CrewMember[]; litres: number; amount: number; variance: number; fuel: Record<string, FuelTotals>; staff: Settlement[];
  cash: number; mpesa: number; bank: number; discount: number; returns: number; internalUse: number; expenses: number; invoices: number; charged: number;
};
export const expenseCategories = ["Repairs", "Supplies", "Transport", "Airtime", "Meals", "Cleaning", "Security", "Other"];

export const fuelPath = (path: string, rest: string) => `${path}/fuel${rest}`;
export const fuelRead = <T,>(path: string, rest: string) => read<T>(fuelPath(path, rest));
export const fuelWrite = <T,>(path: string, rest: string, body: object) => write<T>(fuelPath(path, rest), body);

export function useSetup(path: string) {
  return useQuery({ queryKey: ["operations", path, "fuel", "setup"], queryFn: () => fuelRead<Setup>(path, "/setup") });
}

export function useFuel<T>(path: string, rest: string, from: string, to: string, enabled = true) {
  const query = new URLSearchParams({ from, to }).toString();
  return useQuery({ queryKey: ["operations", path, "fuel", rest, query], enabled, queryFn: () => fuelRead<T>(path, `${rest}?${query}`) });
}

const amountFormat = new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeFormat = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });
export const kes = (cents: number) => amountFormat.format(cents / 100);
export const kesLabel = (cents: number) => `KES ${kes(cents)}`;
export const litres = (hundredths: number) => amountFormat.format(hundredths / 100);
export const wholeNumber = (value: number) => wholeFormat.format(value);
export const decimalText = (value: string | number | null | undefined, digits = 2) => value == null || value === "" ? "" :
  Number(value).toLocaleString("en-KE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const toCents = (value: string | number | null | undefined) => value == null || value === "" ? 0 : Math.round(Number(value) * 100);
export const fuelShort: Record<string, string> = { Petrol: "Super", Diesel: "Diesel", Kerosene: "Kerosene" };
export const fuelOrder = ["Petrol", "Diesel", "Kerosene"];
const monthNames = new Intl.DateTimeFormat("en-KE", { month: "long", year: "numeric", timeZone: "UTC" });
const dayNames = new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeNames = new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Nairobi" });
export const monthLabel = (month: string) => monthNames.format(new Date(`${month}-01T00:00:00Z`));
export const dayLabel = (day: string | null | undefined) => day ? dayNames.format(new Date(`${day}T00:00:00Z`)) : "";
export const timeLabel = (value: string) => timeNames.format(new Date(value));
export const plate = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const plates = (value: string | null) => (value ?? "").split(",").map(item => item.trim()).filter(Boolean);
export const vehicleOwner = (clients: Client[], vehicle: string) => plate(vehicle) ? clients.find(client => plates(client.vehicles).some(reg => plate(reg) === plate(vehicle))) : undefined;

export const emptySheet = (): Sheet => ({ readings: {}, dips: {}, invoices: [], adjustments: [], settlements: {} });
export const sheetFrom = (draft: Partial<Sheet> | null): Sheet => ({ ...emptySheet(), ...(draft ?? {}) });

const hundredthsOf = (value: string | undefined) => {
  const text = (value ?? "").trim();
  return /^\d+(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
};
const wholeOf = (value: string | undefined) => /^\d+$/.test((value ?? "").trim()) ? Number(value) : NaN;
const moneyOf = (value: string | undefined) => (value ?? "").trim() === "" ? 0 : hundredthsOf(value);
const known = Number.isFinite;

export function evaluateSheet(shift: OpenShift, tanks: Tank[], clients: Client[], sheet: Sheet) {
  const issues: string[] = [];
  const fuel: Record<string, { litres: number; amount: number; returns: number; internal: number; tankSold: number; hasTank: boolean; done: boolean; tankDone: boolean }> = {};
  const fuelRow = (type: string) => fuel[type] ??= { litres: 0, amount: 0, returns: 0, internal: 0, tankSold: 0, hasTank: false, done: true, tankDone: true };
  const people = new Map(shift.crew.map(member => [member.employeeId, { ...member, expected: 0, done: true, returns: 0, internalUse: 0, expenses: 0, invoices: 0 }]));
  let missing = 0, wrong = 0;

  const rows = shift.nozzles.map(line => {
    const entry = sheet.readings[line.nozzleId] ?? { e: "", c: "", m: "" };
    const openE = toCents(line.openElectronic), openC = toCents(line.openCash);
    const e = hundredthsOf(entry.e), c = hundredthsOf(entry.c), m = wholeOf(entry.m);
    const blank = (value: string) => value.trim() === "";
    const error = {
      e: !blank(entry.e) && (!known(e) || e < openE),
      c: !blank(entry.c) && (!known(c) || c < openC),
      m: !blank(entry.m) && (!known(m) || m < line.openManual),
    };
    const ready = known(e) && known(c) && known(m) && !error.e && !error.c && !error.m;
    const sold = known(e) && !error.e ? e - openE : NaN;
    const takings = known(c) && !error.c ? c - openC : NaN;
    const manualSold = known(m) && !error.m ? (m - line.openManual) * 100 : NaN;
    if (blank(entry.e) || blank(entry.c) || blank(entry.m)) missing++;
    if (error.e || error.c || error.m) wrong++;
    const row = fuelRow(line.fuelType);
    const person = people.get(line.employeeId);
    if (ready) { row.litres += sold; row.amount += takings; if (person) person.expected += takings; }
    else { row.done = false; if (person) person.done = false; }
    return { line, sold, takings, manualSold, error, ready, check: "" as "" | "ok" | "manual" | "cash" };
  });
  const rate = (type: string) => { const row = fuel[type]; return row && row.done && row.litres > 0 ? row.amount / row.litres : NaN; };
  const worth = (hundredths: number, type: string) => known(rate(type)) ? Math.round(hundredths * rate(type)) : NaN;
  for (const row of rows) {
    if (!row.ready) continue;
    const expected = worth(row.sold, row.line.fuelType);
    row.check = Math.abs(row.manualSold - row.sold) > 100 ? "manual" : known(expected) && Math.abs(row.takings - expected) > Math.max(100, row.takings * 0.002) ? "cash" : "ok";
  }

  const tankRows = tanks.map(tank => {
    const entry = sheet.dips[tank.id] ?? { cm: "", stock: "" };
    const closing = hundredthsOf(entry.stock);
    const opening = toCents(tank.stock), received = shift.received[tank.id] ?? 0;
    const over = known(closing) && closing > toCents(tank.capacity);
    const ok = known(closing) && !over;
    const sold = ok ? opening + received - closing : NaN;
    const row = fuelRow(tank.fuelType);
    row.hasTank = true;
    if (ok) row.tankSold += sold; else row.tankDone = false;
    return { tank, opening, received, closing, sold, ok, over };
  });

  const adjustmentRows = sheet.adjustments.map((entry, index) => {
    if (entry.kind === "expense") {
      const spent = hundredthsOf(entry.amount);
      const ok = known(spent) && spent > 0 && people.has(entry.employeeId) && expenseCategories.includes(entry.category ?? "") && !!entry.note.trim();
      if (ok) people.get(entry.employeeId)!.expenses += spent;
      else issues.push(`Line ${index + 1} under unsold fuel and expenses: enter what it was for, details and the amount.`);
      return { value: ok ? spent : 0, ok };
    }
    const amountL = hundredthsOf(entry.litres);
    const priced = known(rate(entry.fuelType));
    const ok = known(amountL) && amountL > 0 && people.has(entry.employeeId) && priced;
    const value = ok ? worth(amountL, entry.fuelType) : 0;
    if (!priced && known(amountL) && amountL > 0) issues.push(`Line ${index + 1} under unsold fuel and expenses: fill in every ${entry.fuelType} pump reading first. Its value comes from them.`);
    else if (ok) {
      const person = people.get(entry.employeeId)!;
      if (entry.kind === "return") { person.returns += value; fuelRow(entry.fuelType).returns += amountL; }
      else { person.internalUse += value; fuelRow(entry.fuelType).internal += amountL; }
    } else if (priced) issues.push(`Line ${index + 1} under unsold fuel and expenses: enter the litres.`);
    return { value, ok };
  });

  const invoiceRows = sheet.invoices.map((entry, index) => {
    const client = vehicleOwner(clients, entry.vehicle);
    const amountL = hundredthsOf(entry.litres);
    const priced = known(rate(entry.fuelType));
    const ok = !!client && known(amountL) && amountL > 0 && people.has(entry.employeeId) && priced;
    const value = known(amountL) && priced ? worth(amountL, entry.fuelType) : 0;
    if (ok) people.get(entry.employeeId)!.invoices += value;
    else issues.push(!client ? `Fleet invoice ${index + 1}: ${entry.vehicle || "the vehicle"} is not a registered fleet vehicle.`
      : !priced ? `Fleet invoice ${index + 1}: fill in every ${entry.fuelType} pump reading first. Its value comes from them.` : `Fleet invoice ${index + 1}: enter the litres.`);
    return { client, value, ok };
  });

  const settlements = [...people.values()].map(person => {
    const entry = sheet.settlements[person.employeeId] ?? { cash: "", mpesa: "", bank: "", discount: "", charged: "" };
    const parts = { cash: moneyOf(entry.cash), mpesa: moneyOf(entry.mpesa), bank: moneyOf(entry.bank), discount: moneyOf(entry.discount), charged: moneyOf(entry.charged) };
    const valid = Object.values(parts).every(known);
    const safe = (value: number) => known(value) ? value : 0;
    const accounted = safe(parts.cash) + safe(parts.mpesa) + safe(parts.bank) + safe(parts.discount) + safe(parts.charged) + person.returns + person.internalUse + person.expenses + person.invoices;
    const variance = person.done ? accounted - person.expected : NaN;
    return { ...person, ...parts, valid, accounted, variance };
  });

  if (missing) issues.unshift(`${missing} nozzle reading${missing > 1 ? "s are" : " is"} not filled in`);
  if (wrong) issues.unshift(`${wrong} nozzle reading${wrong > 1 ? "s are" : " is"} lower than opening or not in the right format`);
  const noDip = tankRows.filter(row => !row.ok).length;
  if (noDip) issues.push(`${noDip} tank${noDip > 1 ? "s have" : " has"} no actual stock, or more than the tank holds`);
  for (const row of settlements) {
    if (!row.valid) issues.push(`${row.name}: one of the money boxes is not a valid amount`);
    else if (known(row.variance) && row.variance !== 0) issues.push(`${row.name} is ${row.variance < 0 ? "short" : "over"} by KES ${kes(Math.abs(row.variance))}`);
  }
  const fuelTotals = Object.fromEntries(Object.entries(fuel).map(([type, row]) => {
    const net = row.litres - row.returns;
    return [type, { ...row, net, ready: row.done && row.tankDone, variance: row.done && row.tankDone && row.hasTank ? row.tankSold - net : NaN }];
  }));
  return {
    rows, tankRows, adjustmentRows, invoiceRows, settlements, fuel: fuelTotals, issues, missing, rate,
    totals: { litres: rows.reduce((total, row) => total + (row.ready ? row.sold : 0), 0), amount: rows.reduce((total, row) => total + (row.ready ? row.takings : 0), 0) },
  };
}

export type Evaluation = ReturnType<typeof evaluateSheet>;
export const units = (cents: number) => Math.round(cents) / 100;
export const figure = (value: number) => amountFormat.format(value);
