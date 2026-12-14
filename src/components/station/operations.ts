import { api } from "@/lib/api";

export const modules = ["Fuel", "LPG", "Car Wash", "Auto Services", "Water", "Inventory", "Lubricants"] as const;
export type Module = typeof modules[number];
export const sectionModules: Record<string, Module> = {
  lpg: "LPG", carwash: "Car Wash", lubricants: "Lubricants", automotive: "Auto Services", water: "Water", inventory: "Inventory",
};

export type Station = { id: string; name: string; city: string | null };
export type Staff = { id: string; name: string; module?: StaffModule; phone?: string | null };
export const staffModules = ["Fuel", "LPG", "Water", "Auto Services", "Inventory"] as const;
export type StaffModule = typeof staffModules[number];
export const staffModuleFor = (module: Module): StaffModule =>
  module === "Car Wash" || module === "Lubricants" ? "Auto Services" : module;
export const staffFor = (staff: Staff[], module: Module) => staff.filter(person => (person.module ?? "Fuel") === staffModuleFor(module));
export type Manager = Staff & { email: string; homeLocation: string; status: string };
export const fuelTypes = ["Diesel", "Petrol", "Kerosene"] as const;
export type Nozzle = { id: string; pumpId: string; name: string; fuelType: string; lastMeter: string | null };
export type Pump = { id: string; name: string; fuelType: string; nozzles?: Nozzle[] };
export type FuelPrice = { id: string; fuelType: string; price: number; discount: number; effectiveFrom: string; setByName: string; note: string | null };
export type ShiftNozzle = {
  id: string; pumpId: string; pumpName: string; nozzleId: string; nozzleName: string; fuelType: string; price: number; discount?: number; expectedOpening: string | null;
  meterOpening: string | null; meterClosing: string | null; millilitres: number | null; expected: number | null; gapNote: string | null;
};
export type Closeout = {
  id: string; recordedAt: string; discount?: number; card?: number; credit?: number; millilitres: number; expected: number; cash: number; mpesa: number; note: string | null;
};
export type Shift = {
  id: string; pumpId?: string; employeeId?: string; submittedAt?: string | null; saleDay?: string | null;
  discount?: number; card?: number; credit?: number; meterOpening?: string | null; meterClosing?: string | null;
  invoices?: { total: number; discount: number }[];
  pumpName: string; staffName: string; fuelType: string; price: number | null; nozzles?: ShiftNozzle[];
  openedAt: string; plannedEnd: string | null; endedAt: string | null; reconciledAt: string | null;
  millilitres: number | null; expected: number | null; cash: number | null; mpesa: number | null;
  closeouts?: Closeout[];
};
export type Clock = {
  id: string; employeeId: string; staffName: string; clockIn: string; clockOut: string | null; fuelShiftId: string | null;
  employee?: { module: StaffModule }; shift?: { pumpName: string; fuelType: string } | null;
};
export type Stock = { id: string; name: string; module: Module; unit: string; quantity: number;
  sku?: string | null; category?: string | null; supplierId?: string | null; costPrice?: number | null;
  sellingPrice?: number | null; reorderLevel?: number; grade?: string | null; packSize?: string | null;
};
export type Transaction = {
  id: string; module: Module; kind: "sale" | "expense" | "stock_in" | "stock_out" | "production"; description: string;
  employeeId?: string | null; staffName?: string | null; discount?: number; workRecordId?: string | null; card?: number; quantity: number | null; cash: number; mpesa: number; expense: number; recordedAt: string;
};
export type StationList = { stations: Station[]; stationManagers: Manager[]; admin: boolean };
export type Workspace = { pumps: Pump[]; staff: Staff[]; shifts: Shift[]; clocks: Clock[]; stock: Stock[]; prices: FuelPrice[] };
export type Report = { shifts: Shift[]; clocks: Clock[]; transactions: Transaction[]; collections?: { amount: number; method: string }[]; standaloneBilled?: number };

export async function read<T>(path: string) {
  return (await api.get<{ data: T }>(`/operations/stations${path}`)).data;
}

export async function write<T>(path: string, payload: object) {
  return (await api.post<{ data: T }>(`/operations/stations${path}`, payload)).data;
}

const dateFormatter = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi",
});
export const dateTime = (value?: string | null) => value ? dateFormatter.format(new Date(value)) : "—";
export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Nairobi" }).format(new Date());
const currency = new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (cents: number) => `KES ${currency.format(cents / 100)}`;
type Tender = { cash: number | null; mpesa: number | null; card?: number; credit?: number; discount?: number };
export const submitted = (shift: Tender) => (shift.cash ?? 0) + (shift.mpesa ?? 0) + (shift.card ?? 0) + (shift.credit ?? 0);
export const variance = (shift: Tender & { expected: number | null }) =>
  submitted(shift) - ((shift.expected ?? 0) - (shift.discount ?? 0));
export const shiftPrices = (shift: Shift) => shift.nozzles?.length
  ? [...new Map(shift.nozzles.map(line => [line.fuelType, line])).values()].map(line => `${line.fuelType} ${money(line.price)}${line.discount ? ` less ${money(line.discount)}` : ""}`).join(" · ")
  : money(shift.price ?? 0);
export const nozzleReadings = (shift: Shift) => (shift.nozzles ?? []).map(line => `${line.pumpName} ${line.nozzleName} ${line.fuelType}: ` +
  (line.millilitres == null ? `opened at ${line.meterOpening ?? "—"}` : `${line.meterOpening ?? "—"} to ${line.meterClosing ?? "—"} (${line.millilitres / 1000} L)`)).join("; ");
export const pendingShift = (shift: Shift) => !shift.reconciledAt && !!(shift.submittedAt || shift.endedAt);
export const shiftStatus = (shift: Shift) => shift.reconciledAt ? "Closed" : pendingShift(shift) ? "Variance pending" : "Open";
export const transactionLabel = { sale: "Sale", expense: "Expense", stock_in: "Stock received", stock_out: "Stock removed", production: "Water produced" };
export const shiftPumpIds = (shift: Shift) => shift.nozzles?.length ? [...new Set(shift.nozzles.map(line => line.pumpId))] : shift.pumpId ? [shift.pumpId] : [];
export const pumpShift = (shifts: Shift[], pumpId: string) => shifts.find(shift => !shift.endedAt && !shift.reconciledAt && shiftPumpIds(shift).includes(pumpId));
export const litresText = (millilitres: number) => (millilitres / 1000).toLocaleString("en-KE", { minimumFractionDigits: 1, maximumFractionDigits: 3 });
