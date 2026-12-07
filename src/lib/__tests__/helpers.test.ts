import { describe, expect, it, vi } from "vitest";
import {
  compareByDeadline, daysUntil, deadlineUrgency, describeCountdown, formatDeadline,
  localToday, needsAction, settledLabel, sortByDeadline,
} from "@/lib/deadlines";
import { wasSentBack, type FlaggedItem } from "@/lib/evidence";
import { summarizeHistory, type HistoryInspection } from "@/lib/history";
import { toInspectorNotification } from "@/lib/inspector-notifications";
import { describeNotification, followUpOf, notificationStore, suspensionOf, type NotificationView } from "@/lib/notifications";
import { removeUnusedPhotos } from "@/lib/photos";
import { storeNameOf } from "@/lib/stores";
import { toActiveSuspension } from "@/lib/suspensions";
import { cn } from "@/lib/utils";

const item = (name: string, deadline: string | null, extra: Partial<FlaggedItem> = {}): FlaggedItem =>
  ({ item: name, comment: null, remediation_deadline: deadline, photo_path: null, ...extra });

describe("deadlines.ts — Story 13: remediation deadlines", () => {
  it("localToday formats the viewer's local date as YYYY-MM-DD", () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("daysUntil counts calendar days, negative when overdue, null without a deadline", () => {
    expect(daysUntil("2026-11-20", "2026-11-15")).toBe(5);
    expect(daysUntil("2026-11-13", "2026-11-15")).toBe(-2);
    expect(daysUntil("2027-03-15", "2026-11-15")).toBe(120); // across a daylight-saving change
    expect(daysUntil(null, "2026-11-15")).toBeNull();
    expect(daysUntil("not a date", "2026-11-15")).toBeNull();
  });

  it("deadlineUrgency maps days left to overdue / today / soon (≤3) / upcoming / none", () => {
    expect([-1, 0, 3, 4, null].map(deadlineUrgency)).toEqual(["overdue", "today", "soon", "upcoming", "none"]);
  });

  it("describeCountdown writes the countdown label", () => {
    expect([-1, -3, 0, 1, 5, null].map(describeCountdown)).toEqual(
      ["Overdue by 1 day", "Overdue by 3 days", "Due today", "Due tomorrow", "Due in 5 days", "No deadline set"]);
  });

  it("formatDeadline shows a readable date without shifting the day", () => {
    expect(formatDeadline("2026-11-20")).toBe("Fri, Nov 20, 2026");
    expect(formatDeadline(null)).toBe("No deadline set");
  });

  it("needsAction is true until evidence is submitted or the item is resolved", () => {
    expect(needsAction(item("A", null))).toBe(true);
    expect(needsAction(item("A", null, { status: "overdue" }))).toBe(true);
    expect(needsAction(item("A", null, { status: "pending_inspector_review" }))).toBe(false);
    expect(needsAction(item("A", null, { status: "resolved" }))).toBe(false);
  });

  it("settledLabel replaces the countdown once the owner no longer needs to act", () => {
    expect(settledLabel(item("A", null, { status: "resolved" }))).toBe("Resolved");
    expect(settledLabel(item("A", null, { status: "pending_inspector_review" }))).toBe("Evidence submitted");
    expect(settledLabel(item("A", null))).toBeUndefined();
  });

  it("sortByDeadline puts items needing action first, earliest deadline first, no deadline last", () => {
    const items = [
      item("C", "2026-11-30"), item("A", "2026-11-18", { status: "pending_inspector_review" }),
      item("B", "2026-11-20"), item("D", null), item("E", "2026-11-10"),
    ];
    expect(sortByDeadline(items).map((i) => i.item)).toEqual(["E", "B", "C", "D", "A"]);
    expect(compareByDeadline(item("X", "2026-01-01"), item("Y", "2026-01-01"))).toBeLessThan(0); // ties by name
  });
});

describe("evidence.ts — Story 14: request new evidence", () => {
  it("wasSentBack is true only for an item the inspector sent back for new evidence", () => {
    expect(wasSentBack(item("A", null, { status: "open", review_decision: "not_resolved" }))).toBe(true);
    expect(wasSentBack(item("A", null, { status: "pending_inspector_review", review_decision: "not_resolved" }))).toBe(false);
    expect(wasSentBack(item("A", null, { status: "resolved", review_decision: "resolved" }))).toBe(false);
    expect(wasSentBack(item("A", null))).toBe(false);
  });
});

describe("history.ts — Stories 20–21: history trends (summarizeHistory)", () => {
  const inspection = (id: string, at: string, status: "pass" | "fail", fails: string[]): HistoryInspection => ({
    id, created_at: at, overall_status: status, notes: null, inspector_name: "I", conducted_by_viewer: false, ticket: null,
    checklist: [...fails.map((name) => ({ item: name, result: "fail" as const, comment: null, remediation_deadline: null, photo_path: null })),
      { item: "Ok", result: "pass" as const, comment: null, remediation_deadline: null, photo_path: null }],
  });

  it("counts inspections, pass rate, last inspection and repeat violations", () => {
    const s = summarizeHistory([
      inspection("3", "2026-11-10T00:00Z", "fail", ["Handwash"]),
      inspection("2", "2026-10-01T00:00Z", "pass", []),
      inspection("1", "2026-09-01T00:00Z", "fail", ["Handwash", "Fridge"]),
    ]);
    expect(s).toMatchObject({ total: 3, passed: 1, failed: 2, passRate: 33, lastInspectedAt: "2026-11-10T00:00Z", results: ["fail", "pass", "fail"] });
    expect(s.violations.map((v) => [v.item, v.count, v.lastFailedAt])).toEqual([["Handwash", 2, "2026-11-10T00:00Z"], ["Fridge", 1, "2026-09-01T00:00Z"]]);
  });

  it("handles a store with no inspections", () => {
    expect(summarizeHistory([])).toMatchObject({ total: 0, passRate: null, lastInspectedAt: null, violations: [], results: [] });
  });
});

describe("notifications.ts — Stories 11, 15, 16, 18, 19: owner notification messages", () => {
  const view = (n: Partial<NotificationView>): NotificationView =>
    ({ id: "n", ticket_id: "t", kind: "ticket_issued", item: null, created_at: "2026-11-16T00:00:00Z", store: "Store A", ticketResolved: false, ...n });

  it("describes a new ticket", () => {
    expect(describeNotification(view({}))).toEqual({ title: "New inspection ticket", message: "A new remediation ticket has been issued for Store A." });
  });

  it("describes an approval, and says when the whole ticket is resolved", () => {
    expect(describeNotification(view({ kind: "item_approved", item: "Handwash" })).message).toMatch(/approved your fix for “Handwash” at Store A/);
    expect(describeNotification(view({ kind: "item_approved", item: "Handwash", ticketResolved: true })).message).toMatch(/Every issue on this ticket is now resolved/);
  });

  it("describes a rejection with its reason and follow-up time", () => {
    const d = describeNotification(view({ kind: "item_rejected", item: "Fridge", follow_up_inspections: { reason: "Blurry photo", scheduled_for: "2026-11-18T16:00:00Z" } }));
    expect(d).toMatchObject({ title: "Fix rejected – follow-up inspection scheduled", reason: "Blurry photo", scheduledFor: "2026-11-18T16:00:00Z" });
  });

  it("describes a suspension and its lifting with their reasons", () => {
    const suspension = { reason: "Overdue", lift_reason: "Re-inspected", stores: { name: "Store A" } };
    expect(describeNotification(view({ kind: "store_suspended", ticket_id: null, store_suspensions: suspension }))).toMatchObject({ title: "Store suspended", reason: "Overdue" });
    expect(describeNotification(view({ kind: "suspension_lifted", ticket_id: null, store_suspensions: [suspension] }))).toMatchObject({ title: "Suspension lifted", reason: "Re-inspected" });
  });

  it("describes a deadline warning with the suspension consequence", () => {
    const d = describeNotification(view({ kind: "deadline_warning", item: "Labels", deadline: "2026-11-18" }));
    expect(d.title).toBe("Deadline approaching");
    expect(d.message).toMatch(/can lead to the store being suspended/);
  });

  it("followUpOf / suspensionOf read joined records whether Supabase returns an object or an array", () => {
    const f = { reason: "r", scheduled_for: "s" };
    expect(followUpOf(view({ follow_up_inspections: f }))).toEqual(f);
    expect(followUpOf(view({ follow_up_inspections: [f] }))).toEqual(f);
    expect(followUpOf(view({}))).toBeUndefined();
    expect(suspensionOf(view({}))).toBeUndefined();
  });

  it("notificationStore takes the store from the suspension record, otherwise from the ticket", () => {
    expect(notificationStore(view({ store_suspensions: { reason: "r", lift_reason: null, stores: { name: "Suspended Store" } } }), "Ticket Store")).toBe("Suspended Store");
    expect(notificationStore(view({}), "Ticket Store")).toBe("Ticket Store");
  });
});

describe("Story 17: inspector notifications (toInspectorNotification)", () => {
  it("flattens the joined ticket's store name", () => {
    const row = { id: "1", ticket_id: "t", kind: "item_overdue" as const, item: "Handwash", created_at: "c" };
    expect(toInspectorNotification({ ...row, remediation_tickets: { stores: { name: "Store A" } } }).store).toBe("Store A");
    expect(toInspectorNotification({ ...row, remediation_tickets: [{ stores: [{ name: "Store B" }] }] }).store).toBe("Store B");
    expect(toInspectorNotification({ ...row, remediation_tickets: null }).store).toBe("Store");
  });
});

describe("Story 18: active suspensions (toActiveSuspension)", () => {
  it("adds the store name and whether the viewer suspended it", () => {
    const row = { id: "s", store_id: "st", reason: "Overdue", item: null, suspended_at: "x", suspended_by: "me", stores: { name: "Store A" } };
    expect(toActiveSuspension(row, "me")).toEqual({ id: "s", store_id: "st", reason: "Overdue", item: null, suspended_at: "x", store: "Store A", suspendedByViewer: true });
    expect(toActiveSuspension(row, "someone else").suspendedByViewer).toBe(false);
  });
});

describe("stores.ts: storeNameOf", () => {
  it("reads the store name from an object or array join, with a fallback", () => {
    expect(storeNameOf({ name: "A" })).toBe("A");
    expect(storeNameOf([{ name: "B" }])).toBe("B");
    expect(storeNameOf(null)).toBe("Your store");
    expect(storeNameOf([], "Store")).toBe("Store");
  });
});

describe("photos.ts — clean-up of unused photos (removeUnusedPhotos)", () => {
  it("removes the given photos from the bucket", async () => {
    const remove = vi.fn().mockResolvedValue({});
    await removeUnusedPhotos({ storage: { from: () => ({ remove }) } }, "remediation-evidence", ["a.jpg", "b.jpg"]);
    expect(remove).toHaveBeenCalledWith(["a.jpg", "b.jpg"]);
  });

  it("does nothing for an empty list and ignores a failed clean-up", async () => {
    const remove = vi.fn().mockRejectedValue(new Error("network"));
    await removeUnusedPhotos({ storage: { from: () => ({ remove }) } }, "inspection-photos", []);
    expect(remove).not.toHaveBeenCalled();
    await expect(removeUnusedPhotos({ storage: { from: () => ({ remove }) } }, "inspection-photos", ["a.jpg"])).resolves.toBeUndefined();
  });
});

describe("utils.ts: cn", () => {
  it("joins class names and lets later Tailwind classes win", () => {
    expect(cn("p-2", false && "hidden", "p-4", "text-sm")).toBe("p-4 text-sm");
  });
});
