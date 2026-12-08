import type { FlaggedItem } from "@/lib/evidence";
import type { ChecklistEntry, HistoryInspection, StoreHistory } from "@/lib/history";

// The printable inspection report: one inspection of one store, with every
// checklist item, its comment and deadline, the item's current status on the
// remediation ticket, and the inspection photos.

export type ReportRow = ChecklistEntry & {
  /** The flagged item on the ticket, when this item failed. */
  ticketItem?: FlaggedItem;
  /** The deadline now in force (an inspector may have extended it). */
  currentDeadline: string | null;
  deadlineExtended: boolean;
};

export type InspectionReport = {
  store: StoreHistory["store"];
  inspection: HistoryInspection;
  rows: ReportRow[];
  passed: number;
  failed: number;
  total: number;
  /** inspection-photos paths of failed items, in checklist order. */
  photoPaths: string[];
};

/** Build the report for one inspection from the store's history, or null if the inspection is not in it. */
export function buildInspectionReport(history: StoreHistory, inspectionId: string): InspectionReport | null {
  const inspection = history.inspections.find((entry) => entry.id === inspectionId);
  if (!inspection) return null;
  const ticketItems = new Map((inspection.ticket?.items ?? []).map((item) => [item.item, item]));
  const rows: ReportRow[] = inspection.checklist.map((entry) => {
    const ticketItem = entry.result === "fail" ? ticketItems.get(entry.item) : undefined;
    const currentDeadline = ticketItem?.remediation_deadline ?? entry.remediation_deadline;
    return {
      ...entry,
      ticketItem,
      currentDeadline: entry.result === "fail" ? currentDeadline : null,
      deadlineExtended: Boolean(entry.result === "fail" && entry.remediation_deadline && currentDeadline && currentDeadline !== entry.remediation_deadline),
    };
  });
  const failed = rows.filter((row) => row.result === "fail").length;
  return {
    store: history.store,
    inspection,
    rows,
    passed: rows.length - failed,
    failed,
    total: rows.length,
    photoPaths: rows.flatMap((row) => (row.result === "fail" && row.photo_path ? [row.photo_path] : [])),
  };
}

/** "Inspection report – Corner Cafe – 2026-12-01", used as the page title and so the saved PDF's file name. */
export function reportTitle(storeName: string, inspectedAt: string): string {
  return `Inspection report – ${storeName} – ${inspectedAt.slice(0, 10)}`;
}
