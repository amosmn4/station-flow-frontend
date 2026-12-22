import { Building2, ChartColumn, CirclePlay, ClipboardList, Droplets, Factory, Flame, Fuel, History, LayoutDashboard, MapPin, Package, PackagePlus, Scale, Settings2, ShieldCheck, Table2, Truck, Users, Wallet, Wrench } from "lucide-react";

export const overview = { section: "", label: "Overview", icon: LayoutDashboard };
export const stationsPage = { section: "locations", label: "Stations", icon: MapPin };
export const fuelPages = [
  { section: "fuel", label: "Overview", icon: Fuel, period: true, area: "shifts", level: "view", description: "Where the station stands this month." },
  { section: "shift", label: "Shift", icon: Table2, period: false, area: "shifts", level: "edit", description: "Open the shift, then close it on one sheet." },
  { section: "shifts", label: "History", icon: History, period: true, area: "shifts", level: "view", description: "Every closed shift and its sheet." },
  { section: "fuel-reports", label: "Reports", icon: ChartColumn, period: true, area: "reports", level: "view", description: "Sales, attendants, deficits, stock and monthly totals." },
  { section: "fuel-setup", label: "Setup", icon: Settings2, period: false, area: "setup", level: "view", description: "Shift hours, pumps, nozzles, starting readings, tanks and prices." },
  { section: "open-shift", label: "Open shift", icon: CirclePlay, period: false, area: "shifts", level: "edit", hidden: true, description: "Set the time, pick attendants and their pumps." },
  { section: "close-shift", label: "Close shift", icon: Table2, period: false, area: "shifts", level: "edit", hidden: true, description: "Readings, dips, stock check and money on one sheet." },
] as const;
export const financePages = [
  { section: "fleet", label: "Clients", icon: Truck, period: true, area: "finance", level: "view", description: "Fleet clients, statements, balances and payments." },
  { section: "purchases", label: "Purchases", icon: PackagePlus, period: true, area: "finance", level: "view", description: "Fuel deliveries and suppliers." },
  { section: "balance", label: "Balance sheet", icon: Scale, period: true, area: "finance", level: "view", description: "What the station has and owes at the end of the period." },
  { section: "accounts", label: "Client accounts", icon: Wallet, period: true, area: "finance", level: "view", hidden: true, description: "What clients owe and the payments received." },
  { section: "suppliers", label: "Suppliers", icon: Factory, period: false, area: "finance", level: "view", hidden: true, description: "Statutory details, contacts and transport." },
] as const;
export const peoplePages = [
  { section: "staff", label: "Staff", icon: Users, period: true, area: "staff", level: "view", description: "Staff details, usual pumps and shortages." },
  { section: "users", label: "Users", icon: ShieldCheck, period: false, area: "users", level: "manage", description: "Who signs in, their roles and rights, and the business profile." },
] as const;
export const systemPage = { section: "system", label: "Businesses", icon: Building2, description: "Businesses on Station Flow and their owners." };
export const soonPages = [
  { section: "lpg", label: "LPG", icon: Flame, description: "Record cylinder sales and stock movements." },
  { section: "automotive", label: "Auto Services", icon: Wrench, description: "Manage garage services, car wash and lubricants." },
  { section: "water", label: "Water", icon: Droplets, description: "Record water stock and sales." },
  { section: "inventory", label: "Inventory", icon: Package, description: "Track general station stock and sales." },
  { section: "reports", label: "Station reports", icon: ClipboardList, description: "Generate daily, shift, staff, monthly and custom reports." },
] as const;
export const navigation = [...fuelPages, ...financePages, ...peoplePages, ...soonPages];
export const soonSections = new Set<string>(soonPages.map(page => page.section));
export const pageArea = (section: string) => [...fuelPages, ...financePages, ...peoplePages].find(page => page.section === section);

export const autoServices = [
  { id: "Garage", label: "Garage", module: "Auto Services" },
  { id: "Car Wash", label: "Car Wash", module: "Car Wash" },
  { id: "Lubricants", label: "Lubricants", module: "Lubricants" },
] as const;
