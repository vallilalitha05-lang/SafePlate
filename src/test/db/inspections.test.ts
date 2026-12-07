import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDb, fail, pass, type User } from "@/test/db";

let db: TestDb;
beforeAll(async () => { db = await TestDb.create(); });
afterAll(async () => { await db.close(); });

async function setup() {
  const inspector = await db.signUp("inspector"); const owner = await db.signUp("store_owner");
  const store = await db.linkedStore(inspector, owner);
  return { inspector, owner, store };
}

describe("Story 4: start an inspection (start_inspection, discard_inspection)", () => {
  it("records an in-progress inspection with its inspector and start time", async () => {
    const { inspector, store } = await setup();
    const { data, error } = await db.rpc<{ id: string; status: string; inspector_name: string; started_at: string }>(inspector, "start_inspection", { p_store_id: store.id });
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: "in_progress", inspector_name: "Inspector" });
    expect(data!.started_at).toBeTruthy();
  });

  it("resumes the same in-progress inspection instead of starting a second", async () => {
    const { inspector, store } = await setup();
    const first = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
    const again = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
    expect(again.data!.id).toBe(first.data!.id);
  });

  it("refuses owners, a missing store, an unknown store and a store no owner has linked", async () => {
    const { owner, inspector, store } = await setup();
    expect((await db.rpc(owner, "start_inspection", { p_store_id: store.id })).error?.code).toBe("42501");
    expect((await db.rpc(inspector, "start_inspection", { p_store_id: null })).error?.code).toBe("22023");
    expect((await db.rpc(inspector, "start_inspection", { p_store_id: "00000000-0000-4000-8000-000000000000" })).error?.code).toBe("PT404");
    await db.rpc(inspector, "register_store_license", { p_license_number: "UNL-0001", p_name: "Unlinked" });
    const [unlinked] = await db.admin<{ id: string }>("select id from public.stores where license_number = 'UNL-0001'");
    expect((await db.rpc(inspector, "start_inspection", { p_store_id: unlinked.id })).error?.code).toBe("P0001");
  });

  it("lets only the inspector who started it discard an in-progress inspection", async () => {
    const { inspector, store } = await setup(); const other = await db.signUp("inspector");
    const started = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
    expect((await db.rpc(other, "discard_inspection", { p_inspection_id: started.data!.id })).error?.code).toBe("42501");
    expect((await db.rpc(inspector, "discard_inspection", { p_inspection_id: started.data!.id })).error).toBeNull();
    expect(await db.admin("select 1 from public.inspections where id = $1", [started.data!.id])).toHaveLength(0);
  });

  it("hides in-progress inspections from the store owner", async () => {
    const { inspector, owner, store } = await setup();
    await db.rpc(inspector, "start_inspection", { p_store_id: store.id });
    expect((await db.as(owner, "select id from public.inspections")).data).toHaveLength(0);
  });
});

describe("Stories 5–9: submit an inspection (submit_inspection)", () => {
  it("records a pass when every item passes and raises no ticket", async () => {
    const { inspector, store } = await setup();
    const result = await db.inspect(inspector, store.id, [pass("Fridge"), pass("Surfaces")], "All good");
    expect(result.data).toMatchObject({ overall_status: "pass" });
    expect(await db.ticketFor(result.inspectionId)).toBeUndefined();
    const [row] = await db.admin<{ status: string; notes: string; submitted_at: string | null }>("select status, notes, submitted_at from public.inspections where id = $1", [result.inspectionId]);
    expect(row).toMatchObject({ status: "submitted", notes: "All good" });
    expect(row.submitted_at).not.toBeNull();
  });

  it("records a fail and raises a ticket listing only the failed items", async () => {
    const { inspector, store } = await setup();
    const result = await db.inspect(inspector, store.id, [pass("Fridge"), fail("Handwash", await db.addDays(5), "No soap")]);
    expect(result.data).toMatchObject({ overall_status: "fail" });
    const ticket = await db.ticketFor(result.inspectionId);
    expect(ticket.status).toBe("open");
    expect(ticket.flagged_items.map((i) => i.item)).toEqual(["Handwash"]);
  });

  it("refuses an unmarked item, an empty checklist and notes over 1000 characters", async () => {
    const { inspector, store } = await setup();
    const started = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
    const submit = (checklist: object[], notes: string | null = null) => db.rpc(inspector, "submit_inspection", { p_inspection_id: started.data!.id, p_checklist: JSON.stringify(checklist), p_notes: notes });
    expect((await submit([{ item: "Fridge", result: null }])).error?.code).toBe("22023");
    expect((await submit([])).error?.code).toBe("22023");
    expect((await submit([pass("Fridge")], "x".repeat(1001))).error?.code).toBe("22023");
  });

  it("refuses a failed item without a comment, without a deadline, or with a past deadline", async () => {
    const { inspector, store } = await setup();
    expect((await db.inspect(inspector, store.id, [fail("A", await db.addDays(2), "  ")])).error).not.toBeNull();
    expect((await db.inspect(inspector, store.id, [{ item: "B", result: "fail", comment: "x", remediation_deadline: null, photo_path: null }])).error).not.toBeNull();
    expect((await db.inspect(inspector, store.id, [fail("C", await db.addDays(-1))])).error?.message).toMatch(/today or later/);
  });

  it("accepts a deadline of today (US Central), whatever the database clock says", async () => {
    const { inspector, store } = await setup();
    const result = await db.inspect(inspector, store.id, [fail("Labels", await db.today())]);
    expect(result.error).toBeNull();
  });

  it("refuses submitting someone else's inspection or one already submitted", async () => {
    const { inspector, store } = await setup(); const other = await db.signUp("inspector");
    const started = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
    const args = { p_inspection_id: started.data!.id, p_checklist: JSON.stringify([pass("Fridge")]) };
    expect((await db.rpc(other, "submit_inspection", args)).error?.code).toBe("42501");
    expect((await db.rpc(inspector, "submit_inspection", args)).error).toBeNull();
    expect((await db.rpc(inspector, "submit_inspection", args)).error?.code).toBe("P0001");
  });

  it("lets inspectors read only their own inspections and owners only their stores' submitted ones", async () => {
    const { inspector, owner, store } = await setup(); const other = await db.signUp("inspector"); const otherOwner = await db.signUp("store_owner");
    const { inspectionId } = await db.inspect(inspector, store.id, [pass("Fridge")]);
    expect((await db.as(inspector, "select id from public.inspections")).data).toEqual([{ id: inspectionId }]);
    expect((await db.as(other, "select id from public.inspections")).data).toHaveLength(0);
    expect((await db.as(owner, "select id from public.inspections")).data).toEqual([{ id: inspectionId }]);
    expect((await db.as(otherOwner, "select id from public.inspections")).data).toHaveLength(0);
  });
});

