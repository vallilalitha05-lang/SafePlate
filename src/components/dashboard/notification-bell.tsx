"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, CheckCircle2 } from "lucide-react";

/**
 * The header bell. Notifications open in a pop-over instead of taking up the
 * page, and close again on Escape or a click outside.
 */
export function NotificationBell({ count, children }: { count: number; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const label = count === 0 ? "Notifications, none unread" : `Notifications, ${count} unread`;
  return <div ref={root} className="relative">
    <button type="button" aria-label={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)} className={`relative flex h-10 w-10 items-center justify-center rounded-lg border bg-background transition-colors hover:bg-muted ${open ? "bg-muted" : ""}`}>
      <Bell className="h-[18px] w-[18px]" />
      {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-white">{count > 9 ? "9+" : count}</span>}
    </button>
    {open && <div role="dialog" aria-label="Notifications" className="absolute right-0 top-12 z-40 lg:left-0 lg:right-auto max-h-[70vh] w-[min(400px,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-popover p-1 shadow-[0_12px_32px_rgba(16,24,20,0.14)]">
      {count === 0 || !children
        ? <p className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" />You&apos;re all caught up.</p>
        : children}
    </div>}
  </div>;
}
