import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { PageHeading, Workspace } from "@/components/dashboard/workspace";
import type { NavItem } from "@/components/dashboard/app-shell";
import { InspectionChecklist, type InProgressInspection } from "@/components/dashboard/inspection-checklist";
import { RegisterStoreForm } from "@/components/dashboard/register-store-form";
import type { SummaryCard } from "@/components/dashboard/summary-cards";
import { EvidenceReviewQueue, type ReviewQueueEntry } from "@/components/dashboard/evidence-review-queue";
import { FollowUpInspections, type ScheduledFollowUp } from "@/components/dashboard/follow-up-inspections";
import { InspectorNotifications } from "@/components/dashboard/inspector-notifications";
import { OverdueIssues, type OverdueEntry } from "@/components/dashboard/overdue-issues";
import type { FlaggedItem } from "@/lib/evidence";
import { toInspectorNotification, type InspectorNotificationRow } from "@/lib/inspector-notifications";
import { compareByDeadline } from "@/lib/deadlines";
import { StoreOperatingStatus } from "@/components/dashboard/store-operating-status";
import { StoreDirectory } from "@/components/dashboard/store-directory";
import { toActiveSuspension, type SuspensionRow } from "@/lib/suspensions";
import { storeNameOf, type StoreRelation } from "@/lib/stores";
import { createClient } from "@/lib/supabase/server";
import { isDemoEmail } from "@/lib/demo";

type InspectorTicket = {
  id: string;
  store_id: string;
  status: string;
  flagged_items: FlaggedItem[];
  stores: StoreRelation;
};

