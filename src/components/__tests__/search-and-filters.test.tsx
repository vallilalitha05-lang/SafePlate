// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StoreDirectory } from "@/components/dashboard/store-directory";
import { TicketList, type ListedTicket } from "@/components/dashboard/ticket-list";
import { InspectionChecklist } from "@/components/dashboard/inspection-checklist";
import type { FlaggedItem } from "@/lib/evidence";
import { resetMocks } from "@/test/supabase-mock";

vi.mock("next/navigation", async () => (await import("@/test/supabase-mock")).navigationModule);
vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);

beforeEach(() => resetMocks());

const stores = [
  { id: "1", name: "Corner Cafe", address: "12 Main St", license_number: "FB-10234", operating_status: "active", linked: true },
  { id: "2", name: "Harbor Street Bakery", address: null, license_number: "FB-20001", operating_status: "suspended", linked: true },
  { id: "3", name: "Night Market Deli", address: "4 Elm Rd", license_number: "SP-ABC123", operating_status: "active", linked: false },
];
const storeLinks = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("Store directory search and filters", () => {
  it("lists every store with counts for each status", () => {
    render(<StoreDirectory stores={stores} />);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "All (3)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Suspended (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not linked (1)" })).toBeInTheDocument();
    expect(screen.getByText("3 stores")).toBeInTheDocument();
  });

  it("finds a store by licence number typed with a space", async () => {
    const user = userEvent.setup(); render(<StoreDirectory stores={stores} />);
    await user.type(screen.getByLabelText("Search stores"), "fb 10234");
    expect(storeLinks()).toEqual([expect.stringContaining("Corner Cafe")]);
    expect(screen.getByText("Showing 1 of 3 stores")).toBeInTheDocument();
  });

  it("shows only suspended stores, then clears the filters from the empty state", async () => {
    const user = userEvent.setup(); render(<StoreDirectory stores={stores} />);
    await user.click(screen.getByRole("button", { name: "Suspended (1)" }));
    expect(storeLinks()).toEqual([expect.stringContaining("Harbor Street Bakery")]);
    await user.type(screen.getByLabelText("Search stores"), "corner");
    expect(screen.getByText(/No stores match your search and filters/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.getByLabelText("Search stores")).toHaveValue("");
  });
});

describe("Owner ticket list search and filters", () => {
  const item = (over: Partial<FlaggedItem> = {}): FlaggedItem => ({ item: "Handwashing station stocked", comment: "No soap", remediation_deadline: "2099-12-10", photo_path: null, ...over });
  const tickets: ListedTicket[] = [
    { id: "a", status: "open", created_at: "2026-12-01T15:00:00Z", stores: { name: "Corner Cafe" }, flagged_items: [item(), item({ item: "Fridge below 5°C", comment: "Reads 9°C", status: "overdue", remediation_deadline: "2026-12-01" })] },
    { id: "b", status: "open", created_at: "2026-12-02T15:00:00Z", stores: { name: "Harbor Street Bakery" }, flagged_items: [item({ item: "Food labels", comment: "Missing dates" })] },
    { id: "c", status: "resolved", created_at: "2026-11-01T15:00:00Z", stores: { name: "Corner Cafe" }, flagged_items: [item({ status: "resolved" })] },
  ];

  it("shows counts and an Overdue badge on tickets with overdue items", () => {
    render(<TicketList tickets={tickets} photoUrls={{}} emptyMessage="none" />);
    expect(screen.getByRole("button", { name: "Overdue only (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolved (1)" })).toBeInTheDocument();
    expect(screen.getAllByText("Overdue").length).toBeGreaterThan(0);
  });

  it("shows only overdue tickets", async () => {
    const user = userEvent.setup(); render(<TicketList tickets={tickets} photoUrls={{}} emptyMessage="none" />);
    await user.click(screen.getByRole("button", { name: "Overdue only (1)" }));
    expect(screen.getByText("Fridge below 5°C")).toBeInTheDocument();
    expect(screen.queryByText("Food labels")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 3 tickets")).toBeInTheDocument();
  });

  it("searches by issue or inspector comment", async () => {
    const user = userEvent.setup(); render(<TicketList tickets={tickets} photoUrls={{}} emptyMessage="none" />);
    await user.type(screen.getByLabelText("Search tickets"), "missing dates");
    expect(screen.getByText("Food labels")).toBeInTheDocument();
    expect(screen.queryByText("Fridge below 5°C")).not.toBeInTheDocument();
  });

  it("shows the empty message when there are no tickets at all", () => {
    render(<TicketList tickets={[]} photoUrls={{}} emptyMessage="No remediation tickets have been issued for your stores." />);
    expect(screen.getByText("No remediation tickets have been issued for your stores.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Search tickets")).not.toBeInTheDocument();
  });
});

describe("Inspection store picker search", () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, name: `Store ${String.fromCharCode(65 + i)}`, address: null, license_number: `FB-${1000 + i}`, linked: true }));

  it("has no search box for a handful of stores", () => {
    render(<InspectionChecklist stores={many.slice(0, 5)} />);
    expect(screen.queryByLabelText("Search stores to inspect")).not.toBeInTheDocument();
  });

  it("narrows a longer store list by licence number", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={many} />);
    await user.type(screen.getByLabelText("Search stores to inspect"), "1003");
    expect(screen.getByRole("button", { name: /Store D/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Store A/ })).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 7 stores")).toBeInTheDocument();
  });
});
