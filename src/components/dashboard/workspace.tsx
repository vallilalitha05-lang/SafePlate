import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CheckCircle2, History, MapPin } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppRole } from "@/lib/auth";
import type { FlaggedItem } from "@/lib/evidence";
import { compareByDeadline, formatDeadline, needsAction } from "@/lib/deadlines";
import { SummaryCards, type SummaryCard } from "@/components/dashboard/summary-cards";
import { DeadlineBadge } from "@/components/dashboard/deadline-badge";
import { OwnerNotifications } from "@/components/dashboard/owner-notifications";
import { SuspensionBanner } from "@/components/dashboard/suspension-banner";
import { AppShell, type NavItem } from "@/components/dashboard/app-shell";
import type { ActiveSuspension } from "@/lib/suspensions";
import { storeNameOf, type StoreRelation } from "@/lib/stores";
import type { NotificationView } from "@/lib/notifications";
import { ItemStatusBadges } from "@/components/dashboard/item-status";
import { StoreLinkForm } from "@/components/dashboard/store-link-form";
import { TicketList } from "@/components/dashboard/ticket-list";

export type OwnerView = "today" | "tickets" | "stores";
export const OWNER_VIEWS: readonly OwnerView[] = ["today", "tickets", "stores"];

/** "Dec 12" for a YYYY-MM-DD deadline, read as a calendar date. */
function shortDate(deadline: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${deadline}T00:00:00Z`));
}

type LinkedStore = { id: string; name: string; address: string | null; license_number?: string | null; operating_status?: string };
type RemediationTicket = {
  id: string;
  store_id?: string;
  status: string;
  flagged_items: FlaggedItem[];
  created_at: string;
  stores: StoreRelation;
};

/** The page heading inside the shell: one title and one line of context. */
export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      {eyebrow && <p className="text-sm font-medium text-primary">{eyebrow}</p>}
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
    </div>
    {action}
  </div>;
}

function RegisteredNotice({ isInspector }: { isInspector: boolean }) {
  return <p role="status" className="mt-6 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary"><CheckCircle2 className="h-4 w-4 shrink-0" />You have registered as {isInspector ? "an F&B inspector" : "a store owner"}. Your account is ready.</p>;
}

/**
 * Both workspaces. Inspectors pass their page's sections as children with
 * their own nav; store owners get Today, Tickets and Stores views built here.
 */
export function Workspace({ role, name, stores = [], tickets = [], notifications = [], suspensions = [], photoUrls = {}, registered = false, selectedStoreId, summary = [], demo = false, view = "today", nav, bell, bellCount, heading, children }: { role: AppRole; name: string | null; stores?: LinkedStore[]; tickets?: RemediationTicket[]; notifications?: NotificationView[]; suspensions?: ActiveSuspension[]; photoUrls?: Record<string, string>; registered?: boolean; selectedStoreId?: string; summary?: SummaryCard[]; demo?: boolean; view?: string; nav?: NavItem[]; bell?: ReactNode; bellCount?: number; heading?: ReactNode; children?: ReactNode }) {
  const isInspector = role === "inspector";

  if (isInspector) {
    return <AppShell role={role} name={name} demo={demo} nav={nav ?? []} active={view} bell={bell} bellCount={bellCount ?? 0}>
      {heading}
      {registered && <RegisteredNotice isInspector />}
      {view === "today" && summary.length > 0 && <SummaryCards cards={summary} />}
      <div className="mt-6 space-y-6">{children}</div>
    </AppShell>;
  }

  const priorities = tickets
    .filter((ticket) => ticket.status === "open")
    .flatMap((ticket) => ticket.flagged_items.filter(needsAction).map((item) => ({ ticketId: ticket.id, store: storeNameOf(ticket.stores), item })))
    .sort((a, b) => compareByDeadline(a.item, b.item));
  const nextDeadline = priorities.find(({ item }) => item.remediation_deadline)?.item.remediation_deadline ?? null;
  const openTickets = tickets.filter((ticket) => ticket.status === "open").length;
  const suspendedCount = stores.filter((store) => store.operating_status === "suspended").length;
  const storeQuery = selectedStoreId ? `&store=${selectedStoreId}` : "";
  const ownerSummary: SummaryCard[] = [
    { title: "Issues to fix", value: String(priorities.length), detail: priorities.length === 0 ? "Nothing is waiting for a fix." : "Flagged items still waiting for your evidence.", href: priorities.length > 0 ? "#fix-priorities" : `/owner?view=tickets${storeQuery}`, linkLabel: priorities.length > 0 ? "See fix priorities" : "See your tickets" },
    { title: "Next deadline", value: nextDeadline ? shortDate(nextDeadline) : "None", detail: nextDeadline ? `Fix by ${formatDeadline(nextDeadline)}.` : "No open issue has a deadline.", href: priorities.length > 0 ? "#fix-priorities" : `/owner?view=tickets${storeQuery}`, linkLabel: priorities.length > 0 ? "See what is due" : "See your tickets" },
    { title: "Linked stores", value: String(stores.length), detail: suspendedCount > 0 ? `${suspendedCount} suspended. Open a store's inspection history from Stores.` : "Open a store's inspection history from Stores.", href: "/owner?view=stores", linkLabel: "See your stores" },
  ];
  const ownerNav: NavItem[] = [
    { key: "today", label: "Today", href: `/owner${selectedStoreId ? `?store=${selectedStoreId}` : ""}`, count: priorities.length, urgent: priorities.length > 0 },
    { key: "tickets", label: "Tickets", href: `/owner?view=tickets${storeQuery}`, count: openTickets },
    { key: "stores", label: "Stores", href: "/owner?view=stores", count: suspendedCount, urgent: suspendedCount > 0 },
  ];
  const storeSwitcher = stores.length > 1 && view !== "stores"
    ? <nav aria-label="Choose a store" className="flex items-center gap-1.5 overflow-x-auto"><span className="mr-1 shrink-0 text-sm text-muted-foreground">Viewing:</span>
        <Link href={`/owner${view === "today" ? "" : `?view=${view}`}`} aria-current={!selectedStoreId ? "page" : undefined} className={`shrink-0 rounded-full border px-3 py-1 text-sm transition-colors ${!selectedStoreId ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>All stores</Link>
        {stores.map((store) => <Link key={store.id} href={`/owner?${view === "today" ? "" : `view=${view}&`}store=${store.id}`} aria-current={selectedStoreId === store.id ? "page" : undefined} className={`shrink-0 rounded-full border px-3 py-1 text-sm transition-colors ${selectedStoreId === store.id ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>{store.name}</Link>)}
      </nav>
    : <span className="text-sm text-muted-foreground">{view === "stores" ? "Your stores" : stores[0]?.name ?? ""}</span>;
  const bellContent = notifications.length > 0 ? <OwnerNotifications notifications={notifications} /> : undefined;

  return <AppShell role={role} name={name} demo={demo} nav={ownerNav} active={view} bellCount={notifications.length} bell={bellContent} toolbar={storeSwitcher}>
    {view === "today" && <>
      <PageHeading eyebrow={`Welcome back${name ? `, ${name}` : ""}`} title="Today" description={priorities.length === 0 ? "Nothing needs your attention. New findings from inspections will appear here." : `${priorities.length} issue${priorities.length === 1 ? " needs" : "s need"} a fix. Upload evidence before each deadline.`} />
      {registered && <RegisteredNotice isInspector={false} />}
      {suspensions.length > 0 && <div className="mt-6"><SuspensionBanner suspensions={suspensions} /></div>}
      <SummaryCards cards={ownerSummary} />
      <Card id="fix-priorities" className="mt-6 scroll-mt-24 overflow-hidden">
        <CardHeader className="flex-row items-center justify-between space-y-0 border-b py-4"><div><CardTitle>Fix priorities</CardTitle><CardDescription className="mt-1">Soonest remediation deadline first.</CardDescription></div><Link href={`/owner?view=tickets${storeQuery}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">All tickets</Link></CardHeader>
        {priorities.length === 0
          ? <p className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" />You&apos;re all caught up. No issue is waiting for evidence.</p>
          : <ol className="divide-y">{priorities.map(({ ticketId, store, item }) => {
              const overdue = item.status === "overdue";
              return <li key={`${ticketId}-${item.item}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${overdue ? "bg-destructive" : "bg-amber-500"}`} />
                <div className="min-w-0 flex-1 basis-60"><p className="font-medium">{item.item}</p><p className="truncate text-sm text-muted-foreground">{store}{item.comment ? ` · ${item.comment}` : ""}</p>{item.status === "re_inspection_required" && <ItemStatusBadges item={item} />}</div>
                <DeadlineBadge deadline={item.remediation_deadline} />
                <Link href={`/owner/tickets/${ticketId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">{item.status === "re_inspection_required" ? "View follow-up" : "Upload evidence"}<ArrowRight className="h-4 w-4" /></Link>
              </li>;
            })}</ol>}
      </Card>
    </>}

    {view === "tickets" && <>
      <PageHeading title="Tickets" description="Every remediation ticket issued for your stores, with each flagged item and its review." />
      <div className="mt-6"><TicketList tickets={tickets} photoUrls={photoUrls} emptyMessage={selectedStoreId ? `No remediation tickets have been issued for ${stores.find((store) => store.id === selectedStoreId)?.name ?? "this store"}.` : "No remediation tickets have been issued for your stores."} /></div>
    </>}

    {view === "stores" && <>
      <PageHeading title="Stores" description="Only stores linked to your account are visible here and in future inspection views." />
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div id="linked-stores" className="scroll-mt-24 space-y-3">
          {stores.length === 0
            ? <div className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">No stores are linked yet. Link your first store to start managing its inspection data.</div>
            : stores.map((store) => <Card key={store.id} className="p-4">
                <p className="flex items-center gap-2 font-medium">{store.name}{store.operating_status === "suspended" && <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-white">Suspended</span>}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {store.license_number && <span className="flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" />Licence {store.license_number}</span>}
                  {store.address && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{store.address}</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium">
                  <Link href={`/owner/stores/${store.id}`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"><History className="h-4 w-4" />Inspection history</Link>
                  <Link href={`/owner?view=tickets&store=${store.id}`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">Tickets<ArrowRight className="h-4 w-4" /></Link>
                </div>
              </Card>)}
        </div>
        <Card className="h-fit"><CardHeader><CardTitle>Link a store</CardTitle><CardDescription>Enter the licence number from your food business licence to link that store to your account. Other store owners cannot see it.</CardDescription></CardHeader><CardContent><StoreLinkForm /></CardContent></Card>
      </div>
    </>}
    {children}
  </AppShell>;
}
