import { describe, expect, it } from "vitest";
import { countTicketsByStatus, filterStores, filterTickets, matchesQuery, storeMatchesStatus, ticketHasOverdueItem } from "@/lib/filters";
import type { FlaggedItem } from "@/lib/evidence";

const stores = [
  { id: "1", name: "Corner Cafe", address: "12 Main St, Springfield", license_number: "FB-10234", operating_status: "active", linked: true },
  { id: "2", name: "Harbor Street Bakery", address: null, license_number: "FB-20001", operating_status: "suspended", linked: true },
  { id: "3", name: "Night Market Deli", address: "4 Elm Rd", license_number: "SP-ABC123", operating_status: "active", linked: false },
];

const item = (over: Partial<FlaggedItem> = {}): FlaggedItem => ({ item: "Handwashing station stocked", comment: "No soap", remediation_deadline: "2026-12-10", photo_path: null, ...over });
const tickets = [
  { id: "a", status: "open", storeName: "Corner Cafe", flagged_items: [item(), item({ item: "Fridge below 5°C", comment: "Reads 9°C", status: "overdue" })] },
  { id: "b", status: "open", storeName: "Harbor Street Bakery", flagged_items: [item({ item: "Food labels", comment: "Missing dates", status: "pending_inspector_review" })] },
  { id: "c", status: "resolved", storeName: "Corner Cafe", flagged_items: [item({ status: "resolved" })] },
];
const ids = (list: { id: string }[]) => list.map((entry) => entry.id);

describe("matchesQuery", () => {
  it("matches everything for an empty or blank query", () => {
    expect(matchesQuery(["Corner Cafe"], "")).toBe(true);
    expect(matchesQuery(["Corner Cafe"], "   ")).toBe(true);
  });

  it("ignores case, and spaces or dashes in licence numbers", () => {
    expect(matchesQuery(["FB-10234"], "fb 10234")).toBe(true);
    expect(matchesQuery(["FB-10234"], "fb10234")).toBe(true);
    expect(matchesQuery(["Corner Cafe"], "CORNER")).toBe(true);
  });

  it("requires every word, each in any field", () => {
    expect(matchesQuery(["Corner Cafe", "12 Main St"], "corner main")).toBe(true);
    expect(matchesQuery(["Corner Cafe", "12 Main St"], "corner elm")).toBe(false);
  });

  it("skips empty fields", () => {
    expect(matchesQuery(["Harbor", null, undefined], "harbor")).toBe(true);
    expect(matchesQuery([null], "x")).toBe(false);
  });
});

describe("filterStores", () => {
  it("searches by name, licence number and address", () => {
    expect(ids(filterStores(stores, "bakery"))).toEqual(["2"]);
    expect(ids(filterStores(stores, "fb-1023"))).toEqual(["1"]);
    expect(ids(filterStores(stores, "elm"))).toEqual(["3"]);
    expect(ids(filterStores(stores, "zzz"))).toEqual([]);
  });

  it("filters by status: active, suspended or not linked", () => {
    expect(ids(filterStores(stores, "", "all"))).toEqual(["1", "2", "3"]);
    expect(ids(filterStores(stores, "", "active"))).toEqual(["1"]);
    expect(ids(filterStores(stores, "", "suspended"))).toEqual(["2"]);
    expect(ids(filterStores(stores, "", "unlinked"))).toEqual(["3"]);
  });

  it("combines search and status", () => {
    expect(ids(filterStores(stores, "fb", "suspended"))).toEqual(["2"]);
    expect(ids(filterStores(stores, "corner", "suspended"))).toEqual([]);
  });

  it("treats an owner's stores (no linked flag) as linked", () => {
    expect(storeMatchesStatus({ name: "x", address: null }, "active")).toBe(true);
    expect(storeMatchesStatus({ name: "x", address: null }, "unlinked")).toBe(false);
  });
});

describe("filterTickets", () => {
  it("searches by store name, flagged item and inspector comment", () => {
    expect(ids(filterTickets(tickets, "harbor"))).toEqual(["b"]);
    expect(ids(filterTickets(tickets, "fridge"))).toEqual(["a"]);
    expect(ids(filterTickets(tickets, "missing dates"))).toEqual(["b"]);
    expect(ids(filterTickets(tickets, "soap"))).toEqual(["a", "c"]);
  });

  it("filters open, overdue only and resolved tickets", () => {
    expect(ids(filterTickets(tickets, "", "open"))).toEqual(["a", "b"]);
    expect(ids(filterTickets(tickets, "", "overdue"))).toEqual(["a"]);
    expect(ids(filterTickets(tickets, "", "resolved"))).toEqual(["c"]);
  });

  it("counts tickets for each filter", () => {
    expect(countTicketsByStatus(tickets)).toEqual({ all: 3, open: 2, overdue: 1, resolved: 1 });
  });

  it("knows whether a ticket has an overdue item", () => {
    expect(ticketHasOverdueItem(tickets[0])).toBe(true);
    expect(ticketHasOverdueItem(tickets[1])).toBe(false);
  });
});
