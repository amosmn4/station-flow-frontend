import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Icon } from "./FuelUi";

export function ComingSoon({ name, base, children }: { name: string; base: string; children?: ReactNode }) {
  return <div className="relative min-h-[420px] overflow-hidden rounded-xl">
    <div {...{ inert: "" }} aria-hidden="true" className="pointer-events-none max-h-[640px] select-none overflow-hidden opacity-40 blur-[3px] grayscale">{children}</div>
    <div className="absolute inset-0 grid place-items-start justify-center bg-background/40 pt-16">
      <div className="w-[min(420px,90vw)] rounded-xl border bg-card p-6 shadow-lg">
        <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"><Icon name="schedule" size={14} />Coming soon</span>
        <h2 className="mt-3 text-lg font-semibold">{name} is switched off for now</h2>
        <p className="mt-1 text-sm text-muted-foreground">We are rolling Station Flow out with fuel management first. {name} and its records are kept and will open in a later release.</p>
        <Button asChild className="mt-4"><Link to={`${base}/fuel`}><Icon name="local_gas_station" size={18} />Go to fuel management</Link></Button>
      </div>
    </div>
  </div>;
}
