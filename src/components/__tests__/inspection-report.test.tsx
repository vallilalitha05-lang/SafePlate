// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InspectionReportPage, { generateMetadata } from "@/app/reports/[storeId]/[inspectionId]/page";
import { StoreHistoryView } from "@/components/dashboard/store-history";
import { PrintButton } from "@/components/report/print-button";
import type { StoreHistory } from "@/lib/history";
import { resetMocks, server, storageBucket } from "@/test/supabase-mock";

const viewer = vi.hoisted(() => ({ role: "store_owner" as "store_owner" | "inspector" }));
vi.mock("next/navigation", async () => (await import("@/test/supabase-mock")).navigationModule);
vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);
vi.mock("@/lib/supabase/server", async () => (await import("@/test/supabase-mock")).serverModule);
vi.mock("@/lib/auth", () => ({ getViewer: async () => ({ full_name: "Test", role: viewer.role, email: null }) }));

const storeId = "22222222-2222-4222-8222-222222222222";
const inspectionId = "33333333-3333-4333-8333-333333333333";
const history: StoreHistory = {
  store: { id: storeId, name: "Corner Cafe", address: "12 Main St", license_number: "FB-10234", operating_status: "active", linked_at: "2026-09-01T00:00:00Z" },
  inspections: [{
    id: inspectionId, created_at: "2026-12-01T15:00:00Z", submitted_at: "2026-12-01T15:40:00Z", overall_status: "fail", notes: "Busy lunch service", inspector_name: "Ana Diaz", conducted_by_viewer: false,
    checklist: [
      { item: "Handwashing station stocked", result: "fail", comment: "No soap at the hand sink", remediation_deadline: "2026-12-05", photo_path: "insp/1.jpg" },
      { item: "Food stored at safe temperatures", result: "pass", comment: null, remediation_deadline: null, photo_path: null },
      { item: "Food labels dated", result: "fail", comment: "Missing dates", remediation_deadline: "2026-12-04", photo_path: "insp/2.jpg" },
    ],
    ticket: { id: "t1", status: "open", items: [
      { item: "Handwashing station stocked", comment: "No soap at the hand sink", remediation_deadline: "2026-12-12", photo_path: "insp/1.jpg", status: "pending_inspector_review" },
      { item: "Food labels dated", comment: "Missing dates", remediation_deadline: "2026-12-04", photo_path: "insp/2.jpg", status: "resolved" },
    ] },
  }],
  suspensions: [],
};
const params = (store = storeId, inspection = inspectionId) => ({ params: Promise.resolve({ storeId: store, inspectionId: inspection }) });

beforeEach(() => { resetMocks(); viewer.role = "store_owner"; });

describe("Printable inspection report page", () => {
  it("shows the store, result, inspector, every checklist item, deadlines, statuses and notes", async () => {
    server.rpc.mockResolvedValue({ data: history, error: null });
    storageBucket.createSignedUrls.mockResolvedValue({ data: [{ path: "insp/1.jpg", signedUrl: "https://x/1.jpg" }, { path: "insp/2.jpg", signedUrl: "https://x/2.jpg" }], error: null });
    render(await InspectionReportPage(params()));

    expect(screen.getByRole("heading", { name: "Corner Cafe" })).toBeInTheDocument();
    expect(screen.getByText("Licence FB-10234")).toBeInTheDocument();
    expect(screen.getByText("FAILED")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 items passed")).toBeInTheDocument();
    expect(screen.getByText("Ana Diaz")).toBeInTheDocument();
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(4); // header + 3 items
    expect(within(rows[1]).getByText("No soap at the hand sink")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Pending inspector review")).toBeInTheDocument();
    expect(within(rows[1]).getByText(/extended from/)).toBeInTheDocument();
    expect(within(rows[2]).getByText("Pass")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Resolved")).toBeInTheDocument();
    expect(screen.getByText("Busy lunch service")).toBeInTheDocument();
    expect(screen.getByAltText("Photo of Handwashing station stocked")).toHaveAttribute("src", "https://x/1.jpg");
    expect(screen.getByRole("button", { name: /Print \/ Save as PDF/ })).toBeInTheDocument();
    expect(server.rpc).toHaveBeenCalledWith("get_store_inspection_history", { p_store_id: storeId });
  });

  it("notes photos the viewer cannot open instead of showing broken images", async () => {
    server.rpc.mockResolvedValue({ data: history, error: null });
    storageBucket.createSignedUrls.mockResolvedValue({ data: [{ path: "insp/1.jpg", signedUrl: "https://x/1.jpg" }, { path: "insp/2.jpg", signedUrl: null, error: "Object not found" }], error: null });
    render(await InspectionReportPage(params()));
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByText(/1 photo is only visible to the inspector who took it/)).toBeInTheDocument();
  });

  it("refuses an owner opening another owner's store (AC21.2)", async () => {
    server.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "You are not authorized" } });
    render(await InspectionReportPage(params()));
    expect(screen.getByRole("alert")).toHaveTextContent("Not authorized");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says 'Inspection not found' for an unknown inspection or a malformed link", async () => {
    server.rpc.mockResolvedValue({ data: history, error: null });
    const { unmount } = render(await InspectionReportPage(params(storeId, "44444444-4444-4444-8444-444444444444")));
    expect(screen.getByRole("alert")).toHaveTextContent("Inspection not found");
    unmount();
    server.rpc.mockClear();
    render(await InspectionReportPage(params("not-a-store", "x")));
    expect(screen.getByRole("alert")).toHaveTextContent("Inspection not found");
    expect(server.rpc).not.toHaveBeenCalled();
  });

  it("links back to the viewer's own history page", async () => {
    viewer.role = "inspector";
    server.rpc.mockResolvedValue({ data: history, error: null });
    render(await InspectionReportPage(params()));
    expect(screen.getByRole("link", { name: /Back to inspection history/ })).toHaveAttribute("href", `/inspector/stores/${storeId}`);
  });

  it("titles the page with the store and date, which names the saved PDF", async () => {
    server.rpc.mockResolvedValue({ data: history, error: null });
    await expect(generateMetadata(params())).resolves.toEqual({ title: "Inspection report – Corner Cafe – 2026-12-01" });
  });
});

describe("Report links and printing", () => {
  it("each inspection in the history links to its printable report", () => {
    render(<StoreHistoryView history={history} viewer="store_owner" />);
    expect(screen.getByRole("link", { name: /Printable report/ })).toHaveAttribute("href", `/reports/${storeId}/${inspectionId}`);
  });

  it("the print button opens the browser's print dialog", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<PrintButton />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Print \/ Save as PDF/ }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});
