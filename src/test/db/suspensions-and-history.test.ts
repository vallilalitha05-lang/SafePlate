import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDb, fail, pass } from "@/test/db";

let db: TestDb;
beforeAll(async () => { db = await TestDb.create(); });
afterAll(async () => { await db.close(); });

async function storeWithOwner() {
  const inspector = await db.signUp("inspector"); const owner = await db.signUp("store_owner");
  const store = await db.linkedStore(inspector, owner);
  return { inspector, owner, store };
}

describe("Story 18: suspend a store (suspend_store, lift_store_suspension)", () => {
  it("records the suspension, marks the store suspended and notifies the owner with the reason", async () => {
    const { inspector, owner, store } = await storeWithOwner();
    const { error } = await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue handwash issue", p_item: "Handwash" });
    expect(error).toBeNull();
    expect((await db.admin("select operating_status from public.stores where id = $1", [store.id]))[0]).toEqual({ operating_status: "suspended" });
    const record = await db.as(owner, "select reason, item, suspended_by, lifted_at from public.store_suspensions");
    expect(record.data).toEqual([{ reason: "Overdue handwash issue", item: "Handwash", suspended_by: inspector.id, lifted_at: null }]);
    expect((await db.as(owner, "select kind from public.owner_notifications where kind = 'store_suspended'")).data).toHaveLength(1);
  });

  it("is visible to every inspector but not to other store owners", async () => {
    const { inspector, store } = await storeWithOwner(); const otherInspector = await db.signUp("inspector"); const otherOwner = await db.signUp("store_owner");
    await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue" });
    expect((await db.as(otherInspector, "select 1 from public.store_suspensions where store_id = $1", [store.id])).data).toHaveLength(1);
    expect((await db.as(otherOwner, "select 1 from public.store_suspensions where store_id = $1", [store.id])).data).toHaveLength(0);
  });

  it("requires a reason, refuses a second suspension and a ticket from another store", async () => {
    const { inspector, store } = await storeWithOwner(); const other = await storeWithOwner();
    const { inspectionId } = await db.inspect(other.inspector, other.store.id, [fail("Fridge", await db.addDays(3))]);
    const otherTicket = await db.ticketFor(inspectionId);
    expect((await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "  " })).error?.code).toBe("22023");
    expect((await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "x", p_ticket_id: otherTicket.id })).error?.code).toBe("22023");
    await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue" });
    expect((await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Again" })).error?.message).toMatch(/already suspended/);
  });

  it("refuses store owners: they cannot suspend, lift, or edit the record", async () => {
    const { inspector, owner, store } = await storeWithOwner();
    expect((await db.rpc(owner, "suspend_store", { p_store_id: store.id, p_reason: "x" })).error?.code).toBe("42501");
    await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue" });
    expect((await db.rpc(owner, "lift_store_suspension", { p_store_id: store.id, p_reason: "Fixed" })).error?.code).toBe("42501");
    await db.as(owner, "update public.store_suspensions set lifted_at = now()");
    await db.as(owner, "delete from public.store_suspensions");
    expect((await db.admin("select lifted_at from public.store_suspensions where store_id = $1", [store.id]))).toEqual([{ lifted_at: null }]);
  });

  it("lifting needs a reason, keeps the record, reactivates the store and notifies the owner", async () => {
    const { inspector, owner, store } = await storeWithOwner();
    await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue" });
    expect((await db.rpc(inspector, "lift_store_suspension", { p_store_id: store.id, p_reason: "" })).error?.code).toBe("22023");
    expect((await db.rpc(inspector, "lift_store_suspension", { p_store_id: store.id, p_reason: "Re-inspected" })).error).toBeNull();
    expect((await db.admin("select operating_status from public.stores where id = $1", [store.id]))[0]).toEqual({ operating_status: "active" });
    const [record] = await db.admin<{ lift_reason: string; lifted_by: string }>("select lift_reason, lifted_by from public.store_suspensions where store_id = $1", [store.id]);
    expect(record).toEqual({ lift_reason: "Re-inspected", lifted_by: inspector.id });
    expect((await db.as(owner, "select kind from public.owner_notifications where kind = 'suspension_lifted'")).data).toHaveLength(1);
    expect((await db.rpc(inspector, "lift_store_suspension", { p_store_id: store.id, p_reason: "Again" })).error?.message).toMatch(/not suspended/);
  });
});

