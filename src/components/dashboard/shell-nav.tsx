"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ClipboardCheck, House, Store, Ticket, type LucideIcon } from "lucide-react";

const icons: Record<NavIcon, LucideIcon> = { home: House, tickets: Ticket, inspect: ClipboardCheck, stores: Store };
export type NavIcon = "home" | "tickets" | "inspect" | "stores";

/**
 * One sidebar entry. `views` are the `?view=` values of the workspace page it
 * covers; `prefixes` are deeper pages (a ticket, a store's history) that belong to it.
 */
export type NavItem = { key: string; icon: NavIcon; label: string; href: string; base: string; views: string[]; prefixes?: string[]; count?: number; urgent?: boolean };

export function ShellNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const view = useSearchParams().get("view") ?? "today";
  const isActive = (item: NavItem) => (pathname === item.base && item.views.includes(view)) || (item.prefixes ?? []).some((prefix) => pathname.startsWith(prefix));

  return <nav aria-label="Workspace" className="px-3 pb-3 lg:pb-0">
    <p className="hidden px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80 lg:block">Workspace</p>
    <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {items.map((item) => {
        const current = isActive(item);
        const Icon = icons[item.icon];
        return <li key={item.key} className="shrink-0">
          <Link href={item.href} aria-current={current ? "page" : undefined} className={`group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${current ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            {current && <span aria-hidden="true" className="absolute inset-y-2 left-0 hidden w-[3px] rounded-full bg-primary lg:block" />}
            <Icon aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 ${current ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}`} />
            <span>{item.label}</span>
            {item.count !== undefined && item.count > 0 && <span className={`ml-auto min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums ${item.urgent ? "bg-destructive text-white" : current ? "bg-primary/15 text-primary" : "bg-muted text-foreground"}`}>{item.count}</span>}
          </Link>
        </li>;
      })}
    </ul>
  </nav>;
}
