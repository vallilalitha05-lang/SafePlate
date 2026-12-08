import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth";
import { NotificationBell } from "@/components/dashboard/notification-bell";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export type NavItem = { key: string; label: string; href: string; count?: number; urgent?: boolean };

/** Sidebar, top bar and notification bell shared by both workspaces. */
export function AppShell({ role, name, demo, nav, active, bellCount, bell, toolbar, children }: { role: AppRole; name: string | null; demo: boolean; nav: NavItem[]; active: string; bellCount: number; bell?: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
  const roleLabel = role === "inspector" ? "F&B inspector" : "Store owner";
  return <div className="min-h-screen bg-background lg:flex">
    <aside className="border-b bg-card lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ShieldCheck className="h-[18px] w-[18px]" /></span>
        <span className="text-[17px] font-semibold tracking-tight">SafePlate</span>
      </div>
      <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-0">
        {nav.map((item) => {
          const current = item.key === active;
          return <Link key={item.key} href={item.href} aria-current={current ? "page" : undefined} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${current ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            {item.label}
            {item.count !== undefined && item.count > 0 && <span className={`ml-auto rounded-full px-1.5 text-[11px] font-semibold ${item.urgent ? "bg-destructive text-white" : "bg-muted-foreground/15 text-foreground"}`}>{item.count}</span>}
          </Link>;
        })}
      </nav>
      <div className="hidden border-t px-5 py-4 text-sm lg:mt-auto lg:block">
        <p className="truncate font-medium">{name ?? roleLabel}</p>
        <p className="text-xs text-muted-foreground">{roleLabel}</p>
        {demo && <p title="A shared demo account: anyone using the demo sees and changes the same data." className="mt-2 inline-block rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Demo account</p>}
        <form action={signOut} className="mt-3"><button className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><LogOut className="h-4 w-4" />Sign out</button></form>
      </div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-5 py-3 lg:px-8">
          <div className="min-w-0 flex-1">{toolbar}</div>
          {demo && <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 lg:hidden">Demo</span>}
          <NotificationBell count={bellCount}>{bell}</NotificationBell>
          <form action={signOut} className="lg:hidden"><button aria-label="Sign out" className="flex h-10 w-10 items-center justify-center rounded-lg border bg-background hover:bg-muted"><LogOut className="h-4 w-4" /></button></form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8 lg:px-8">{children}</main>
    </div>
  </div>;
}
