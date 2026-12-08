// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DeadlineBadge } from "@/components/dashboard/deadline-badge";
import { OverdueNotice } from "@/components/dashboard/overdue-notice";
import { ItemStatusBadges, ReviewOutcome } from "@/components/dashboard/item-status";
import { EvidenceReviewQueue } from "@/components/dashboard/evidence-review-queue";
import { FollowUpInspections } from "@/components/dashboard/follow-up-inspections";
import { OverdueIssues } from "@/components/dashboard/overdue-issues";
import { StoreDirectory } from "@/components/dashboard/store-directory";
import { StoreHistoryView } from "@/components/dashboard/store-history";
import { StoreOperatingStatus } from "@/components/dashboard/store-operating-status";
import { SuspensionBanner } from "@/components/dashboard/suspension-banner";
import { SummaryCards } from "@/components/dashboard/summary-cards";
import { LocalDateTime } from "@/components/ui/local-date-time";
import OwnerTicketPage from "@/app/owner/tickets/[ticketId]/page";
import OwnerStoreHistoryPage from "@/app/owner/stores/[storeId]/page";
import InspectorStoreHistoryPage from "@/app/inspector/stores/[storeId]/page";
import type { FlaggedItem } from "@/lib/evidence";
import type { StoreHistory } from "@/lib/history";
import { query, resetMocks, server } from "@/test/supabase-mock";

const viewer = vi.hoisted(() => ({ role: "store_owner" as "store_owner" | "inspector" }));
vi.mock("next/navigation", async () => (await import("@/test/supabase-mock")).navigationModule);
vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);
vi.mock("@/lib/supabase/server", async () => (await import("@/test/supabase-mock")).serverModule);
vi.mock("@/lib/auth", () => ({ getViewer: async () => ({ full_name: "Test", role: viewer.role }) }));

const item = (over: Partial<FlaggedItem> = {}): FlaggedItem => ({ item: "Handwash", comment: "No soap", remediation_deadline: "2026-11-20", photo_path: null, ...over });

beforeEach(() => { resetMocks(); viewer.role = "store_owner"; });
afterEach(() => { vi.useRealTimers(); });

describe("Story 13: DeadlineBadge and OverdueNotice", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 15, 12)); });

  it("shows the deadline with a countdown in the viewer's local date", () => {
    render(<DeadlineBadge deadline="2026-11-18" />);
    expect(screen.getByText("Fri, Nov 20, 2026".replace("Fri, Nov 20", "Wed, Nov 18"))).toBeInTheDocument();
    expect(screen.getByText(/Due in 3 days/)).toBeInTheDocument();
  });

  it("marks due-today and overdue deadlines as urgent", () => {
    const { container, rerender } = render(<DeadlineBadge deadline="2026-11-15" />);
    expect(screen.getByText(/Due today/)).toBeInTheDocument();
    expect(container.querySelector("[data-urgency]")).toHaveAttribute("data-urgency", "today");
    rerender(<DeadlineBadge deadline="2026-11-13" />);
    expect(screen.getByText(/Overdue by 2 days/)).toBeInTheDocument();
  });

  it("replaces the countdown once settled", () => {
    render(<DeadlineBadge deadline="2026-11-13" settled="Resolved" />);
    expect(screen.getByText(/Resolved/)).toBeInTheDocument();
    expect(screen.queryByText(/Overdue/)).not.toBeInTheDocument();
  });

  it("OverdueNotice appears only after the deadline", () => {
    const { rerender } = render(<OverdueNotice deadline="2026-11-14" />);
    expect(screen.getByText(/The deadline has passed/)).toBeInTheDocument();
    rerender(<OverdueNotice deadline="2026-11-15" />);
    expect(screen.queryByText(/The deadline has passed/)).not.toBeInTheDocument();
  });
});