describe("Stories 10–11: tickets and ticket notifications", () => {
  it("delivers the ticket and a 'ticket issued' notification to the store owner only", async () => {
    const { inspector, owner, store } = await setup(); const otherOwner = await db.signUp("store_owner");
    const { inspectionId } = await db.inspect(inspector, store.id, [fail("Handwash", await db.addDays(3))]);
    const ticket = await db.ticketFor(inspectionId);
    expect((await db.as(owner, "select id from public.remediation_tickets")).data).toEqual([{ id: ticket.id }]);
    expect((await db.as(owner, "select kind, ticket_id from public.owner_notifications")).data).toEqual([{ kind: "ticket_issued", ticket_id: ticket.id }]);
    expect((await db.as(otherOwner, "select id from public.remediation_tickets")).data).toHaveLength(0);
    expect((await db.as(otherOwner, "select id from public.owner_notifications")).data).toHaveLength(0);
  });

  it("lets the issuing inspector read the ticket but not other inspectors", async () => {
    const { inspector, store } = await setup(); const other = await db.signUp("inspector");
    const { inspectionId } = await db.inspect(inspector, store.id, [fail("Handwash", await db.addDays(3))]);
    const ticket = await db.ticketFor(inspectionId);
    expect((await db.as(inspector, "select id from public.remediation_tickets where id = $1", [ticket.id])).data).toHaveLength(1);
    expect((await db.as(other, "select id from public.remediation_tickets where id = $1", [ticket.id])).data).toHaveLength(0);
  });

  it("does not let owners or inspectors edit a ticket directly", async () => {
    const { inspector, owner, store } = await setup();
    const { inspectionId } = await db.inspect(inspector, store.id, [fail("Handwash", await db.addDays(3))]);
    const ticket = await db.ticketFor(inspectionId);
    await db.as(owner, "update public.remediation_tickets set status = 'resolved' where id = $1", [ticket.id]);
    await db.as(inspector, "update public.remediation_tickets set status = 'resolved' where id = $1", [ticket.id]);
    expect((await db.ticketFor(inspectionId)).status).toBe("open");
  });
});

describe("Story 7: inspection photo storage", () => {
  const upload = (user: User, path: string) => db.as(user, "insert into storage.objects (bucket_id, name, owner_id) values ('inspection-photos', $1, $2)", [path, user.id]);

  it("lets inspectors upload only into their own folder, and not store owners", async () => {
    const { inspector, owner } = await setup();
    expect((await upload(inspector, `${inspector.id}/a.jpg`)).error).toBeNull();
    expect((await upload(inspector, `${owner.id}/b.jpg`)).error).not.toBeNull();
    expect((await upload(owner, `${owner.id}/c.jpg`)).error).not.toBeNull();
  });

  it("shows a store owner the photos on their own tickets only", async () => {
    const { inspector, owner, store } = await setup(); const otherOwner = await db.signUp("store_owner");
    const path = `${inspector.id}/ticket-photo.jpg`;
    await upload(inspector, path);
    await db.inspect(inspector, store.id, [{ ...fail("Handwash", await db.addDays(3)), photo_path: path }]);
    expect((await db.as(owner, "select name from storage.objects where name = $1", [path])).data).toHaveLength(1);
    expect((await db.as(otherOwner, "select name from storage.objects where name = $1", [path])).data).toHaveLength(0);
  });

  it("lets an inspector delete an unused photo but not one saved on an inspection", async () => {
    const { inspector, store } = await setup();
    const unused = `${inspector.id}/unused.jpg`; const used = `${inspector.id}/used.jpg`;
    await upload(inspector, unused); await upload(inspector, used);
    await db.inspect(inspector, store.id, [{ ...fail("Handwash", await db.addDays(3)), photo_path: used }]);
    await db.as(inspector, "delete from storage.objects where name in ($1, $2)", [unused, used]);
    const left = await db.admin<{ name: string }>("select name from storage.objects where name in ($1, $2)", [unused, used]);
    expect(left.map((r) => r.name)).toEqual([used]);
  });
});
