import { Building2, ChevronDown, Clock3, Fuel, Users, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSession } from "@/data/sessionStore";
import { useAppPaths } from "@/hooks/useAppPaths";
import { financePages, fuelPages, peoplePages, soonPages, stationsPage, systemPage } from "@/components/station/navigation";
import { useAccess, type Area, type Level } from "@/components/access/access";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarHeader, SidebarFooter, SidebarGroupLabel, SidebarMenuSub, SidebarMenuSubItem, SidebarMenuSubButton, useSidebar,
} from "@/components/ui/sidebar";

type Entry = { section: string; label: string; icon: typeof stationsPage.icon; area?: Area; level?: Level; hidden?: boolean };
const alsoActive: Record<string, string[]> = { shift: ["open-shift", "close-shift"], fleet: ["accounts"], purchases: ["suppliers"] };
const openKey = "sidebar.groups";
const savedOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(openKey) ?? "{}") ?? {}; } catch { return {}; } };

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
  const allowed = (links: readonly Entry[]) => links.filter(link => !link.hidden && can(link.area, link.level));
  const groups = system ? [] : [
    { title: "Fuel management", icon: Fuel, links: allowed(fuelPages) },
    { title: "Finance", icon: Wallet, links: allowed(financePages) },
    { title: "People", icon: Users, links: allowed(peoplePages) },
    ...(admin ? [{ title: "Business", icon: Building2, links: [stationsPage] as Entry[] }] : []),
  ].filter(group => group.links.length);
  const isActive = (section: string) => current === section || (alsoActive[section] ?? []).includes(current);
  const holding = groups.find(group => group.links.some(link => isActive(link.section)))?.title;
  const [open, setOpenGroups] = useState<Record<string, boolean>>(() => ({ "Fuel management": true, ...savedOpen() }));
  useEffect(() => { if (holding) setOpenGroups(value => value[holding] ? value : { ...value, [holding]: true }); }, [holding]);
  function toggle(title: string) {
    if (collapsed && !isMobile) { setOpen(true); setOpenGroups(value => ({ ...value, [title]: true })); return; }
    setOpenGroups(value => { const next = { ...value, [title]: !value[title] }; try { localStorage.setItem(openKey, JSON.stringify(next)); } catch { } return next; });
  }
  const close = () => { if (isMobile) setOpenMobile(false); };
  const item = ({ section, label, icon: Icon }: Entry, muted = false) => {
    const active = isActive(section);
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
        {system && <SidebarGroup className="px-0 py-1">
          <SidebarGroupLabel className="h-6 text-[11px] uppercase tracking-wide">System</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu className="gap-0.5">{item(systemPage)}</SidebarMenu></SidebarGroupContent>
        </SidebarGroup>}
        {groups.length > 0 && <SidebarGroup className="px-0 py-1"><SidebarMenu className="gap-0.5">
          {groups.map(group => {
            const shown = !!open[group.title] && (!collapsed || isMobile);
            const GroupIcon = group.icon;
            return <SidebarMenuItem key={group.title}>
              <SidebarMenuButton className="h-8 font-medium" tooltip={group.title} aria-expanded={shown} isActive={!shown && holding === group.title} onClick={() => toggle(group.title)}>
                <GroupIcon className="h-4 w-4 shrink-0" /><span>{group.title}</span>
                <ChevronDown aria-hidden="true" className={`ml-auto transition-transform ${shown ? "rotate-180" : ""}`} />
              </SidebarMenuButton>
              {shown && <SidebarMenuSub className="mr-0 pr-0">{group.links.map(({ section, label, icon: Icon }) => {
                const active = isActive(section);
                return <SidebarMenuSubItem key={section}>
                  <SidebarMenuSubButton asChild isActive={active} className="h-8">
                    <Link to={`${base}/${section}`} onClick={close} aria-current={active ? "page" : undefined}><Icon className="h-4 w-4 shrink-0" /><span>{label}</span></Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>;
              })}</SidebarMenuSub>}
            </SidebarMenuItem>;
          })}
        </SidebarMenu></SidebarGroup>}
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
