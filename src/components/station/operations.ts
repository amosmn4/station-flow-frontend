import { api } from "@/lib/api";

export const modules = ["Fuel", "LPG", "Car Wash", "Auto Services", "Water", "Inventory"] as const;
export type Module = typeof modules[number];
export const sectionModules: Record<string, Module> = {
  lpg: "LPG", carwash: "Car Wash", automotive: "Auto Services", water: "Water", inventory: "Inventory",
};
export const stockModules: Module[] = ["LPG", "Water", "Inventory"];

export type Station = { id: string; name: string; city: string | null };
export type Staff = { id: string; name: string; pumpIds?: string[] };
export type Manager = Staff & { email: string; homeLocation: string; status: string };
export type Pump = { id: string; name: string; fuelType: string };
export type Closeout = {
  id: string; recordedAt: string; millilitres: number; expected: number; cash: number; mpesa: number; note: string | null;
};
export type Shift = {
  id: string; pumpName: string; staffName: string; fuelType: string; price: number;
  openedAt: string; plannedEnd: string | null; endedAt: string | null; reconciledAt: string | null;
  millilitres: number | null; expected: number | null; cash: number | null; mpesa: number | null;
  closeouts?: Closeout[];
};
export type Clock = {
  id: string; employeeId: string; staffName: string; clockIn: string; clockOut: string | null; fuelShiftId: string | null;
};
export type Stock = { id: string; name: string; module: Module; unit: string; quantity: number };
export type Transaction = {
  id: string; module: Module; kind: "sale" | "expense" | "stock_in" | "stock_out"; description: string;
  quantity: number | null; cash: number; mpesa: number; expense: number; recordedAt: string;
};
export type StationList = { stations: Station[]; stationManagers: Manager[]; admin: boolean };
export type Workspace = { pumps: Pump[]; staff: Staff[]; shifts: Shift[]; clocks: Clock[]; stock: Stock[] };
export type Report = { shifts: Shift[]; clocks: Clock[]; transactions: Transaction[] };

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
export const submitted = (shift: { cash: number | null; mpesa: number | null }) => (shift.cash ?? 0) + (shift.mpesa ?? 0);
export const variance = (shift: { cash: number | null; mpesa: number | null; expected: number | null }) =>
  submitted(shift) - (shift.expected ?? 0);
export const shiftStatus = (shift: Shift) => shift.reconciledAt ? "Reconciled" : shift.endedAt ? "Variance pending" : "Open";
export const transactionLabel = { sale: "Sale", expense: "Expense", stock_in: "Stock received", stock_out: "Stock removed" };
