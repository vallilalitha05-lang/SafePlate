import { describe, expect, it } from "vitest";
import { buildInspectionReport, reportTitle } from "@/lib/report";
import type { StoreHistory } from "@/lib/history";

const history: StoreHistory = {
  store: { id: "s1", name: "Corner Cafe", address: "12 Main St", license_number: "FB-10234", operating_status: "active", linked_at: "2026-09-01T00:00:00Z" },
  inspections: [
    {
      id: "i2", created_at: "2026-12-01T15:00:00Z", submitted_at: "2026-12-01T15:40:00Z", overall_status: "fail", notes: "Busy lunch service", inspector_name: "Ana Diaz", conducted_by_viewer: true,
      checklist: [
        { item: "Handwashing station stocked", result: "fail", comment: "No soap", remediation_deadline: "2026-12-05", photo_path: "insp/1.jpg" },
        { item: "Food stored at safe temperatures", result: "pass", comment: null, remediation_deadline: null, photo_path: null },
        { item: "Food labels dated", result: "fail", comment: "Missing dates", remediation_deadline: "2026-12-04", photo_path: null },
      ],
      ticket: { id: "t1", status: "open", items: [
        { item: "Handwashing station stocked", comment: "No soap", remediation_deadline: "2026-12-12", photo_path: "insp/1.jpg", status: "open", review_decision: "not_resolved" },
        { item: "Food labels dated", comment: "Missing dates", remediation_deadline: "2026-12-04", photo_path: null, status: "resolved" },
      ] },
    },
    { id: "i1", created_at: "2026-09-02T15:00:00Z", overall_status: "pass", notes: null, inspector_name: "Ben Chen", conducted_by_viewer: false, ticket: null,
      checklist: [{ item: "Handwashing station stocked", result: "pass", comment: null, remediation_deadline: null, photo_path: null }] },
  ],
  suspensions: [],
};

describe("buildInspectionReport", () => {
  it("returns null for an inspection that is not in the store's history", () => {
    expect(buildInspectionReport(history, "nope")).toBeNull();
  });

  it("counts passed and failed items and lists failed items' photos", () => {
    const report = buildInspectionReport(history, "i2")!;
    expect(report).toMatchObject({ passed: 1, failed: 2, total: 3, photoPaths: ["insp/1.jpg"] });
    expect(report.store.license_number).toBe("FB-10234");
    expect(report.inspection.inspector_name).toBe("Ana Diaz");
  });

  it("attaches each failed item's ticket status and the deadline now in force", () => {
    const [handwash, temperatures, labels] = buildInspectionReport(history, "i2")!.rows;
    expect(handwash).toMatchObject({ currentDeadline: "2026-12-12", deadlineExtended: true, ticketItem: { review_decision: "not_resolved" } });
    expect(labels).toMatchObject({ currentDeadline: "2026-12-04", deadlineExtended: false, ticketItem: { status: "resolved" } });
    expect(temperatures).toMatchObject({ currentDeadline: null, deadlineExtended: false, ticketItem: undefined });
  });

  it("handles a passing inspection with no ticket", () => {
    expect(buildInspectionReport(history, "i1")).toMatchObject({ passed: 1, failed: 0, total: 1, photoPaths: [] });
  });
});

describe("reportTitle", () => {
  it("names the store and inspection date, which becomes the PDF file name", () => {
    expect(reportTitle("Corner Cafe", "2026-12-01T15:00:00Z")).toBe("Inspection report – Corner Cafe – 2026-12-01");
  });
});
