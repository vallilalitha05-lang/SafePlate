"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlarmClock, Ban, BellRing, CalendarClock, CheckCircle2, LoaderCircle, ShieldCheck, TicketCheck } from "lucide-react";
import { DeadlineBadge } from "@/components/dashboard/deadline-badge";
import { Button } from "@/components/ui/button";
import { LocalDateTime } from "@/components/ui/local-date-time";
import { describeNotification, type NotificationView } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";

export function OwnerNotifications({ notifications }: { notifications: NotificationView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function markRead(ids: string[] | null, key: string) {
    setBusy(key);
    setError(undefined);
    const { error: rpcError } = await createClient().rpc("mark_owner_notifications_read", { p_ids: ids });
    if (rpcError) setError("We could not update your notifications. Please try again.");
    else router.refresh();
    setBusy(undefined);
  }

  if (notifications.length === 0) return null;
  const approvals = notifications.filter((notification) => notification.kind === "item_approved").length;
  const rejections = notifications.filter((notification) => notification.kind === "item_rejected").length;
  const warnings = notifications.filter((notification) => notification.kind === "deadline_warning").length;

  return <div className="text-sm">
    <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h2 className="flex items-center gap-2 font-semibold"><BellRing className="h-4 w-4 text-primary" />Notifications<span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{notifications.length}</span></h2>
      {notifications.length > 1 && <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs text-primary" onClick={() => markRead(null, "all")} disabled={busy !== undefined}>{busy === "all" && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Mark all as read</Button>}
    </div>
    <p className="px-4 pb-2 text-xs text-muted-foreground">{[warnings > 0 && `${warnings} deadline${warnings === 1 ? " is" : "s are"} approaching`, approvals > 0 && `${approvals} fix${approvals === 1 ? " was" : "es were"} approved`, rejections > 0 && `${rejections} fix${rejections === 1 ? " was" : "es were"} rejected with a follow-up inspection scheduled`].filter(Boolean).join(" · ") || "Updates about inspections at your stores."}</p>
    <ul className="divide-y border-t">{notifications.map((notification) => {
      const { title, message, reason, scheduledFor } = describeNotification(notification);
      const approved = notification.kind === "item_approved";
      const rejected = notification.kind === "item_rejected";
      const suspended = notification.kind === "store_suspended";
      const lifted = notification.kind === "suspension_lifted";
      const warning = notification.kind === "deadline_warning";
      const Icon = approved ? CheckCircle2 : rejected ? CalendarClock : suspended ? Ban : lifted ? ShieldCheck : warning ? AlarmClock : TicketCheck;
      return <li key={notification.id} className="flex items-start gap-3 px-4 py-3" data-kind={notification.kind}>
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${approved || lifted ? "text-emerald-600" : rejected || warning ? "text-amber-600" : suspended ? "text-destructive" : "text-primary"}`} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground">{message}</p>
          {reason && <p className="mt-1"><span className="font-medium">Reason:</span> “{reason}”</p>}
          {warning && notification.deadline && <DeadlineBadge className="mt-2" deadline={notification.deadline} />}
          {scheduledFor && <p className="mt-1"><span className="font-medium">Follow-up inspection:</span> <LocalDateTime value={scheduledFor} /></p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><LocalDateTime value={notification.created_at} />{notification.ticket_id && <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/owner/tickets/${notification.ticket_id}`}>{warning ? "Upload evidence" : "View ticket"}</Link>}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" className="h-8 shrink-0 px-2 text-xs" onClick={() => markRead([notification.id], notification.id)} disabled={busy !== undefined}>{busy === notification.id && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Mark as read</Button>
      </li>;
    })}</ul>
    {error && <p role="alert" className="px-4 py-3 text-sm text-destructive">{error}</p>}
  </div>;
}
