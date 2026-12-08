import type { NavItem } from "@/components/dashboard/shell-nav";
import type { FlaggedItem } from "@/lib/evidence";
import { needsAction } from "@/lib/deadlines";
import { toInspectorNotification, type InspectorNotification, type InspectorNotificationRow } from "@/lib/inspector-notifications";
import { notificationStore, type NotificationView, type OwnerNotification } from "@/lib/notifications";
import { storeNameOf, type StoreRelation } from "@/lib/stores";
import { createClient } from "@/lib/supabase/server";

type ShellTicket = { id: string; status: string; flagged_items: FlaggedItem[]; stores: StoreRelation };

/** Sidebar counts and unread notifications for the store owner's layout. */
export async function loadOwnerShell(): Promise<{ nav: NavItem[]; notifications: NotificationView[] }> {
  const supabase = await createClient();
  const [{ data: tickets }, { data: notifications }, { data: stores }] = await Promise.all([
    supabase.from("remediation_tickets").select("id, status, flagged_items, stores(name)"),
    supabase.from("owner_notifications").select("id, ticket_id, kind, item, deadline, created_at, follow_up_inspections(reason, scheduled_for), store_suspensions(reason, lift_reason, stores(name))").is("read_at", null).order("created_at", { ascending: false }),
    supabase.from("stores").select("operating_status"),
  ]);
  const allTickets = (tickets ?? []) as unknown as ShellTicket[];
  const open = allTickets.filter((ticket) => ticket.status === "open");
  const toFix = open.reduce((total, ticket) => total + ticket.flagged_items.filter(needsAction).length, 0);
  const suspended = (stores ?? []).filter((store) => store.operating_status === "suspended").length;
  const ticketsById = new Map(allTickets.map((ticket) => [ticket.id, ticket]));
  const views: NotificationView[] = ((notifications ?? []) as OwnerNotification[]).map((notification) => {
    const ticket = notification.ticket_id ? ticketsById.get(notification.ticket_id) : undefined;
    return { ...notification, store: notificationStore(notification, storeNameOf(ticket?.stores, "your store")), ticketResolved: ticket?.status === "resolved" };
  });
  return {
    notifications: views,
    nav: [
      { key: "today", icon: "home", label: "Home", href: "/owner", base: "/owner", views: ["today"], count: toFix, urgent: toFix > 0 },
      { key: "tickets", icon: "tickets", label: "Tickets", href: "/owner?view=tickets", base: "/owner", views: ["tickets"], prefixes: ["/owner/tickets/"], count: open.length },
      { key: "stores", icon: "stores", label: "Stores", href: "/owner?view=stores", base: "/owner", views: ["stores"], prefixes: ["/owner/stores/"], count: suspended, urgent: suspended > 0 },
    ],
  };
}

/** Sidebar counts and unread notifications for the inspector's layout. */
export async function loadInspectorShell(): Promise<{ nav: NavItem[]; notifications: InspectorNotification[] }> {
  const supabase = await createClient();
  const [{ data: tickets }, { data: followUps }, { data: notificationRows }, { data: suspensions }, { data: inProgress }] = await Promise.all([
    supabase.from("remediation_tickets").select("flagged_items").eq("status", "open"),
    supabase.from("follow_up_inspections").select("id").eq("status", "scheduled"),
    supabase.from("inspector_notifications").select("id, ticket_id, kind, item, created_at, remediation_tickets(stores(name))").is("read_at", null).order("created_at", { ascending: false }),
    supabase.from("store_suspensions").select("id").is("lifted_at", null),
    supabase.from("inspections").select("id").eq("status", "in_progress"),
  ]);
  const items = ((tickets ?? []) as { flagged_items: FlaggedItem[] }[]).flatMap((ticket) => ticket.flagged_items);
  const overdue = items.filter((item) => item.status === "overdue").length;
  const toReview = items.filter((item) => item.status === "pending_inspector_review").length;
  const todo = overdue + toReview + (followUps ?? []).length;
  const suspended = (suspensions ?? []).length;
  return {
    notifications: ((notificationRows ?? []) as unknown as InspectorNotificationRow[]).map(toInspectorNotification),
    nav: [
      { key: "today", icon: "home", label: "Home", href: "/inspector", base: "/inspector", views: ["today"], count: todo, urgent: overdue > 0 },
      { key: "inspect", icon: "inspect", label: "Inspect", href: "/inspector?view=inspect", base: "/inspector", views: ["inspect"], count: (inProgress ?? []).length },
      { key: "stores", icon: "stores", label: "Stores", href: "/inspector?view=stores", base: "/inspector", views: ["stores"], prefixes: ["/inspector/stores/"], count: suspended, urgent: suspended > 0 },
    ],
  };
}
