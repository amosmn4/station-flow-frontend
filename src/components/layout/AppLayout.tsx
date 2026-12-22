import { useState, type CSSProperties } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { Outlet } from "react-router-dom";
import { LogOut, Sun, Moon, Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/AuthProvider";
import { LockScreen } from "@/components/auth/LockScreen";
import { SecuritySettingsModal } from "@/components/auth/SecuritySettingsModal";
import { useSession } from "@/data/sessionStore";
import { useTheme } from "@/lib/theme";
import { toast } from "sonner";
import { StationSwitcher, TopPeriod } from "@/components/station/stationSelection";

export function AppLayout() {
  const { logout, lock, isLocked } = useAuth();
  const { user } = useSession();
  const { theme, toggle: toggleTheme } = useTheme();
  const [securityOpen, setSecurityOpen] = useState(false);

  async function handleLogout() {
    await logout();
    toast.success("Signed out successfully");
  }

  return (
    <SidebarProvider style={{ "--sidebar-width": "13.5rem" } as CSSProperties}>
      <div className="min-h-screen flex w-full">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-3 border-b border-border bg-card px-4 shrink-0">
            <div className="flex min-w-0 items-center gap-3">
              <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
              <StationSwitcher />
              <TopPeriod />
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="text-muted-foreground hover:text-foreground"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSecurityOpen(true)}
                title="Security settings"
                className="text-muted-foreground hover:text-foreground"
              >
                <ShieldCheck className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={lock}
                title={user.hasPin ? "Lock screen" : "Set a PIN in Security settings to enable locking"}
                disabled={!user.hasPin}
                className="text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <Lock className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                title="Sign out"
                className="text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>
          <main className="flex-1 overflow-auto p-4 md:p-6">
            <Outlet />
          </main>
        </div>
      </div>
      {isLocked && <LockScreen />}
      <SecuritySettingsModal open={securityOpen} onClose={() => setSecurityOpen(false)} />
    </SidebarProvider>
  );
}