export default async function InspectorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer.role !== "inspector") redirect("/owner");
  const supabase = await createClient();
  // RLS limits tickets to those raised from this inspector's own inspections.
  const { data: claims } = await supabase.auth.getClaims();
  const viewerId = claims?.claims?.sub;
  const [{ data: storeRows }, { data: tickets }, { data: followUpRows }, { data: notificationRows }, { data: suspensionRows }, { data: inProgressRows }] = await Promise.all([
    supabase.from("stores").select("id, name, address, license_number, owner_id, operating_status").order("name", { ascending: true }),
    supabase.from("remediation_tickets").select("id, store_id, status, flagged_items, stores(name)").eq("status", "open"),
    supabase.from("follow_up_inspections").select("id, ticket_id, item, reason, scheduled_for, stores(name)").eq("status", "scheduled").order("scheduled_for", { ascending: true }),
    supabase.from("inspector_notifications").select("id, ticket_id, kind, item, created_at, remediation_tickets(stores(name))").is("read_at", null).order("created_at", { ascending: false }),
    supabase.from("store_suspensions").select("id, store_id, reason, item, suspended_at, suspended_by, stores(name)").is("lifted_at", null).order("suspended_at", { ascending: false }),
    // AC4.1: inspections this inspector started but has not submitted yet.
    supabase.from("inspections").select("id, store_id, created_at").eq("status", "in_progress"),
  ]);
  // Registered stores have no owner until the owner links them by licence number.
  const stores = (storeRows ?? []).map(({ owner_id, ...store }) => ({ ...store, linked: owner_id !== null }));
  const suspensions = ((suspensionRows ?? []) as unknown as SuspensionRow[]).map((row) => toActiveSuspension(row, viewerId));
  const suspendedStoreIds = new Set(stores.filter((store) => store.operating_status === "suspended").map((store) => store.id));
  const activeStores = stores.filter((store) => store.linked && store.operating_status !== "suspended");
  const notifications = ((notificationRows ?? []) as unknown as InspectorNotificationRow[]).map(toInspectorNotification);
  const followUps: ScheduledFollowUp[] = ((followUpRows ?? []) as (Omit<ScheduledFollowUp, "store"> & { stores: StoreRelation })[])
    .map(({ stores: store, ...followUp }) => ({ ...followUp, store: storeNameOf(store, "Store") }));

  const queue: ReviewQueueEntry[] = ((tickets ?? []) as InspectorTicket[])
    .flatMap((ticket) => ticket.flagged_items
      .filter((item) => item.status === "pending_inspector_review")
      .map((item) => ({ ticketId: ticket.id, store: storeNameOf(ticket.stores, "Store"), item })))
    .sort((a, b) => (a.item.evidence_submitted_at ?? "").localeCompare(b.item.evidence_submitted_at ?? ""));

  const overdue: OverdueEntry[] = ((tickets ?? []) as InspectorTicket[])
    .flatMap((ticket) => ticket.flagged_items
      .filter((item) => item.status === "overdue")
      .map((item) => ({ ticketId: ticket.id, storeId: ticket.store_id, storeSuspended: suspendedStoreIds.has(ticket.store_id), store: storeNameOf(ticket.stores, "Store"), item })))
    .sort((a, b) => compareByDeadline(a.item, b.item));

  const signed = await Promise.all((["inspection-photos", "remediation-evidence"] as const).map(async (bucket) => {
    const paths = queue.flatMap(({ item }) => {
      const path = bucket === "inspection-photos" ? item.photo_path : item.evidence_photo_path;
      return path ? [path] : [];
    });
    if (paths.length === 0) return [];
    const { data: urls } = await supabase.storage.from(bucket).createSignedUrls(paths, 60 * 60);
    return (urls ?? []).flatMap((url) => url.signedUrl && url.path ? [[`${bucket}/${url.path}`, url.signedUrl] as const] : []);
  }));
  const photoUrls: Record<string, string> = Object.fromEntries(signed.flat());

  const inProgress = (inProgressRows ?? []) as InProgressInspection[];
  const views = ["today", "inspect", "stores"] as const;
  const view = views.includes(params.view as (typeof views)[number]) ? params.view as (typeof views)[number] : "today";
  const todoCount = queue.length + overdue.length + followUps.length;
  const summary: SummaryCard[] = [
    { title: "Evidence to review", value: String(queue.length), detail: queue.length === 0 ? "No store owner is waiting on you." : "Fixes submitted by store owners, oldest first.", href: "#evidence-review", linkLabel: "Review evidence" },
    { title: "Overdue issues", value: String(overdue.length), detail: overdue.length === 0 ? "Every open issue is within its deadline." : "Issues past their deadline with no evidence.", href: "#overdue-issues", linkLabel: "See overdue issues" },
    { title: "Inspections in progress", value: String(inProgress.length), detail: `${stores.length} store${stores.length === 1 ? "" : "s"} on record. Pick one to start or resume a checklist.`, href: "/inspector?view=inspect", linkLabel: "Go to the checklist" },
  ];
  const nav: NavItem[] = [
    { key: "today", label: "Today", href: "/inspector", count: todoCount, urgent: overdue.length > 0 },
    { key: "inspect", label: "Inspect", href: "/inspector?view=inspect", count: inProgress.length },
    { key: "stores", label: "Stores", href: "/inspector?view=stores", count: suspensions.length, urgent: suspensions.length > 0 },
  ];
  const headings = {
    today: <PageHeading eyebrow={`Welcome back${viewer.full_name ? `, ${viewer.full_name}` : ""}`} title="Today" description={todoCount === 0 ? "Nothing is waiting on you. Start an inspection when you arrive at a store." : "Overdue issues, evidence to review and follow-up visits, most urgent first."} action={<Link href="/inspector?view=inspect" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">New inspection</Link>} />,
    inspect: <PageHeading title="Inspect" description="Choose a store, mark each checklist item, then submit. Failed items become one ticket for the store owner." />,
    stores: <PageHeading title="Stores" description="Every registered store, its operating status and inspection history." />,
  };

  return <Workspace role={viewer.role} name={viewer.full_name} demo={isDemoEmail(viewer.email)} registered={params.registered === "1"} summary={summary} view={view} nav={nav} heading={headings[view]} bellCount={notifications.length} bell={notifications.length > 0 ? <InspectorNotifications notifications={notifications} /> : undefined}>
    {view === "today" && <>
      <section id="overdue-issues" className="scroll-mt-24"><OverdueIssues entries={overdue} /></section>
      <section id="evidence-review" className="scroll-mt-24"><EvidenceReviewQueue entries={queue} photoUrls={photoUrls} /></section>
      <section><FollowUpInspections followUps={followUps} /></section>
    </>}
    {view === "inspect" && <section id="start-inspection" className="scroll-mt-24"><InspectionChecklist stores={stores} inProgress={inProgress} inspectorName={viewer.full_name} /></section>}
    {view === "stores" && <>
      <section><StoreOperatingStatus activeStores={activeStores} suspensions={suspensions} /></section>
      <section id="store-history" className="scroll-mt-24"><StoreDirectory stores={stores} /></section>
      <section><RegisterStoreForm /></section>
    </>}
  </Workspace>;
}