describe("Stories 20–21: inspection history (get_store_inspection_history)", () => {
  type History = { store: { name: string; license_number?: string; operating_status: string }; inspections: { overall_status: string; inspector_name: string; conducted_by_viewer: boolean; ticket: unknown }[]; suspensions: unknown[] };

  async function storeWithHistory() {
    const { inspector, owner, store } = await storeWithOwner(); const second = await db.signUp("inspector", "Second Inspector");
    await db.inspect(inspector, store.id, [fail("Handwash", await db.addDays(3))]);
    await db.inspect(second, store.id, [pass("Handwash")]);
    await db.rpc(inspector, "start_inspection", { p_store_id: store.id }); // in progress: not part of the history
    await db.rpc(inspector, "suspend_store", { p_store_id: store.id, p_reason: "Overdue" });
    return { inspector, second, owner, store };
  }

  it("AC20.1 gives an inspector the full history of any store, newest first, from every inspector", async () => {
    const { store } = await storeWithHistory(); const outsider = await db.signUp("inspector");
    const { data, error } = await db.rpc<History>(outsider, "get_store_inspection_history", { p_store_id: store.id });
    expect(error).toBeNull();
    expect(data!.inspections.map((i) => [i.inspector_name, i.overall_status])).toEqual([["Second Inspector", "pass"], ["Inspector", "fail"]]);
    expect(data!.inspections.every((i) => !i.conducted_by_viewer)).toBe(true);
    expect(data!.inspections[1].ticket).toBeTruthy();
    expect(data!.suspensions).toHaveLength(1);
    expect(data!.store.operating_status).toBe("suspended");
  });

  it("marks which inspections the viewing inspector carried out", async () => {
    const { inspector, store } = await storeWithHistory();
    const { data } = await db.rpc<History>(inspector, "get_store_inspection_history", { p_store_id: store.id });
    expect(data!.inspections.map((i) => i.conducted_by_viewer)).toEqual([false, true]);
  });

  it("returns an empty history for a store that was never inspected, and 'Store not found' for an unknown store", async () => {
    const { inspector, store } = await storeWithOwner();
    expect((await db.rpc<History>(inspector, "get_store_inspection_history", { p_store_id: store.id })).data!.inspections).toEqual([]);
    expect((await db.rpc(inspector, "get_store_inspection_history", { p_store_id: "00000000-0000-4000-8000-000000000000" })).error?.code).toBe("P0002");
  });

  it("AC21.1 gives a store owner the full history of their own store", async () => {
    const { owner, store } = await storeWithHistory();
    const { data, error } = await db.rpc<History>(owner, "get_store_inspection_history", { p_store_id: store.id });
    expect(error).toBeNull();
    expect(data!.inspections).toHaveLength(2);
  });

  it("AC21.2 refuses another owner's store, an unknown store and an unlinked store with the same authorization error", async () => {
    const { store } = await storeWithHistory(); const ownerB = await db.signUp("store_owner"); const inspector = await db.signUp("inspector");
    await db.rpc(inspector, "register_store_license", { p_license_number: "UNL-0100", p_name: "Unlinked" });
    const [unlinked] = await db.admin<{ id: string }>("select id from public.stores where license_number = 'UNL-0100'");
    for (const id of [store.id, "00000000-0000-4000-8000-000000000000", unlinked.id]) {
      const { error } = await db.rpc(ownerB, "get_store_inspection_history", { p_store_id: id });
      expect(error?.code).toBe("42501");
      expect(error?.message).toMatch(/not authorized to view this store's inspection history/);
    }
  });

  it("refuses anonymous visitors", async () => {
    const { store } = await storeWithOwner();
    expect((await db.rpc("anon", "get_store_inspection_history", { p_store_id: store.id })).error).not.toBeNull();
  });
});
