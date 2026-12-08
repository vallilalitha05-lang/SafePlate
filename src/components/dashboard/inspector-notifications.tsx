"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, BellRing, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalDateTime } from "@/components/ui/local-date-time";
import type { InspectorNotification } from "@/lib/inspector-notifications";
import { createClient } from "@/lib/supabase/client";

export function InspectorNotifications({ notifications }: { notifications: InspectorNotification[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function markRead(ids: string[] | null, key: string) {
    setBusy(key);
    setError(undefined);
    const { error: rpcError } = await createClient().rpc("mark_inspector_notifications_read", { p_ids: ids });
    if (rpcError) setError("We could not update your notifications. Please try again.");
    else router.refresh();
    setBusy(undefined);
  }

  if (notifications.length === 0) return null;
  return <div className="text-sm">
    <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h2 className="flex items-center gap-2 font-semibold"><BellRing className="h-4 w-4 text-destructive" />Notifications<span className="rounded-full bg-destructive px-1.5 text-[11px] text-white">{notifications.length}</span></h2>
      {notifications.length > 1 && <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs text-primary" onClick={() => markRead(null, "all")} disabled={busy !== undefined}>{busy === "all" && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Mark all as read</Button>}
    </div>
    <p className="px-4 pb-2 text-xs text-muted-foreground">The daily deadline check flagged {notifications.length === 1 ? "an issue" : `${notifications.length} issues`} on your tickets as overdue.</p>
    <ul className="divide-y border-t">{notifications.map((notification) => <li key={notification.id} className="flex items-start gap-3 px-4 py-3" data-kind={notification.kind}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Issue overdue</p>
        <p className="text-muted-foreground">“{notification.item}” at {notification.store} passed its remediation deadline with no evidence submitted. You can initiate suspension procedures.</p>
        <p className="mt-1 text-xs text-muted-foreground"><LocalDateTime value={notification.created_at} /></p>
      </div>
      <Button type="button" size="sm" variant="ghost" className="h-8 shrink-0 px-2 text-xs" onClick={() => markRead([notification.id], notification.id)} disabled={busy !== undefined}>{busy === notification.id && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Mark as read</Button>
    </li>)}</ul>
    {error && <p role="alert" className="px-4 py-3 text-sm text-destructive">{error}</p>}
  </div>;
}
