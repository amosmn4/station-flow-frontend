import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/lib/theme";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/layout/AppLayout";
import { AuthProvider, useAuth } from "@/components/auth/AuthProvider";
import { stationBase } from "@/hooks/useAppPaths";
import { navigation } from "@/components/station/navigation";

const StationOperationsPage = lazy(() => import("./pages/StationOperationsPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const ActivatePage = lazy(() => import("./pages/ActivatePage"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: true } },
});

function PageLoader() {
  return <div className="min-h-screen flex items-center justify-center bg-background" aria-label="Loading">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>;
}

function RootRedirect({ section }: { section?: string }) {
  return <Navigate to={`${stationBase}${section ? `/${section}` : ""}`} replace />;
}

function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <AppLayout />;
}

const bookmarks = [...navigation.map(item => item.section), "locations", "carwash", "lubricants"];

export default function App() {
  return <ThemeProvider><QueryClientProvider client={queryClient}><TooltipProvider>
    <Toaster /><Sonner />
    <BrowserRouter><AuthProvider><Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/activate" element={<ActivatePage />} />
        <Route path="/" element={<RootRedirect />} />
        {bookmarks.map(section => <Route key={section} path={`/${section}`} element={<RootRedirect section={section} />} />)}
        <Route path={stationBase} element={<RequireAuth />}>
          <Route index element={<StationOperationsPage />} />
          <Route path=":section" element={<StationOperationsPage />} />
          <Route path="*" element={<RootRedirect />} />
        </Route>
      </Routes>
    </Suspense></AuthProvider></BrowserRouter>
  </TooltipProvider></QueryClientProvider></ThemeProvider>;
}
