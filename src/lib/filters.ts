import type { FlaggedItem } from "@/lib/evidence";

// Search and filters for the store directory, the inspector's store picker
// and the owner's ticket list. Everything runs in the browser over lists the
// page has already loaded (and RLS has already limited), so no extra queries.

/** Lower-case, collapse whitespace, and ignore dashes/spaces so "fb 10234" finds "FB-10234". */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, "");
}

/** True when every word of the query appears in at least one of the fields. An empty query matches everything. */
export function matchesQuery(fields: (string | null | undefined)[], query: string): boolean {
  const words = query.trim().split(/\s+/).filter(Boolean).map(normalize);
  if (words.length === 0) return true;
  const haystack = fields.filter((field): field is string => Boolean(field)).map(normalize);
  return words.every((word) => haystack.some((field) => field.includes(word)));
}

export type StoreStatusFilter = "all" | "active" | "suspended" | "unlinked";

export type FilterableStore = {
  name: string;
  address: string | null;
  license_number?: string | null;
  operating_status?: string;
  linked?: boolean;
};

export function storeMatchesStatus(store: FilterableStore, status: StoreStatusFilter): boolean {
  switch (status) {
    case "active": return store.linked !== false && store.operating_status !== "suspended";
    case "suspended": return store.operating_status === "suspended";
    case "unlinked": return store.linked === false;
    default: return true;
  }
}

/** Stores whose name, licence number or address match the query, with the chosen status. */
export function filterStores<T extends FilterableStore>(stores: T[], query: string, status: StoreStatusFilter = "all"): T[] {
  return stores.filter((store) => storeMatchesStatus(store, status) && matchesQuery([store.name, store.license_number, store.address], query));
}

export type TicketStatusFilter = "all" | "open" | "overdue" | "resolved";

export type FilterableTicket = { status: string; flagged_items: FlaggedItem[]; storeName: string };

export function ticketHasOverdueItem(ticket: Pick<FilterableTicket, "flagged_items">): boolean {
  return ticket.flagged_items.some((item) => item.status === "overdue");
}

export function ticketMatchesStatus(ticket: FilterableTicket, status: TicketStatusFilter): boolean {
  switch (status) {
    case "open": return ticket.status === "open";
    case "resolved": return ticket.status === "resolved";
    case "overdue": return ticket.status === "open" && ticketHasOverdueItem(ticket);
    default: return true;
  }
}

/** Tickets whose store name, flagged items or inspector comments match the query, with the chosen status. */
export function filterTickets<T extends FilterableTicket>(tickets: T[], query: string, status: TicketStatusFilter = "all"): T[] {
  return tickets.filter((ticket) => ticketMatchesStatus(ticket, status) && matchesQuery(
    [ticket.storeName, ...ticket.flagged_items.flatMap((item) => [item.item, item.comment])],
    query,
  ));
}

/** How many tickets each status filter would show, for the filter buttons. */
export function countTicketsByStatus(tickets: FilterableTicket[]): Record<TicketStatusFilter, number> {
  return {
    all: tickets.length,
    open: tickets.filter((ticket) => ticketMatchesStatus(ticket, "open")).length,
    overdue: tickets.filter((ticket) => ticketMatchesStatus(ticket, "overdue")).length,
    resolved: tickets.filter((ticket) => ticketMatchesStatus(ticket, "resolved")).length,
  };
}
