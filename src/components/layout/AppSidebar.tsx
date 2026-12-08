import { ChevronDown, Fuel, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { NavLink } from "@/components/NavLink";
import { useSession } from "@/data/sessionStore";
import { useAppPaths } from "@/hooks/useAppPaths";
import { autoServices, navigation, overview, stationsPage } from "@/components/station/navigation";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar,
} from "@/components/ui/sidebar";

export function AppSidebar() {
  const { user } = useSession();
  const { base } = useAppPaths();
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const automotive = location.pathname === base + "/automotive";
  const activeService = new URLSearchParams(location.search).get("service") ?? "Garage";
  const [autoOpen, setAutoOpen] = useState(automotive);
  useEffect(() => { if (automotive) setAutoOpen(true); }, [automotive]);
  const admin = user.activeRole === "Admin";
  const links = [overview, ...(admin ? [stationsPage] : []), ...navigation];

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="p-4 border-b border-sidebar-border">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg gradient-primary flex items-center justify-center shrink-0 overflow-hidden">
              <Fuel className="h-5 w-5 text-primary-foreground" />
            </div>
            {!collapsed && <div className="flex flex-col">
              <span className="font-bold text-sm text-sidebar-accent-foreground tracking-tight">Station Flow</span>
              <span className="text-[10px] text-sidebar-foreground">Station Management</span>
            </div>}
          </div>
          {isMobile && <button type="button" onClick={() => setOpenMobile(false)} aria-label="Close sidebar">
            <X className="h-4 w-4" />
          </button>}
        </div>
      </SidebarHeader>
      <SidebarContent className="px-2 py-3">
        <SidebarGroup><SidebarGroupContent><SidebarMenu>
          {links.map(({ section, label, icon: Icon }) => <SidebarMenuItem key={label}>
            {section === "automotive" ? <>
              <SidebarMenuButton tooltip={label} aria-expanded={autoOpen && (!collapsed || isMobile)}
                className={automotive ? "bg-sidebar-accent text-sidebar-primary font-medium" : ""}
                onClick={() => {
                  if (collapsed && !isMobile) { setOpen(true); setAutoOpen(true); } else setAutoOpen(value => !value);
                }}>
                <Icon className="h-4 w-4 shrink-0" /><span>{label}</span>
                <ChevronDown aria-hidden="true" className={`ml-auto transition-transform ${autoOpen ? "rotate-180" : ""}`} />
              </SidebarMenuButton>
              {autoOpen && (!collapsed || isMobile) && <ul className="ml-5 my-1 space-y-1 border-l border-sidebar-border pl-2">
                {autoServices.map(service => {
                  const selected = automotive && activeService === service.id;
                  return <li key={service.id}><SidebarMenuButton asChild isActive={selected}>
                    <Link to={`${base}/automotive?service=${encodeURIComponent(service.id)}`}
                      aria-current={selected ? "page" : undefined}
                      onClick={() => { if (isMobile) setOpenMobile(false); }}>{service.label}</Link>
                  </SidebarMenuButton></li>;
                })}
              </ul>}
            </> : <SidebarMenuButton asChild tooltip={label}>
              <NavLink to={section ? `${base}/${section}` : base} end={!section}
                onClick={() => { if (isMobile) setOpenMobile(false); }}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent"
                activeClassName="bg-sidebar-accent text-sidebar-primary font-medium shadow-glow">
                <Icon className="h-4 w-4 shrink-0" /><span>{label}</span>
              </NavLink>
            </SidebarMenuButton>}
          </SidebarMenuItem>)}
        </SidebarMenu></SidebarGroupContent></SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-4 group-data-[collapsible=icon]:hidden">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-sidebar-foreground">{admin ? "Administrator" : "Station Manager"}</p>
      </SidebarFooter>
    </Sidebar>
  );
}
