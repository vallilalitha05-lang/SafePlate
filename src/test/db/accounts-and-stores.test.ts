import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDb } from "@/test/db";

let db: TestDb;
beforeAll(async () => { db = await TestDb.create(); });
afterAll(async () => { await db.close(); });

describe("Story 1–2: registration and roles (handle_new_user)", () => {
  it("creates a profile with the chosen role and name", async () => {
    const owner = await db.signUp("store_owner", "Ana Owner");
    const { data } = await db.as(owner, "select full_name, role from public.profiles");
    expect(data).toEqual([{ full_name: "Ana Owner", role: "store_owner" }]);
  });

  it("refuses a registration with no role", async () => {
    await expect(db.admin("insert into auth.users values (gen_random_uuid(), '{}'::jsonb)")).rejects.toThrow(/role is required/i);
  });

  it("refuses a role other than inspector or store owner", async () => {
    await expect(db.admin(`insert into auth.users values (gen_random_uuid(), '{"role":"admin"}'::jsonb)`)).rejects.toThrow(/inspector or store_owner/i);
  });

  it("lets each user read only their own profile", async () => {
    const a = await db.signUp("store_owner"); await db.signUp("inspector");
    const { data } = await db.as(a, "select id from public.profiles");
    expect(data).toEqual([{ id: a.id }]);
  });
});

describe("Story 3: licensed stores (register_store_license, link_store_by_license)", () => {
  it("lets an inspector register a licensed store with no owner yet", async () => {
    const inspector = await db.signUp("inspector");
    const { data, error } = await db.rpc<{ id: string }>(inspector, "register_store_license", { p_license_number: "reg-0001", p_name: "Main St Deli", p_address: "1 Main St" });
    expect(error).toBeNull();
    const [store] = await db.admin<{ license_number: string; owner_id: string | null }>("select license_number, owner_id from public.stores where id = $1", [data!.id]);
    expect(store).toEqual({ license_number: "REG-0001", owner_id: null });
  });

  it("refuses store registration by a store owner", async () => {
    const owner = await db.signUp("store_owner");
    const { error } = await db.rpc(owner, "register_store_license", { p_license_number: "REG-0002", p_name: "Deli" });
    expect(error?.code).toBe("42501");
  });

  it("refuses a malformed licence number, a short name and a duplicate licence", async () => {
    const inspector = await db.signUp("inspector");
    expect((await db.rpc(inspector, "register_store_license", { p_license_number: "!!", p_name: "Deli" })).error?.code).toBe("22023");
    expect((await db.rpc(inspector, "register_store_license", { p_license_number: "REG-0003", p_name: "D" })).error?.code).toBe("22023");
    await db.rpc(inspector, "register_store_license", { p_license_number: "REG-0004", p_name: "Deli" });
    expect((await db.rpc(inspector, "register_store_license", { p_license_number: "reg-0004", p_name: "Other" })).error?.code).toBe("23505");
  });

  it("links a store to the owner who enters its licence number, ignoring case and spaces", async () => {
    const inspector = await db.signUp("inspector"); const owner = await db.signUp("store_owner");
    await db.rpc(inspector, "register_store_license", { p_license_number: "LNK-0001", p_name: "Corner Cafe" });
    const { error } = await db.rpc(owner, "link_store_by_license", { p_license_number: "  lnk-0001 " });
    expect(error).toBeNull();
    const { data } = await db.as(owner, "select name from public.stores");
    expect(data).toEqual([{ name: "Corner Cafe" }]);
  });

  it("refuses an unknown licence number", async () => {
    const owner = await db.signUp("store_owner");
    expect((await db.rpc(owner, "link_store_by_license", { p_license_number: "NOPE-999" })).error?.code).toBe("P0002");
  });

  it("refuses a store already linked to another owner, and re-linking your own", async () => {
    const inspector = await db.signUp("inspector"); const a = await db.signUp("store_owner"); const b = await db.signUp("store_owner");
    const store = await db.linkedStore(inspector, a);
    expect((await db.rpc(b, "link_store_by_license", { p_license_number: store.license })).error?.code).toBe("42501");
    expect((await db.rpc(a, "link_store_by_license", { p_license_number: store.license })).error?.code).toBe("P0001");
  });

  it("refuses linking by an inspector", async () => {
    const inspector = await db.signUp("inspector");
    await db.rpc(inspector, "register_store_license", { p_license_number: "LNK-0002", p_name: "Deli" });
    expect((await db.rpc(inspector, "link_store_by_license", { p_license_number: "LNK-0002" })).error?.code).toBe("42501");
  });

  it("shows owners only their own stores and inspectors every store", async () => {
    const inspector = await db.signUp("inspector"); const a = await db.signUp("store_owner"); const b = await db.signUp("store_owner");
    const sa = await db.linkedStore(inspector, a); const sb = await db.linkedStore(inspector, b);
    const owned = await db.as<{ id: string }>(a, "select id from public.stores");
    expect(owned.data!.map((s) => s.id)).toEqual([sa.id]);
    const all = await db.as<{ id: string }>(inspector, "select id from public.stores where id in ($1, $2)", [sa.id, sb.id]);
    expect(all.data).toHaveLength(2);
  });

  it("lets owners rename their store but not create stores or change status or licence", async () => {
    const inspector = await db.signUp("inspector"); const owner = await db.signUp("store_owner");
    const store = await db.linkedStore(inspector, owner);
    expect((await db.as(owner, "update public.stores set name = 'Renamed Deli' where id = $1", [store.id])).error).toBeNull();
    expect((await db.as(owner, "insert into public.stores (name, license_number) values ('New', 'NEW-001')")).error).not.toBeNull();
    expect((await db.as(owner, "update public.stores set operating_status = 'active' where id = $1", [store.id])).error).not.toBeNull();
    expect((await db.as(owner, "update public.stores set license_number = 'HACK-01' where id = $1", [store.id])).error).not.toBeNull();
  });

  it("gives anonymous visitors no access to stores or profiles", async () => {
    expect((await db.as("anon", "select * from public.stores")).error).not.toBeNull();
    expect((await db.as("anon", "select * from public.profiles")).data ?? []).toHaveLength(0);
  });
});
