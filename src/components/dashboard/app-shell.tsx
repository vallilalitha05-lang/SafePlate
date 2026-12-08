import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { CheckCircle2, LogOut, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth";
import { NotificationBell } from "@/components/dashboard/notification-bell";
import { ShellNav, type NavItem } from "@/components/dashboard/shell-nav";

export type { NavItem } from "@/components/dashboard/shell-nav";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

function AllCaughtUp() {
  return <div className="text-sm">
    <h2 className="px-4 pb-2 pt-3 font-semibold">Notifications</h2>
    <p className="flex items-center gap-2 border-t px-4 py-4 text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" />You&apos;re all caught up.</p>
  </div>;
}

/**
 * The frame around every workspace page: navigation on the left, notifications
 * pinned on the right (a bell on narrower screens), the page in the middle.
 */
export function AppShell({ role, name, demo, nav, notificationCount, notifications, children }: { role: AppRole; name: string | null; demo: boolean; nav: NavItem[]; notificationCount: number; notifications?: ReactNode; children: ReactNode }) {
  const roleLabel = role === "inspector" ? "F&B inspector" : "Store owner";
  const panel = notificationCount > 0 && notifications ? notifications : <AllCaughtUp />;
  return <div className="min-h-screen bg-background lg:flex">
    <aside className="border-b bg-card lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ShieldCheck className="h-[18px] w-[18px]" /></span>
        <span className="text-[17px] font-semibold tracking-tight">SafePlate</span>
        <div className="ml-auto flex items-center gap-2 xl:hidden">
          <NotificationBell count={notificationCount}>{notificationCount > 0 ? notifications : undefined}</NotificationBell>
          <form action={signOut} className="lg:hidden"><button aria-label="Sign out" className="flex h-10 w-10 items-center justify-center rounded-lg border bg-background hover:bg-muted"><LogOut className="h-4 w-4" /></button></form>
        </div>
      </div>
      <Suspense fallback={<div className="h-10" />}><ShellNav items={nav} /></Suspense>
      <div className="hidden border-t px-5 py-4 text-sm lg:mt-auto lg:block">
        <p className="truncate font-medium">{name ?? roleLabel}</p>
        <p className="text-xs text-muted-foreground">{roleLabel}</p>
        {demo && <p title="A shared demo account: anyone using the demo sees and changes the same data." className="mt-2 inline-block rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Demo account</p>}
        <form action={signOut} className="mt-3"><button className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><LogOut className="h-4 w-4" />Sign out</button></form>
      </div>
    </aside>
    <main className="min-w-0 flex-1"><div className="mx-auto max-w-5xl px-5 py-8 lg:px-8">{children}</div></main>
    <aside aria-label="Notifications" className="hidden xl:sticky xl:top-0 xl:block xl:h-screen xl:w-80 xl:shrink-0 xl:overflow-y-auto xl:border-l xl:bg-card">{panel}</aside>
  </div>;
}
