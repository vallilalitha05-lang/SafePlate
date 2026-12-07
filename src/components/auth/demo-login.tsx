"use client";

import { useActionState } from "react";
import { ClipboardCheck, LoaderCircle, Store } from "lucide-react";
import { signInAsDemo, type DemoSignInState } from "@/app/demo-actions";
import { Button } from "@/components/ui/button";
import type { DemoRole } from "@/lib/demo";

const actions = {
  inspector: signInAsDemo.bind(null, "inspector"),
  store_owner: signInAsDemo.bind(null, "store_owner"),
};
const labels: Record<DemoRole, string> = { inspector: "Demo F&B inspector", store_owner: "Demo store owner" };
const initial: DemoSignInState = {};

function DemoButton({ role }: { role: DemoRole }) {
  const [state, action, pending] = useActionState(actions[role], initial);
  const Icon = role === "inspector" ? ClipboardCheck : Store;
  return <form action={action} className="space-y-2">
    <Button type="submit" variant="outline" className="w-full" disabled={pending}>
      {pending ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Icon aria-hidden="true" className="h-4 w-4" />}
      {labels[role]}
    </Button>
    {state.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
  </form>;
}

/** One-click sign-in to the shared demo accounts, shown only when demo access is on. */
export function DemoLogin({ roles }: { roles: DemoRole[] }) {
  if (roles.length === 0) return null;
  return <section aria-labelledby="demo-heading" className="mt-6 space-y-3 border-t pt-6">
    <div>
      <h2 id="demo-heading" className="text-sm font-semibold">Try the demo</h2>
      <p className="mt-1 text-xs text-muted-foreground">Explore every feature with shared demo accounts. Anyone using the demo sees the same data.</p>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">{roles.map((role) => <DemoButton key={role} role={role} />)}</div>
  </section>;
}
