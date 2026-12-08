"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ImageIcon, ImageOff, TicketCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalDateTime } from "@/components/ui/local-date-time";
import { DeadlineBadge } from "@/components/dashboard/deadline-badge";
import { ItemStatusBadges, ReviewOutcome } from "@/components/dashboard/item-status";
import { ListFilters, NoMatches } from "@/components/dashboard/list-filters";
import { settledLabel, sortByDeadline } from "@/lib/deadlines";
import type { FlaggedItem } from "@/lib/evidence";
import { countTicketsByStatus, filterTickets, ticketHasOverdueItem, type TicketStatusFilter } from "@/lib/filters";
import { storeNameOf, type StoreRelation } from "@/lib/stores";

export type ListedTicket = {
  id: string;
  status: string;
  flagged_items: FlaggedItem[];
  created_at: string;
  stores: StoreRelation;
};

/** The owner's remediation tickets, with search and status filters. */
export function TicketList({ tickets, photoUrls, emptyMessage }: { tickets: ListedTicket[]; photoUrls: Record<string, string>; emptyMessage: string }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<TicketStatusFilter>("all");
  const withNames = tickets.map((ticket) => ({ ...ticket, storeName: storeNameOf(ticket.stores) }));
  const shown = filterTickets(withNames, query, status);
  const counts = countTicketsByStatus(withNames);
  const clear = () => { setQuery(""); setStatus("all"); };

  return <Card id="remediation-tickets" className="scroll-mt-6">
    <CardHeader><CardTitle className="flex items-center gap-2"><TicketCheck className="h-5 w-5 text-primary" />Remediation tickets</CardTitle><CardDescription>New tickets are delivered here automatically when an inspection identifies failed items.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {tickets.length === 0
        ? <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-sm text-muted-foreground">{emptyMessage}</div>
        : <>
          <ListFilters id="tickets" query={query} onQueryChange={setQuery} searchLabel="Search tickets" placeholder="Search by store, issue or inspector comment" statusLabel="Filter tickets by status"
            options={[
              { value: "all", label: "All", count: counts.all },
              { value: "open", label: "Open", count: counts.open },
              { value: "overdue", label: "Overdue only", count: counts.overdue },
              { value: "resolved", label: "Resolved", count: counts.resolved },
            ]}
            value={status} onValueChange={setStatus} shown={shown.length} total={tickets.length} noun={["ticket", "tickets"]} />
          {shown.length === 0
            ? <NoMatches what="tickets" onClear={clear} />
            : <ul className="space-y-3">{shown.map((ticket) => <li key={ticket.id} className="rounded-lg border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{ticket.storeName}</p><span className="flex gap-2">{ticket.status === "open" && ticketHasOverdueItem(ticket) && <Badge variant="destructive">Overdue</Badge>}<Badge>{ticket.status}</Badge></span></div>
                <p className="mt-1 text-sm text-muted-foreground">Issued <LocalDateTime value={ticket.created_at} dateOnly /></p>
                <ul className="mt-4 space-y-3">{sortByDeadline(ticket.flagged_items).map((item) => <li key={item.item} className="rounded-md bg-muted/60 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-medium">{item.item}</p>{item.status && <ItemStatusBadges item={item} />}</div>
                  <p className="mt-1 text-sm text-muted-foreground">{item.comment}</p>
                  <DeadlineBadge className="mt-2" deadline={item.remediation_deadline} settled={settledLabel(item)} />
                  <ReviewOutcome item={item} />
                  {item.photo_path && photoUrls[item.photo_path] && <a className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline" href={photoUrls[item.photo_path]} target="_blank" rel="noreferrer"><ImageIcon className="h-4 w-4" />View inspection photo</a>}
                  {!item.photo_path && <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted-foreground"><ImageOff className="h-4 w-4" />No photo attached</p>}
                </li>)}</ul>
                {ticket.status === "open" && <Link href={`/owner/tickets/${ticket.id}`} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline">Upload evidence of fixes<ArrowRight className="h-4 w-4" /></Link>}
              </li>)}</ul>}
        </>}
    </CardContent>
  </Card>;
}
