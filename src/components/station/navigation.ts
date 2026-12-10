import { ClipboardList, Droplets, Flame, Fuel, LayoutDashboard, MapPin, Package, Receipt, Users, Wrench } from "lucide-react";

export const overview = { section: "", label: "Overview", icon: LayoutDashboard };
export const stationsPage = { section: "locations", label: "Stations", icon: MapPin };
export const navigation = [
  { section: "staff", label: "Staff", icon: Users, description: "Manage staff by module and record clock-in and clock-out." },
  { section: "fuel", label: "Fuel", icon: Fuel, description: "Add pumps, open shifts, and reconcile fuel sales." },
  { section: "lpg", label: "LPG", icon: Flame, description: "Record cylinder sales and stock movements." },
  { section: "automotive", label: "Auto Services", icon: Wrench, description: "Manage garage services, car wash and lubricants." },
  { section: "water", label: "Water", icon: Droplets, description: "Record water stock and sales." },
  { section: "inventory", label: "Inventory", icon: Package, description: "Track general station stock and sales." },
  { section: "finance", label: "Finance", icon: Receipt, description: "Review station sales and record operating expenses." },
  { section: "reports", label: "Reports", icon: ClipboardList, description: "Generate daily, shift, staff, monthly and custom reports." },
];


export const autoServices = [
  { id: "Garage", label: "Garage", module: "Auto Services" },
  { id: "Car Wash", label: "Car Wash", module: "Car Wash" },
  { id: "Lubricants", label: "Lubricants", module: "Lubricants" },
] as const;
