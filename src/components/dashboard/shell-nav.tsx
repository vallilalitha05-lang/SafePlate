"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * One sidebar entry. `views` are the `?view=` values of the workspace page it
 * covers; `prefixes` are deeper pages (a ticket, a store's history) that belong to it.
 */
export type NavItem = { key: string; label: string; href: string; base: string; views: string[]; prefixes?: string[]; count?: number; urgent?: boolean };

export function ShellNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const view = useSearchParams().get("view") ?? "today";
  const isActive = (item: NavItem) => (pathname === item.base && item.views.includes(view)) || (item.prefixes ?? []).some((prefix) => pathname.startsWith(prefix));

  return <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-0">
    {items.map((item) => {
      const current = isActive(item);
      return <Link key={item.key} href={item.href} aria-current={current ? "page" : undefined} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${current ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
        {item.label}
        {item.count !== undefined && item.count > 0 && <span className={`ml-auto rounded-full px-1.5 text-[11px] font-semibold ${item.urgent ? "bg-destructive text-white" : "bg-muted-foreground/15 text-foreground"}`}>{item.count}</span>}
      </Link>;
    })}
  </nav>;
}
