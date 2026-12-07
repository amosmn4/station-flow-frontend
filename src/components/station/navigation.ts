import { Car, ClipboardList, Droplets, Flame, Fuel, LayoutDashboard, MapPin, Package, Receipt, Users, Wrench } from "lucide-react";

export const overview = { section: "", label: "Overview", icon: LayoutDashboard };
export const stationsPage = { section: "locations", label: "Stations", icon: MapPin };
export const navigation = [
  { section: "fuel", label: "Fuel", icon: Fuel, description: "Add pumps, open shifts, and reconcile fuel sales." },
  { section: "staff", label: "Staff", icon: Users, description: "Add staff and record clock-in and clock-out." },
  { section: "lpg", label: "LPG", icon: Flame, description: "Record cylinder sales and stock movements." },
  { section: "carwash", label: "Car Wash", icon: Car, description: "Record payments for car washes." },
  { section: "automotive", label: "Auto Services", icon: Wrench, description: "Record payments for automotive services." },
  { section: "water", label: "Water", icon: Droplets, description: "Record water stock and sales." },
  { section: "inventory", label: "Inventory", icon: Package, description: "Track general station stock and sales." },
  { section: "finance", label: "Finance", icon: Receipt, description: "Review station sales and record operating expenses." },
  { section: "reports", label: "Reports", icon: ClipboardList, description: "Generate daily, shift, staff, monthly and custom reports." },
];
