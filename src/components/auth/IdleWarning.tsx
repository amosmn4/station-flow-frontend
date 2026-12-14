import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { idleLabel, idleRemaining } from "@/lib/sessionActivity";

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function IdleWarning({ onStay, onSignOut }: { onStay: () => void; onSignOut: () => void }) {
  const [remaining, setRemaining] = useState(idleRemaining);
  useEffect(() => {
    const id = setInterval(() => setRemaining(idleRemaining()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Dialog open onOpenChange={open => { if (!open) onStay(); }}>
    <DialogContent aria-describedby={undefined} className="max-w-md">
      <DialogTitle>Are you still there?</DialogTitle>
      <p className="text-sm text-muted-foreground">
        Station Flow has been idle for almost {idleLabel}. To protect your station's records you will be signed out in
        {" "}<span className="font-semibold tabular-nums text-foreground">{clock(remaining)}</span>.
      </p>
      <DialogFooter className="gap-2 sm:gap-0">
        <Button variant="outline" onClick={onSignOut}>Sign out now</Button>
        <Button onClick={onStay}>Stay signed in</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
