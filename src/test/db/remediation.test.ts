import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDb, fail } from "@/test/db";

let db: TestDb;
beforeAll(async () => { db = await TestDb.create(); });
afterAll(async () => { await db.close(); });

/** An open ticket for Owner A with two flagged items, raised by the inspector. */
async function openTicket(deadlineInDays = 5) {
  const inspector = await db.signUp("inspector"); const owner = await db.signUp("store_owner");
  const store = await db.linkedStore(inspector, owner);
  const deadline = await db.addDays(deadlineInDays);
  const { inspectionId } = await db.inspect(inspector, store.id, [fail("Handwash", deadline, "No soap"), fail("Fridge", deadline, "9°C")]);
  const ticket = await db.ticketFor(inspectionId);
  return { inspector, owner, store, ticket, deadline };
}

async function submitEvidence(owner: Awaited<ReturnType<typeof openTicket>>["owner"], ticketId: string, item: string, note: string | null = "Fixed") {
  const { path } = await db.uploadEvidence(owner, ticketId);
  return { path, ...(await db.rpc<{ status: string; resolved_late: boolean }>(owner, "submit_ticket_evidence", { p_ticket_id: ticketId, p_item: item, p_photo_path: path, p_note: note })) };
}

const setDeadline = (ticketId: string, item: string, deadline: string) => db.admin(
  `update public.remediation_tickets set flagged_items = (select jsonb_agg(case when i->>'item' = $2 then i || jsonb_build_object('remediation_deadline', $3::text) else i end) from jsonb_array_elements(flagged_items) i) where id = $1`,
  [ticketId, item, deadline]);

