import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

/**
 * Test database: the real supabase/schema.sql running in PGlite (Postgres in
 * WebAssembly), on top of small stand-ins for the parts Supabase provides —
 * the `anon` / `authenticated` roles, `auth.users` and `auth.uid()`, and the
 * storage tables. Calls made `as(user)` run as the `authenticated` role with
 * that user's id, so row-level security and function checks apply exactly as
 * they do for a signed-in user on Supabase.
 */
const supabaseStandIns = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema public, storage, auth to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`;

const schema = readFileSync(fileURLToPath(new URL("../../supabase/schema.sql", import.meta.url)), "utf8");

export type DbError = { code?: string; message: string };
export type DbResult<T> = { data: T | null; error: DbError | null };
export type User = { id: string; role: "inspector" | "store_owner"; name: string };

let counter = 0;
const uuid = (prefix: number) => `00000000-0000-4000-8000-${String(prefix).padStart(4, "0")}${String(++counter).padStart(8, "0")}`;

export class TestDb {
  private constructor(readonly pg: PGlite) {}

  static async create() {
    const pg = new PGlite();
    await pg.exec(supabaseStandIns);
    await pg.exec(schema);
    return new TestDb(pg);
  }

  close() {
    return this.pg.close();
  }

  /** Signs up a user the way Supabase Auth does (the profile is created by trigger). */
  async signUp(role: User["role"], name = role === "inspector" ? "Inspector" : "Owner"): Promise<User> {
    const id = uuid(role === "inspector" ? 1 : 2);
    await this.pg.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [id, JSON.stringify({ role, full_name: name })]);
    return { id, role, name };
  }

  /** Runs `sql` as the given signed-in user (or as an anonymous visitor). */
  async as<T = Record<string, unknown>>(user: User | "anon", sql: string, params: unknown[] = []): Promise<DbResult<T[]>> {
    await this.pg.exec(user === "anon" ? "set role anon" : "set role authenticated");
    await this.pg.query("select set_config('request.jwt.claim.sub', $1, false)", [user === "anon" ? "" : user.id]);
    try {
      const result = await this.pg.query<T>(sql, params);
      return { data: result.rows, error: null };
    } catch (error) {
      const e = error as { code?: string; message: string };
      return { data: null, error: { code: e.code, message: e.message } };
    } finally {
      await this.pg.exec("reset role");
      await this.pg.query("select set_config('request.jwt.claim.sub', '', false)");
    }
  }

  /** Calls a public function as a user, with named arguments like supabase.rpc(). */
  async rpc<T = unknown>(user: User | "anon", fn: string, args: Record<string, unknown> = {}): Promise<DbResult<T>> {
    const names = Object.keys(args);
    const call = `select public.${fn}(${names.map((name, i) => `${name} => $${i + 1}`).join(", ")}) as result`;
    const { data, error } = await this.as<{ result: T }>(user, call, names.map((name) => args[name]));
    return { data: data ? data[0].result : null, error };
  }

  /** Runs SQL as the database owner (test setup and inspection only). */
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return (await this.pg.query<T>(sql, params)).rows;
  }

  /** Today's date as the app sees it (US Central). */
  async today() {
    const [row] = await this.admin<{ d: string }>("select private.business_today()::text as d");
    return row.d;
  }

  async addDays(days: number) {
    const [row] = await this.admin<{ d: string }>("select (private.business_today() + $1::int)::text as d", [days]);
    return row.d;
  }

  // ---- scenario helpers ---------------------------------------------------

  /** An inspector registers a licensed store and an owner links it. */
  async linkedStore(inspector: User, owner: User, license = `SP-${++counter}`, name = "Store A") {
    const registered = await this.rpc<{ id: string }>(inspector, "register_store_license", { p_license_number: license, p_name: name });
    if (registered.error) throw new Error(registered.error.message);
    const linked = await this.rpc(owner, "link_store_by_license", { p_license_number: license });
    if (linked.error) throw new Error(linked.error.message);
    return { id: registered.data!.id, license };
  }

  /** Starts and submits an inspection; failed items need a comment and deadline. */
  async inspect(inspector: User, storeId: string, checklist: object[], notes?: string) {
    const started = await this.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: storeId });
    if (started.error) throw new Error(started.error.message);
    const submitted = await this.rpc(inspector, "submit_inspection", { p_inspection_id: started.data!.id, p_checklist: JSON.stringify(checklist), p_notes: notes ?? null });
    return { inspectionId: started.data!.id, ...submitted };
  }

  async ticketFor(inspectionId: string) {
    const [ticket] = await this.admin<{ id: string; flagged_items: Record<string, unknown>[]; status: string }>(
      "select id, flagged_items, status from public.remediation_tickets where inspection_id = $1", [inspectionId]);
    return ticket;
  }

  async item(ticketId: string, item: string) {
    const [row] = await this.admin<{ item: Record<string, unknown> }>(
      "select i as item from public.remediation_tickets t, jsonb_array_elements(t.flagged_items) i where t.id = $1 and i->>'item' = $2", [ticketId, item]);
    return row?.item;
  }

  /** Uploads an evidence photo object as the owner (subject to storage policies). */
  async uploadEvidence(owner: User, ticketId: string, file = `${++counter}.jpg`) {
    const path = `${owner.id}/${ticketId}/${file}`;
    const result = await this.as(owner, "insert into storage.objects (bucket_id, name, owner_id) values ('remediation-evidence', $1, $2)", [path, owner.id]);
    return { path, error: result.error };
  }
}

export const fail = (item: string, deadline: string, comment = "Needs fixing") => ({ item, result: "fail", comment, remediation_deadline: deadline, photo_path: null });
export const pass = (item: string) => ({ item, result: "pass", comment: null, remediation_deadline: null, photo_path: null });
