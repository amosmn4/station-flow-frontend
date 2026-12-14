import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Eye, EyeOff, Loader2, ShieldCheck, BarChart3,
  Zap, ArrowRight, Sun, Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/components/auth/AuthProvider";
import { useTheme } from "@/lib/theme";
import { clearSignOutReason, idleLabel, signOutReason } from "@/lib/sessionActivity";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

type LoginValues = z.infer<typeof loginSchema>;

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

const narrowQuery = "(max-width: 1023px)";

function StationPhoto({ sizes, position }: { sizes: string; position: string }) {
  return <img
    src="/images/login-station-1672.webp"
    srcSet="/images/login-station-1000.webp 1000w, /images/login-station-1672.webp 1672w"
    sizes={sizes} alt="" aria-hidden="true" decoding="async" {...{ fetchpriority: "high" }}
    className={`absolute inset-0 h-full w-full object-cover ${position}`}
  />;
}

export default function LoginPage() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(narrowQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(narrowQuery);
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const { login, error, clearError } = useAuth();
  const navigate   = useNavigate();
  const location   = useLocation();
  const { theme, toggle } = useTheme();
  const from = (location.state as { from?: string })?.from || "/";

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idleNotice] = useState(() => signOutReason() === "idle");
  useEffect(() => { clearSignOutReason(); }, []);
  const loginForm = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  async function handleLogin(values: LoginValues) {
    clearError();
    setSubmitting(true);
    try {
      await login(values.email, values.password);
      navigate(from, { replace: true });
    } catch {
      // AuthProvider supplies the inline error message.
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="min-h-screen flex flex-col lg:grid lg:grid-cols-[57%_43%]">

        <div className="relative hidden min-h-screen overflow-hidden bg-slate-900 lg:block">
          {!narrow && <StationPhoto sizes="57vw" position="object-[38%_center]" />}
          <div className="absolute inset-0 bg-slate-950/30" />

          <div className="relative z-10 flex h-full min-h-screen flex-col justify-between p-10 [text-shadow:0_2px_14px_rgba(2,6,23,0.75)]">
            <div className="flex items-center gap-4">
              <img src="/krstlogo.png" alt="Krestworks" className="-my-5 -ml-4 h-28 w-auto object-contain brightness-0 invert drop-shadow-lg" />
              <div className="border-l border-white/30 pl-4">
                <p className="text-3xl font-bold leading-none text-white">Station Flow</p>
                <p className="mt-1.5 text-sm text-slate-200">Integrated station management</p>
              </div>
            </div>

            <div>
              <h1 className="max-w-lg text-[2.6rem] font-bold leading-[1.1] text-white">
                Every pump, shift and shilling, accounted for.
              </h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-slate-100">
                Run the forecourt, LPG, car wash, auto services, water and the shop from one place, station by station.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/25 pt-5 text-xs text-slate-200">
                <span>&copy; {new Date().getFullYear()} Krestworks Solutions</span>
                <span>Fuel · LPG · Car wash · Auto services · Water</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Right form panel ─────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col lg:items-center lg:justify-center relative overflow-hidden lg:px-6 lg:py-8 light-panel transition-colors duration-300
                        max-lg:bg-white max-lg:dark:bg-slate-900 max-lg:[background-image:none]">

          {narrow && <div className="relative h-[40vh] min-h-[260px] shrink-0 overflow-hidden bg-slate-900">
            <StationPhoto sizes="100vw" position="object-[42%_center]" />
            <div className="absolute inset-0 bg-slate-950/50" />
            <div className="relative z-10 flex h-full flex-col items-center justify-center gap-3 pb-6 text-center [text-shadow:0_2px_12px_rgba(2,6,23,0.8)]">
              <img src="/krstlogo.png" alt="Krestworks" className="-my-3 h-24 w-auto object-contain brightness-0 invert drop-shadow-lg" />
              <div>
                <h1 className="text-3xl font-bold text-white">Station Flow</h1>
                <p className="mt-1 text-sm text-slate-200">Integrated station management</p>
              </div>
            </div>
          </div>}
          <div className="hidden lg:block absolute top-1/4  -right-20 w-60 h-60 rounded-full bg-primary/5  blur-3xl pointer-events-none" />
          <div className="hidden lg:block absolute bottom-1/4 -left-20 w-60 h-60 rounded-full bg-blue-500/5 blur-3xl pointer-events-none" />

          {/* Theme toggle — top right corner */}
          <button
            onClick={toggle}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="absolute top-4 right-4 z-20 w-9 h-9 rounded-lg flex items-center justify-center transition-all duration-200
                       bg-slate-200 hover:bg-slate-300 text-slate-600 hover:text-slate-800
                       dark:bg-slate-700/80 dark:hover:bg-slate-600 dark:text-slate-300 dark:hover:text-white">
            {theme === "dark"
              ? <Sun  className="w-4 h-4" />
              : <Moon className="w-4 h-4" />}
          </button>

          <div className="w-full max-w-[580px] space-y-5 relative z-10
                          max-lg:max-w-none max-lg:flex-1 max-lg:-mt-6 max-lg:rounded-t-3xl max-lg:px-5 max-lg:pb-6 max-lg:pt-3
                          max-lg:bg-white max-lg:dark:bg-slate-900 max-lg:shadow-[0_-8px_24px_rgba(2,6,23,0.18)]">

            {/* ── Login card ── */}
            
              <div className="rounded-2xl overflow-hidden shadow-2xl transition-colors duration-300
                              border border-slate-200 bg-white
                              dark:border-slate-700/60 dark:bg-slate-800/70 dark:backdrop-blur-sm dark:shadow-black/40
                              max-lg:!border-0 max-lg:!bg-transparent max-lg:!shadow-none max-lg:!backdrop-blur-none max-lg:!rounded-none">
                <div className="h-[3px] bg-primary/80 max-lg:hidden" />
                <div className="p-8 max-lg:px-1 max-lg:py-4">
                  <div className="mb-6">
                    <p className="text-primary text-sm font-medium">{getGreeting()}</p>
                    <h2 className="text-slate-900 dark:text-white text-2xl font-bold mt-0.5">Welcome back</h2>
                    <p className="text-slate-500 dark:text-slate-400 text-xs mt-1">Sign in to access your station dashboard</p>
                  </div>

                  <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4">
                    {idleNotice && !error && (
                      <Alert className="border-sky-300 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40 py-2.5">
                        <AlertDescription className="text-sky-800 dark:text-sky-200 text-xs">
                          You were signed out after {idleLabel} without activity. Sign in to continue where you left off.
                        </AlertDescription>
                      </Alert>
                    )}
                    {error && (
                      <Alert className="border-red-300 bg-red-50 dark:border-red-800/60 dark:bg-red-950/40 py-2.5">
                        <AlertDescription className="text-red-700 dark:text-red-300 text-xs">{error}</AlertDescription>
                      </Alert>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="email" className="text-slate-600 dark:text-slate-300 text-xs font-semibold uppercase tracking-wider">
                        Email address
                      </Label>
                      <Input
                        id="email" type="email" placeholder="you@company.co.ke"
                        autoComplete="email"
                        className="h-11 rounded-lg text-sm transition-all duration-200
                                   bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400
                                   focus:border-primary focus:ring-1 focus:ring-primary/40
                                   dark:bg-slate-700/60 dark:border-slate-600/60 dark:text-white dark:placeholder:text-slate-500"
                        {...loginForm.register("email")}
                      />
                      {loginForm.formState.errors.email && (
                        <p className="text-xs text-red-500 dark:text-red-400">{loginForm.formState.errors.email.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <Label htmlFor="password" className="text-slate-600 dark:text-slate-300 text-xs font-semibold uppercase tracking-wider">
                          Password
                        </Label>
                      </div>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          placeholder="••••••••"
                          autoComplete="current-password"
                          className="h-11 rounded-lg pr-11 text-sm transition-all duration-200
                                     bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400
                                     focus:border-primary focus:ring-1 focus:ring-primary/40
                                     dark:bg-slate-700/60 dark:border-slate-600/60 dark:text-white dark:placeholder:text-slate-500"
                          {...loginForm.register("password")}
                        />
                        <button type="button"
                          onClick={() => setShowPassword(s => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors
                                     text-slate-400 hover:text-slate-600
                                     dark:text-slate-400 dark:hover:text-slate-200">
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {loginForm.formState.errors.password && (
                        <p className="text-xs text-red-500 dark:text-red-400">{loginForm.formState.errors.password.message}</p>
                      )}
                    </div>

                    <Button type="submit" className="w-full h-11 font-semibold rounded-lg mt-1 group" disabled={submitting}>
                      {submitting
                        ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Signing in…</>
                        : <><ArrowRight className="w-4 h-4 mr-2 group-hover:translate-x-0.5 transition-transform" /> Sign in to dashboard</>
                      }
                    </Button>
                  </form>

                  <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-700/60 flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                      Access is restricted to your assigned station or administrator account
                    </span>
                  </div>
                </div>
              </div>
            {/* Mini stats strip */}
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 py-1">
              {[
                { icon: BarChart3,   label: "Live Analytics"   },
                { icon: Zap,         label: "Fuel reconciliation"   },
                { icon: ShieldCheck, label: "Secure & Audited" },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center gap-1.5">
                  <Icon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400" />
                  <span className="text-slate-500 dark:text-slate-400 text-[11px]">{label}</span>
                </div>
              ))}
            </div>

            <p className="text-center text-slate-500 dark:text-slate-300 text-[11px] lg:hidden">
              &copy; {new Date().getFullYear()} Krestworks Solutions
            </p>
          </div>
        </div>

      </div>
    </>
  );
}
