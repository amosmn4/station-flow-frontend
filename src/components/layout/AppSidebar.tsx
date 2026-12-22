import { ChevronDown, Clock3, Fuel, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSession } from "@/data/sessionStore";
import { useAppPaths } from "@/hooks/useAppPaths";
import { financePages, fuelPages, peoplePages, soonPages, stationsPage, systemPage } from "@/components/station/navigation";
import { useAccess, type Area, type Level } from "@/components/access/access";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarHeader, SidebarFooter, SidebarGroupLabel, useSidebar,
} from "@/components/ui/sidebar";

type Entry = { section: string; label: string; icon: typeof stationsPage.icon; area?: Area; level?: Level; hidden?: boolean };
const alsoActive: Record<string, string[]> = { shift: ["open-shift", "close-shift"], fleet: ["accounts"], purchases: ["suppliers"] };

export function AppSidebar() {
  const { user } = useSession();
  const { base } = useAppPaths();
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const current = location.pathname.slice(base.length + 1).split("/")[0];
  const system = user.activeRole === "SystemAdmin";
  const admin = user.activeRole === "Admin";
  const { access, can } = useAccess();
  const [soonOpen, setSoonOpen] = useState(() => soonPages.some(page => page.section === current));
  const allowed = (links: readonly Entry[]) => links.filter(link => !link.hidden && (!link.area || (link.area === "users" ? admin : can(link.area, link.level))));
  const groups = system ? [{ title: "System", links: [systemPage] as Entry[] }] : [
    { title: "Fuel", links: allowed(fuelPages) },
    { title: "Finance", links: allowed(financePages) },
    { title: "People", links: allowed(peoplePages) },
    ...(admin ? [{ title: "Admin", links: [stationsPage] as Entry[] }] : []),
  ].filter(group => group.links.length);
  const close = () => { if (isMobile) setOpenMobile(false); };
  const item = ({ section, label, icon: Icon }: Entry, muted = false) => {
    const active = current === section || (alsoActive[section] ?? []).includes(current);
    return <SidebarMenuItem key={section}>
      <SidebarMenuButton asChild tooltip={label} isActive={active} className={`h-8 ${muted ? "text-sidebar-foreground/70" : ""}`}>
        <Link to={`${base}/${section}`} onClick={close} aria-current={active ? "page" : undefined}>
          <Icon className="h-4 w-4 shrink-0" /><span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>;
  };

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary">
              <Fuel className="h-4 w-4 text-primary-foreground" />
            </div>
            {!collapsed && <div className="flex min-w-0 flex-col leading-tight">
              <span className="text-sm font-bold tracking-tight text-sidebar-accent-foreground">Station Flow</span>
              <span className="truncate text-[11px] text-sidebar-foreground">{system ? "System admin" : access?.business?.name ?? ""}</span>
            </div>}
          </div>
          {isMobile && <button type="button" onClick={() => setOpenMobile(false)} aria-label="Close sidebar"><X className="h-4 w-4" /></button>}
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-0 px-2 py-2">
        {groups.map(group => <SidebarGroup key={group.title} className="px-0 py-1">
          <SidebarGroupLabel className="h-6 text-[11px] uppercase tracking-wide">{group.title}</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu className="gap-0.5">{group.links.map(link => item(link))}</SidebarMenu></SidebarGroupContent>
        </SidebarGroup>)}
        {!system && <SidebarGroup className="mt-auto px-0 py-1">
          <SidebarMenu><SidebarMenuItem>
            <SidebarMenuButton className="h-8 text-sidebar-foreground/70" tooltip="Coming soon" aria-expanded={soonOpen}
              onClick={() => { if (collapsed && !isMobile) { setOpen(true); setSoonOpen(true); } else setSoonOpen(value => !value); }}>
              <Clock3 className="h-4 w-4 shrink-0" />
              <span>Coming soon</span><span className="text-xs tabular-nums">{soonPages.length}</span>
              <ChevronDown aria-hidden="true" className={`ml-auto transition-transform ${soonOpen ? "rotate-180" : ""}`} />
            </SidebarMenuButton>
          </SidebarMenuItem>
          {soonOpen && (!collapsed || isMobile) && soonPages.map(page => item(page, true))}</SidebarMenu>
        </SidebarGroup>}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border px-4 py-3 group-data-[collapsible=icon]:hidden">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-sidebar-foreground">{system ? "System admin" : admin ? "Owner" : access?.role.name ?? ""}</p>
      </SidebarFooter>
    </Sidebar>
  );
}