describe("Story 12: upload evidence (submit_ticket_evidence)", () => {
  it("AC12.1 attaches the photo and note and sets the item to pending inspector review", async () => {
    const { owner, ticket } = await openTicket();
    const { path, data, error } = await submitEvidence(owner, ticket.id, "Handwash", "Soap refilled");
    expect(error).toBeNull();
    expect(data).toEqual({ status: "pending_inspector_review", resolved_late: false });
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "pending_inspector_review", evidence_photo_path: path, evidence_note: "Soap refilled", resolved_late: false });
  });

  it("AC12.2 still accepts evidence after the deadline and marks it resolved late", async () => {
    const { owner, ticket } = await openTicket();
    await setDeadline(ticket.id, "Handwash", await db.addDays(-2));
    const { data } = await submitEvidence(owner, ticket.id, "Handwash");
    expect(data).toMatchObject({ resolved_late: true });
  });

  it("is not late on the deadline day itself", async () => {
    const { owner, ticket } = await openTicket();
    await setDeadline(ticket.id, "Handwash", await db.today());
    expect((await submitEvidence(owner, ticket.id, "Handwash")).data).toMatchObject({ resolved_late: false });
  });

  it("AC12.3 refuses another owner, both in storage and in the function", async () => {
    const { ticket } = await openTicket(); const ownerB = await db.signUp("store_owner");
    expect((await db.uploadEvidence(ownerB, ticket.id)).error).not.toBeNull();
    const result = await db.rpc(ownerB, "submit_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_photo_path: `${ownerB.id}/${ticket.id}/x.jpg` });
    expect(result.error?.code).toBe("42501");
    expect(result.error?.message).toMatch(/not authorized to submit evidence/);
  });

  it("requires an uploaded photo, a flagged item and a note of 500 characters or fewer", async () => {
    const { owner, ticket } = await openTicket();
    expect((await db.rpc(owner, "submit_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_photo_path: `${owner.id}/${ticket.id}/missing.jpg` })).error?.code).toBe("22023");
    const { path } = await db.uploadEvidence(owner, ticket.id);
    expect((await db.rpc(owner, "submit_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Not flagged", p_photo_path: path })).error?.code).toBe("P0002");
    expect((await db.rpc(owner, "submit_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_photo_path: path, p_note: "x".repeat(501) })).error?.code).toBe("22023");
  });

  it("shows evidence photos to the owner and the issuing inspector only", async () => {
    const { owner, inspector, ticket } = await openTicket(); const other = await db.signUp("inspector");
    const { path } = await submitEvidence(owner, ticket.id, "Handwash");
    const sees = async (u: typeof owner) => (await db.as(u, "select 1 from storage.objects where name = $1", [path])).data!.length;
    expect(await sees(owner)).toBe(1); expect(await sees(inspector)).toBe(1); expect(await sees(other)).toBe(0);
  });

  it("lets an owner delete an unused evidence photo but not submitted evidence", async () => {
    const { owner, ticket } = await openTicket();
    const { path: used } = await submitEvidence(owner, ticket.id, "Handwash");
    const { path: unused } = await db.uploadEvidence(owner, ticket.id);
    await db.as(owner, "delete from storage.objects where name in ($1, $2)", [used, unused]);
    expect((await db.admin<{ name: string }>("select name from storage.objects where name in ($1, $2)", [used, unused])).map((r) => r.name)).toEqual([used]);
  });
});

describe("Stories 14–16: review evidence (review_ticket_evidence)", () => {
  it("Story 14: shows the issuing inspector the pending evidence, and other inspectors nothing", async () => {
    const { owner, inspector, ticket } = await openTicket(); const other = await db.signUp("inspector");
    await submitEvidence(owner, ticket.id, "Handwash");
    const pending = "select i->>'item' as item from public.remediation_tickets t, jsonb_array_elements(t.flagged_items) i where i->>'status' = 'pending_inspector_review'";
    expect((await db.as(inspector, pending)).data).toEqual([{ item: "Handwash" }]);
    expect((await db.as(other, pending)).data).toHaveLength(0);
  });

  it("Story 15 (AC15.1): approving resolves the item and notifies the owner", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    const { data } = await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved", p_comment: "Looks good" });
    expect(data).toMatchObject({ item_status: "resolved", ticket_status: "open" });
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "resolved", review_decision: "resolved", review_comment: "Looks good" });
    expect((await db.as(owner, "select kind, item from public.owner_notifications where kind = 'item_approved'")).data).toEqual([{ kind: "item_approved", item: "Handwash" }]);
  });

  it("Story 15: the ticket closes when the last item is resolved, and then accepts nothing more", async () => {
    const { owner, inspector, ticket } = await openTicket();
    for (const item of ["Handwash", "Fridge"]) {
      await submitEvidence(owner, ticket.id, item);
      await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: item, p_decision: "resolved" });
    }
    expect((await db.ticketFor((await db.admin<{ inspection_id: string }>("select inspection_id from public.remediation_tickets where id = $1", [ticket.id]))[0].inspection_id)).status).toBe("resolved");
    expect((await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Fridge", p_decision: "resolved" })).error?.code).toBe("P0001");
  });

  it("Story 15: an item without submitted evidence cannot be approved", async () => {
    const { inspector, ticket } = await openTicket();
    const { error } = await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved" });
    expect(error?.message).toMatch(/no evidence waiting for review/);
  });

  it("Story 16 (AC16.1): rejecting schedules a follow-up, sets re-inspection required and notifies the owner with the reason", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    const visit = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const { data, error } = await db.rpc<{ item_status: string; follow_up_inspection_id: string }>(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "re_inspection", p_comment: "Thermometer not visible", p_follow_up_at: visit });
    expect(error).toBeNull();
    expect(data!.item_status).toBe("re_inspection_required");
    const notice = await db.as(owner, "select n.kind, f.reason, f.status from public.owner_notifications n join public.follow_up_inspections f on f.id = n.follow_up_inspection_id");
    expect(notice.data).toEqual([{ kind: "item_rejected", reason: "Thermometer not visible", status: "scheduled" }]);
  });

  it("Story 16 (AC16.2): refuses a rejection without a reason, and a follow-up time in the past", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect((await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "re_inspection", p_comment: "  ", p_follow_up_at: future })).error?.message).toMatch(/Provide a reason/);
    expect((await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "re_inspection", p_comment: "Blurry", p_follow_up_at: new Date(Date.now() - 3_600_000).toISOString() })).error?.message).toMatch(/future date/);
    expect((await db.item(ticket.id, "Handwash"))!.status).toBe("pending_inspector_review");
  });

  it("Story 16: blocks new evidence until the visit, then 'verified in person' completes the follow-up", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "re_inspection", p_comment: "Blurry", p_follow_up_at: new Date(Date.now() + 86_400_000).toISOString() });
    expect((await submitEvidence(owner, ticket.id, "Handwash")).error?.message).toMatch(/follow-up inspection is scheduled/);
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved" });
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "resolved", verified_in_person: true });
    expect((await db.admin<{ status: string }>("select status from public.follow_up_inspections where ticket_id = $1", [ticket.id]))[0].status).toBe("completed");
  });

  it("requesting new evidence needs feedback, can extend the deadline, and lets the owner resubmit", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    expect((await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "not_resolved" })).error?.code).toBe("22023");
    const extended = await db.addDays(10);
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "not_resolved", p_comment: "Clearer photo please", p_new_deadline: extended });
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "open", review_decision: "not_resolved", remediation_deadline: extended });
    expect((await submitEvidence(owner, ticket.id, "Handwash")).error).toBeNull();
  });

  it("only the issuing inspector can decide; owners and other inspectors are refused", async () => {
    const { owner, ticket } = await openTicket(); const other = await db.signUp("inspector");
    await submitEvidence(owner, ticket.id, "Handwash");
    for (const user of [owner, other]) {
      expect((await db.rpc(user, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved" })).error?.code).toBe("42501");
    }
  });

  it("an owner cannot resubmit evidence for a resolved item", async () => {
    const { owner, inspector, ticket } = await openTicket();
    await submitEvidence(owner, ticket.id, "Handwash");
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved" });
    expect((await submitEvidence(owner, ticket.id, "Handwash")).error?.message).toMatch(/already marked this item as resolved/);
  });

  it("owners mark only their own notifications as read", async () => {
    const { owner } = await openTicket(); const ownerB = await db.signUp("store_owner");
    expect((await db.rpc(ownerB, "mark_owner_notifications_read", { p_ids: null })).data).toBe(0);
    expect((await db.rpc(owner, "mark_owner_notifications_read", { p_ids: null })).data).toBe(1);
    expect((await db.as(owner, "select read_at is not null as read from public.owner_notifications")).data).toEqual([{ read: true }]);
  });
});

describe("Stories 17 and 19: daily deadline check (run_deadline_check)", () => {
  const check = async (offset: number) => (await db.admin<{ r: { overdue: number; warnings: number } }>("select private.run_deadline_check((private.business_today() + $1::int)) as r", [offset]))[0].r;

  it("AC17.1 flags an item past its deadline with no evidence as overdue and notifies the inspector", async () => {
    const { inspector, ticket } = await openTicket(1);
    await check(2);
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "overdue" });
    const notes = await db.as<{ item: string }>(inspector, "select item from public.inspector_notifications where ticket_id = $1 order by item", [ticket.id]);
    expect(notes.data!.map((n) => n.item)).toEqual(["Fridge", "Handwash"]);
  });

  it("AC17.2 leaves an item with evidence submitted before the deadline as pending review", async () => {
    const { owner, ticket } = await openTicket(1);
    await submitEvidence(owner, ticket.id, "Handwash");
    await check(2);
    expect(await db.item(ticket.id, "Handwash")).toMatchObject({ status: "pending_inspector_review" });
  });

  it("AC17.3 never flags a resolved item, and does not flag on the deadline day", async () => {
    const { owner, inspector, ticket } = await openTicket(1);
    await submitEvidence(owner, ticket.id, "Handwash");
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "resolved" });
    await check(1);
    expect((await db.item(ticket.id, "Fridge"))!.status).toBeUndefined();
    await check(5);
    expect((await db.item(ticket.id, "Handwash"))!.status).toBe("resolved");
  });

  it("Story 19: warns the owner once when a deadline is within 3 days, and again for an extended deadline", async () => {
    const { owner, inspector, ticket } = await openTicket(3);
    await check(0); await check(0);
    const warnings = async () => (await db.as<{ item: string; deadline: string }>(owner, "select item, deadline::text from public.owner_notifications where kind = 'deadline_warning' and ticket_id = $1 order by created_at, item", [ticket.id])).data!;
    expect((await warnings()).map((w) => w.item)).toEqual(["Fridge", "Handwash"]);
    await submitEvidence(owner, ticket.id, "Handwash");
    const extended = await db.addDays(6);
    await db.rpc(inspector, "review_ticket_evidence", { p_ticket_id: ticket.id, p_item: "Handwash", p_decision: "not_resolved", p_comment: "Again", p_new_deadline: extended });
    await check(3);
    expect((await warnings()).filter((w) => w.item === "Handwash").map((w) => w.deadline)).toContain(extended);
  });

  it("Story 19: no warning for deadlines more than 3 days away or items with evidence", async () => {
    const { owner, ticket } = await openTicket(5);
    await submitEvidence(owner, ticket.id, "Handwash");
    await check(0);
    expect((await db.as(owner, "select 1 from public.owner_notifications where kind = 'deadline_warning' and ticket_id = $1", [ticket.id])).data).toHaveLength(0);
    await check(2);
    expect((await db.as<{ item: string }>(owner, "select item from public.owner_notifications where kind = 'deadline_warning' and ticket_id = $1", [ticket.id])).data).toEqual([{ item: "Fridge" }]);
  });

  it("can only be run by the scheduled job, not by signed-in users", async () => {
    const inspector = await db.signUp("inspector");
    expect((await db.as(inspector, "select private.run_deadline_check()")).error).not.toBeNull();
  });

  it("inspectors mark only their own overdue notifications as read", async () => {
    const { inspector } = await openTicket(1); const other = await db.signUp("inspector");
    await check(2);
    expect((await db.rpc(other, "mark_inspector_notifications_read", { p_ids: null })).data).toBe(0);
    expect((await db.rpc(inspector, "mark_inspector_notifications_read", { p_ids: null })).data).toBe(2);
  });
});
