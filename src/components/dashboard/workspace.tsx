import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgeCheck, CheckCircle2, History, ListOrdered, Building2, ClipboardCheck, ImageIcon, ImageOff, LogOut, MapPin, Store, TicketCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppRole } from "@/lib/auth";
import type { FlaggedItem } from "@/lib/evidence";
import { compareByDeadline, formatDeadline, needsAction, settledLabel, sortByDeadline } from "@/lib/deadlines";
import { SummaryCards, type SummaryCard } from "@/components/dashboard/summary-cards";
import { DeadlineBadge } from "@/components/dashboard/deadline-badge";
import { OwnerNotifications } from "@/components/dashboard/owner-notifications";
import { SuspensionBanner } from "@/components/dashboard/suspension-banner";
import type { ActiveSuspension } from "@/lib/suspensions";
import { storeNameOf, type StoreRelation } from "@/lib/stores";
import type { NotificationView } from "@/lib/notifications";
import { ItemStatusBadges, ReviewOutcome } from "@/components/dashboard/item-status";
import { createClient } from "@/lib/supabase/server";
import { StoreLinkForm } from "@/components/dashboard/store-link-form";
import { LocalDateTime } from "@/components/ui/local-date-time";

/** "Dec 12" for a YYYY-MM-DD deadline, read as a calendar date. */
function shortDate(deadline: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${deadline}T00:00:00Z`));
}

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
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

export function Workspace({ role, name, stores = [], tickets = [], notifications = [], suspensions = [], photoUrls = {}, registered = false, selectedStoreId, summary = [], demo = false, children }: { role: AppRole; name: string | null; stores?: LinkedStore[]; tickets?: RemediationTicket[]; notifications?: NotificationView[]; suspensions?: ActiveSuspension[]; photoUrls?: Record<string, string>; registered?: boolean; selectedStoreId?: string; summary?: SummaryCard[]; demo?: boolean; children?: ReactNode }) {
  const isInspector = role === "inspector";
  const priorities = tickets
    .filter((ticket) => ticket.status === "open")
    .flatMap((ticket) => ticket.flagged_items.filter(needsAction).map((item) => ({ ticketId: ticket.id, store: storeNameOf(ticket.stores), item })))
    .sort((a, b) => compareByDeadline(a.item, b.item));
  const nextDeadline = priorities.find(({ item }) => item.remediation_deadline)?.item.remediation_deadline ?? null;
  const ownerSummary: SummaryCard[] = [
    { title: "Issues to fix", value: String(priorities.length), detail: priorities.length === 0 ? "Nothing is waiting for a fix." : "Flagged items still waiting for your evidence.", href: priorities.length > 0 ? "#fix-priorities" : "#remediation-tickets", linkLabel: priorities.length > 0 ? "See fix priorities" : "See your tickets" },
    { title: "Next deadline", value: nextDeadline ? shortDate(nextDeadline) : "None", detail: nextDeadline ? `Fix by ${formatDeadline(nextDeadline)}.` : "No open issue has a deadline.", href: priorities.length > 0 ? "#fix-priorities" : "#remediation-tickets", linkLabel: priorities.length > 0 ? "See what is due" : "See your tickets" },
    { title: "Linked stores", value: String(stores.length), detail: "Open a store's inspection history from its card.", href: "#linked-stores", linkLabel: "See your stores" },
  ];
  const Icon = isInspector ? ClipboardCheck : Store;
  const title = isInspector ? "Inspector workspace" : "Store owner workspace";
  const description = isInspector ? "Run inspections, review evidence store owners submit, and decide whether flagged issues are resolved." : "Follow your store's inspections and prepare evidence for resolved findings.";

  return <main className="min-h-screen bg-muted/40">
    <header className="border-b bg-background"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4"><div className="flex items-center gap-3"><div className="rounded-lg bg-primary p-2 text-primary-foreground"><Icon className="h-5 w-5" /></div><span className="font-semibold">SafePlate</span><Badge>{isInspector ? "Inspector" : "Store owner"}</Badge>{demo && <span title="A shared demo account: anyone using the demo sees and changes the same data." className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Demo account</span>}</div><form action={signOut}><Button variant="ghost" size="sm"><LogOut className="h-4 w-4" />Sign out</Button></form></div></header>
    <section className="mx-auto max-w-6xl px-6 py-12">
      <p className="text-sm font-medium text-primary">Welcome back{name ? `, ${name}` : ""}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">{description}</p>
      {registered && <p role="status" className="mt-6 flex items-center gap-2 rounded-md border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary"><CheckCircle2 className="h-4 w-4 shrink-0" />You have registered as {isInspector ? "an F&B inspector" : "a store owner"}. Your account is ready.</p>}
      <SummaryCards cards={isInspector ? summary : ownerSummary} />
      {children}
      {!isInspector && <div className="mt-8 space-y-5">
        {stores.length > 1 && <nav aria-label="Choose a store" className="flex flex-wrap items-center gap-2 rounded-lg border bg-background p-3"><span className="mr-1 text-sm font-medium text-muted-foreground">Viewing:</span><Link href="/owner" aria-current={!selectedStoreId ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm ${!selectedStoreId ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>All stores</Link>{stores.map((store) => <Link key={store.id} href={`/owner?store=${store.id}`} aria-current={selectedStoreId === store.id ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm ${selectedStoreId === store.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{store.name}</Link>)}</nav>}
        <SuspensionBanner suspensions={suspensions} />
        <OwnerNotifications notifications={notifications} />
        {priorities.length > 0 && <Card id="fix-priorities" className="scroll-mt-6"><CardHeader><CardTitle className="flex items-center gap-2"><ListOrdered className="h-5 w-5 text-primary" />Fix priorities</CardTitle><CardDescription>Every issue still waiting for a fix, soonest remediation deadline first. Fix these before their deadlines to avoid penalties.</CardDescription></CardHeader><CardContent><ol className="space-y-3">{priorities.map(({ ticketId, store, item }, index) => <li key={`${ticketId}-${item.item}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3"><div className="flex min-w-0 items-start gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{index + 1}</span><div className="min-w-0"><p className="font-medium">{item.item}</p><p className="text-sm text-muted-foreground">{store}</p>{item.status === "re_inspection_required" && <ItemStatusBadges item={item} />}<DeadlineBadge className="mt-2" deadline={item.remediation_deadline} /></div></div><Link href={`/owner/tickets/${ticketId}`} className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline">{item.status === "re_inspection_required" ? "View follow-up" : "Upload evidence"}<ArrowRight className="h-4 w-4" /></Link></li>)}</ol></CardContent></Card>}
        <Card id="remediation-tickets" className="scroll-mt-6"><CardHeader><CardTitle className="flex items-center gap-2"><TicketCheck className="h-5 w-5 text-primary" />Remediation tickets</CardTitle><CardDescription>New tickets are delivered here automatically when an inspection identifies failed items.</CardDescription></CardHeader><CardContent>{tickets.length === 0 ? <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-sm text-muted-foreground">{selectedStoreId ? `No remediation tickets have been issued for ${stores.find((store) => store.id === selectedStoreId)?.name ?? "this store"}.` : "No remediation tickets have been issued for your stores."}</div> : <ul className="space-y-3">{tickets.map((ticket) => <li key={ticket.id} className="rounded-lg border bg-background p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{storeNameOf(ticket.stores)}</p><Badge>{ticket.status}</Badge></div><p className="mt-1 text-sm text-muted-foreground">Issued <LocalDateTime value={ticket.created_at} dateOnly /></p><ul className="mt-4 space-y-3">{sortByDeadline(ticket.flagged_items).map((item) => <li key={item.item} className="rounded-md bg-muted/60 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><p className="font-medium">{item.item}</p>{item.status && <ItemStatusBadges item={item} />}</div><p className="mt-1 text-sm text-muted-foreground">{item.comment}</p><DeadlineBadge className="mt-2" deadline={item.remediation_deadline} settled={settledLabel(item)} /><ReviewOutcome item={item} />{item.photo_path && photoUrls[item.photo_path] && <a className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline" href={photoUrls[item.photo_path]} target="_blank" rel="noreferrer"><ImageIcon className="h-4 w-4" />View inspection photo</a>}{!item.photo_path && <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted-foreground"><ImageOff className="h-4 w-4" />No photo attached</p>}</li>)}</ul>{ticket.status === "open" && <Link href={`/owner/tickets/${ticket.id}`} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline">Upload evidence of fixes<ArrowRight className="h-4 w-4" /></Link>}</li>)}</ul>}</CardContent></Card>
        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]"><Card id="linked-stores" className="scroll-mt-6"><CardHeader><CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" />Linked stores</CardTitle><CardDescription>Only stores linked to your account are visible here and in future inspection views.</CardDescription></CardHeader><CardContent>{stores.length === 0 ? <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-sm text-muted-foreground">No stores are linked yet. Link your first store to start managing its inspection data.</div> : <ul className="space-y-3">{stores.map((store) => <li key={store.id} className={`rounded-lg border bg-background p-4 ${selectedStoreId === store.id ? "border-primary ring-1 ring-primary" : ""}`}><p className="flex items-center gap-2 font-medium">{store.name}{store.operating_status === "suspended" && <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-white">Suspended</span>}</p>{store.license_number && <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><BadgeCheck className="h-3.5 w-3.5" />Licence {store.license_number}</p>}{store.address && <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{store.address}</p>}<Link href={`/owner/stores/${store.id}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"><History className="h-4 w-4" />Inspection history<ArrowRight className="h-4 w-4" /></Link></li>)}</ul>}</CardContent></Card><Card><CardHeader><CardTitle>Link a store</CardTitle><CardDescription>Enter the licence number from your food business licence to link that store to your account. Other store owners cannot see it.</CardDescription></CardHeader><CardContent><StoreLinkForm /></CardContent></Card></div>
      </div>}
    </section>
  </main>;
}