describe("Stories 12–17: ItemStatusBadges and ReviewOutcome", () => {
  it.each([
    [{}, "Awaiting evidence"],
    [{ status: "pending_inspector_review" as const }, "Pending inspector review"],
    [{ status: "resolved" as const }, "Resolved"],
    [{ status: "re_inspection_required" as const }, "Re-inspection required"],
    [{ status: "overdue" as const }, "Overdue"],
    [{ status: "open" as const, review_decision: "not_resolved" as const }, "Not resolved – resubmit"],
  ])("labels %o as %s", (over, label) => {
    render(<ItemStatusBadges item={item(over)} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("flags late evidence as resolved late", () => {
    render(<ItemStatusBadges item={item({ status: "pending_inspector_review", resolved_late: true })} />);
    expect(screen.getByText("Resolved late")).toBeInTheDocument();
  });

  it("tells the owner the inspector's decision", () => {
    const { rerender } = render(<ReviewOutcome item={item({ status: "resolved", verified_in_person: true })} />);
    expect(screen.getByText(/verified the fix in person/)).toBeInTheDocument();
    rerender(<ReviewOutcome item={item({ status: "re_inspection_required", review_comment: "Blurry", follow_up_scheduled_for: "2099-01-01T16:00:00Z" })} />);
    expect(screen.getByText(/rejected the evidence/)).toBeInTheDocument();
    expect(screen.getByText(/Blurry/)).toBeInTheDocument();
    rerender(<ReviewOutcome item={item({ status: "open", review_decision: "not_resolved", review_comment: "Clearer photo" })} />);
    expect(screen.getByText(/asked for new evidence/)).toBeInTheDocument();
  });
});

describe("Story 14: EvidenceReviewQueue", () => {
  it("shows an empty state when nothing is waiting", () => {
    render(<EvidenceReviewQueue entries={[]} photoUrls={{}} />);
    expect(screen.getByText("No evidence is waiting for your review.")).toBeInTheDocument();
  });

  it("shows the inspection photo beside the owner's evidence, the note and the decision form", () => {
    const entry = { ticketId: "t1", store: "Corner Cafe", item: item({ status: "pending_inspector_review", photo_path: "i/1.jpg", evidence_photo_path: "o/1.jpg", evidence_note: "Refilled" }) };
    render(<EvidenceReviewQueue entries={[entry]} photoUrls={{ "inspection-photos/i/1.jpg": "https://x/i.jpg", "remediation-evidence/o/1.jpg": "https://x/o.jpg" }} />);
    expect(screen.getByAltText("At inspection")).toHaveAttribute("src", "https://x/i.jpg");
    expect(screen.getByAltText("Owner's evidence")).toHaveAttribute("src", "https://x/o.jpg");
    expect(screen.getByText(/Owner's note: Refilled/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Approve fix/ })).toBeInTheDocument();
  });
});

describe("Stories 16–18: inspector lists", () => {
  it("FollowUpInspections lists scheduled visits with the reason and verify action", () => {
    const { rerender } = render(<FollowUpInspections followUps={[]} />);
    expect(screen.getByText("No follow-up inspections are scheduled.")).toBeInTheDocument();
    rerender(<FollowUpInspections followUps={[{ id: "f", ticket_id: "t", item: "Fridge", reason: "Blurry", scheduled_for: "2099-01-01T16:00:00Z", store: "Corner Cafe" }]} />);
    expect(screen.getByText(/“Blurry”/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Verified in person/ })).toBeInTheDocument();
  });

  it("OverdueIssues offers suspension, or says the store is already suspended", () => {
    const entry = { ticketId: "t", storeId: "s", store: "Corner Cafe", item: item({ status: "overdue", overdue_since: "2026-11-21" }) };
    const { rerender } = render(<OverdueIssues entries={[]} />);
    expect(screen.getByText("No issues are overdue.")).toBeInTheDocument();
    rerender(<OverdueIssues entries={[{ ...entry, storeSuspended: false }]} />);
    expect(screen.getByText("Initiate suspension of Corner Cafe")).toBeInTheDocument();
    rerender(<OverdueIssues entries={[{ ...entry, storeSuspended: true }]} />);
    expect(screen.getByText("Corner Cafe is suspended")).toBeInTheDocument();
  });

  it("StoreOperatingStatus lists suspended stores with a lift form, and offers to suspend active stores", () => {
    const { rerender } = render(<StoreOperatingStatus activeStores={[{ id: "s1", name: "Corner Cafe" }]} suspensions={[]} />);
    expect(screen.getByText("No stores are suspended.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Suspend store/ })).toBeInTheDocument();
    rerender(<StoreOperatingStatus activeStores={[]} suspensions={[{ id: "x", store_id: "s2", store: "Old Deli", reason: "Overdue", item: null, suspended_at: "2026-11-16T05:00:00Z", suspendedByViewer: true }]} />);
    expect(screen.getByText(/Overdue/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lift suspension/ })).toBeInTheDocument();
  });

  it("SuspensionBanner tells the owner their store is suspended and why", () => {
    render(<SuspensionBanner suspensions={[{ id: "x", store_id: "s", store: "Corner Cafe", reason: "Overdue issue", item: "Fridge", suspended_at: "2026-11-16T05:00:00Z", suspendedByViewer: false }]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Corner Cafe is suspended");
    expect(screen.getByRole("alert")).toHaveTextContent("Overdue issue");
  });
});

describe("Stories 20–21: StoreDirectory and StoreHistoryView", () => {
  it("StoreDirectory links every store to its history and marks suspended stores", () => {
    render(<StoreDirectory stores={[{ id: "s1", name: "Corner Cafe", address: null }, { id: "s2", name: "Old Deli", address: null, operating_status: "suspended" }]} />);
    expect(screen.getByRole("link", { name: /Corner Cafe/ })).toHaveAttribute("href", "/inspector/stores/s1");
    expect(screen.getByRole("link", { name: /Old Deli/ })).toHaveTextContent("Suspended");
  });

  const history: StoreHistory = {
    store: { id: "s", name: "Corner Cafe", address: "1 Main St", operating_status: "active", linked_at: "2026-09-01T00:00:00Z" },
    inspections: [
      { id: "2", created_at: "2026-11-10T15:00:00Z", overall_status: "fail", notes: null, inspector_name: "Diaz", conducted_by_viewer: false, ticket: null, checklist: [{ item: "Handwash", result: "fail", comment: "Empty", remediation_deadline: "2026-11-12", photo_path: null }] },
      { id: "1", created_at: "2026-09-02T15:00:00Z", overall_status: "fail", notes: null, inspector_name: "Chen", conducted_by_viewer: true, ticket: null, checklist: [{ item: "Handwash", result: "fail", comment: "No soap", remediation_deadline: "2026-09-05", photo_path: null }] },
    ],
    suspensions: [],
  };

  it("shows the inspector the totals, repeat violations and every inspection", () => {
    render(<StoreHistoryView history={history} viewer="inspector" />);
    expect(screen.getByText("Inspection history")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText(/Failed 2 times/)).toBeInTheDocument();
    expect(screen.getByText("Inspected by Diaz")).toBeInTheDocument();
    expect(screen.getByText("Inspected by you")).toBeInTheDocument();
    expect(screen.getByText("This store has never been suspended.")).toBeInTheDocument();
  });

  it("titles it as the owner's compliance history, and handles a store with no inspections", () => {
    render(<StoreHistoryView history={{ ...history, inspections: [] }} viewer="store_owner" />);
    expect(screen.getByText("Your compliance history")).toBeInTheDocument();
    expect(screen.getByText("This store has not been inspected yet.")).toBeInTheDocument();
  });
});

describe("Workspace pieces", () => {
  it("SummaryCards shows each figure linking to its section", () => {
    render(<SummaryCards cards={[{ title: "Open tickets", value: "3", detail: "1 overdue", href: "#tickets", linkLabel: "View tickets" }]} />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View tickets/ })).toHaveAttribute("href", "#tickets");
  });

  it("LocalDateTime renders a machine-readable time", () => {
    render(<LocalDateTime value="2026-11-16T15:00:00Z" />);
    expect(document.querySelector("time")).toHaveAttribute("dateTime", "2026-11-16T15:00:00Z");
  });
});

describe("Pages: who may open what", () => {
  const ticketId = "11111111-1111-4111-8111-111111111111";
  const storeId = "22222222-2222-4222-8222-222222222222";

  it("AC12.3 owner ticket page shows 'Not authorized' for another owner's ticket", async () => {
    server.from.mockImplementation(() => query({ data: null, error: null }));
    render(await OwnerTicketPage({ params: Promise.resolve({ ticketId }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Not authorized");
  });

  it("owner ticket page lists the ticket's items with an evidence upload form for its owner", async () => {
    server.from.mockImplementation(() => query({ data: { id: ticketId, status: "open", owner_id: "user-1", store_id: storeId, inspection_id: "33333333-3333-4333-8333-333333333333", created_at: "2026-11-16T00:00:00Z", stores: { name: "Corner Cafe" }, flagged_items: [item()] }, error: null }));
    render(await OwnerTicketPage({ params: Promise.resolve({ ticketId }) }));
    expect(screen.getByText("Corner Cafe")).toBeInTheDocument();
    expect(screen.getByText("Handwash")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit for inspector review/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Printable inspection report/ })).toHaveAttribute("href", `/reports/${storeId}/33333333-3333-4333-8333-333333333333`);
  });

  it("sends inspectors away from owner pages and owners away from inspector pages", async () => {
    viewer.role = "inspector";
    await expect(OwnerTicketPage({ params: Promise.resolve({ ticketId }) })).rejects.toThrow("NEXT_REDIRECT:/inspector");
    viewer.role = "store_owner";
    await expect(InspectorStoreHistoryPage({ params: Promise.resolve({ storeId }) })).rejects.toThrow("NEXT_REDIRECT:/owner");
  });

  it("AC21.2 owner history page shows the authorization error for another store", async () => {
    server.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "You are not authorized" } });
    render(await OwnerStoreHistoryPage({ params: Promise.resolve({ storeId }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Not authorized");
    expect(screen.getByText(/not authorized to view this store's inspection history/)).toBeInTheDocument();
  });

  it("AC21.1 owner history page shows their store's history", async () => {
    server.rpc.mockResolvedValue({ data: history(), error: null });
    render(await OwnerStoreHistoryPage({ params: Promise.resolve({ storeId }) }));
    expect(screen.getByText("Your compliance history")).toBeInTheDocument();
    expect(server.rpc).toHaveBeenCalledWith("get_store_inspection_history", { p_store_id: storeId });
  });

  it("AC20.1 inspector history page shows any store's history, and 'Store not found' for a bad ID", async () => {
    viewer.role = "inspector";
    server.rpc.mockResolvedValue({ data: history(), error: null });
    const { unmount } = render(await InspectorStoreHistoryPage({ params: Promise.resolve({ storeId }) }));
    expect(screen.getByText("Inspection history")).toBeInTheDocument();
    unmount();
    render(await InspectorStoreHistoryPage({ params: Promise.resolve({ storeId: "not-a-store" }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Store not found");
  });

  function history(): StoreHistory {
    return { store: { id: storeId, name: "Corner Cafe", address: null, operating_status: "active", linked_at: "2026-09-01T00:00:00Z" }, inspections: [], suspensions: [] };
  }
});
