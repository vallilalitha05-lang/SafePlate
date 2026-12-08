import { beforeAll, describe, expect, it } from "vitest";
import fc from "fast-check";
import { TestDb, fail, pass, type User } from "@/test/db";
import { isIsoDate, normalizeLicenseNumber, validateDeadline, validateEmail, validateLicenseNumber } from "@/lib/validation";
import { daysUntil, describeCountdown, formatDeadline } from "@/lib/deadlines";
import { filterStores, filterTickets, matchesQuery } from "@/lib/filters";
import { fitWithin } from "@/lib/photos";
import type { FlaggedItem } from "@/lib/evidence";

// Fuzz tests (property-based, with fast-check). Each property runs many
// generated inputs with a fixed seed, so a failure is reproducible. Inputs
// include random Unicode, malformed dates and random checklist JSON sent
// straight to the database functions, bypassing the forms.

const SEED = 20261207;
const runs = (numRuns: number) => ({ numRuns, seed: SEED });

/** Strings that tend to break parsers: Unicode letters and spaces, dashes, digits. */
const licenceLike = fc.string({
  unit: fc.oneof(
    fc.constantFrom("a", "F", "b", "0", "7", "-", " ", "\t", " ", " ", "ß", "ﬁ", "ǆ", "ı", "İ", "Ｆ", "１", "é"),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }),
  ),
  maxLength: 14,
});

/** Deadline-like strings: real dates, impossible dates, other formats and junk. */
const deadlineLike = fc.oneof(
  fc.date({ min: new Date("1990-01-01"), max: new Date("2200-12-31"), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10)),
  fc.tuple(fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 0, max: 13 }), fc.integer({ min: 0, max: 32 }))
    .map(([y, m, d]) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`),
  fc.constantFrom("tomorrow", "20991231", "2099-1-5", "2099/01/05", "9999-12-31", " 2099-01-01", "2099-01-01T00:00"),
  fc.string(),
);

describe("Fuzz: pure helpers never throw and keep their invariants", () => {
  it("deadline helpers accept any text", () => {
    fc.assert(fc.property(fc.option(fc.string()), fc.string(), (deadline, today) => {
      expect(typeof describeCountdown(daysUntil(deadline, today))).toBe("string");
      expect(typeof formatDeadline(deadline)).toBe("string");
    }), runs(3000));
  });

  it("validateDeadline only accepts real YYYY-MM-DD dates on or after today", () => {
    fc.assert(fc.property(deadlineLike, (deadline) => {
      const result = validateDeadline(deadline, "2026-12-07");
      if (result.valid) {
        expect(isIsoDate(deadline)).toBe(true);
        expect(deadline >= "2026-12-07").toBe(true);
      }
    }), runs(5000));
  });

  it("isIsoDate agrees with the calendar", () => {
    fc.assert(fc.property(fc.date({ min: new Date("0001-01-01"), max: new Date("9999-12-31"), noInvalidDate: true }), (date) => {
      expect(isIsoDate(date.toISOString().slice(0, 10))).toBe(true);
    }), runs(3000));
    for (const bad of ["2099-02-30", "2100-02-29", "2099-13-01", "2099-00-10", "2099-1-5", "tomorrow", "20991231", ""]) expect(isIsoDate(bad)).toBe(false);
    expect(isIsoDate("2096-02-29")).toBe(true);
  });

  it("validateEmail and validateLicenseNumber accept any text", () => {
    fc.assert(fc.property(fc.string({ unit: "grapheme" }), (text) => {
      validateEmail(text);
      validateLicenseNumber(text);
      expect(normalizeLicenseNumber(normalizeLicenseNumber(text))).toBe(normalizeLicenseNumber(text)); // idempotent
    }), runs(3000));
  });

  it("search returns a subset, empty search returns everything, and results are stable", () => {
    const store = fc.record({ name: fc.string(), address: fc.option(fc.string()), license_number: fc.option(fc.string()), operating_status: fc.constantFrom("active", "suspended"), linked: fc.boolean() });
    fc.assert(fc.property(fc.array(store, { maxLength: 15 }), fc.string({ unit: "grapheme" }), (stores, query) => {
      const shown = filterStores(stores, query);
      expect(shown.every((s) => stores.includes(s))).toBe(true);
      expect(filterStores(shown, query)).toEqual(shown);
      expect(filterStores(stores, "")).toEqual(stores);
    }), runs(2000));
    const item = fc.record({ item: fc.string(), comment: fc.option(fc.string()), remediation_deadline: fc.option(fc.string()), photo_path: fc.constant(null), status: fc.constantFrom("open", "overdue", "resolved", "pending_inspector_review") }) as fc.Arbitrary<FlaggedItem>;
    const ticket = fc.record({ status: fc.constantFrom("open", "resolved"), storeName: fc.string(), flagged_items: fc.array(item, { maxLength: 4 }) });
    fc.assert(fc.property(fc.array(ticket, { maxLength: 10 }), fc.string(), fc.constantFrom("all", "open", "overdue", "resolved") as fc.Arbitrary<"all" | "open" | "overdue" | "resolved">, (tickets, query, status) => {
      const shown = filterTickets(tickets, query, status);
      expect(shown.every((t) => tickets.includes(t))).toBe(true);
      expect(filterTickets(tickets, query, "all").length).toBeGreaterThanOrEqual(shown.length);
    }), runs(2000));
    fc.assert(fc.property(fc.array(fc.option(fc.string())), (fields) => { expect(matchesQuery(fields, "  ")).toBe(true); }), runs(500));
  });

  it("photo resizing never enlarges, never exceeds the limit and keeps at least 1 px", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 50000 }), fc.integer({ min: 1, max: 50000 }), fc.integer({ min: 1, max: 8192 }), (width, height, max) => {
      const size = fitWithin(width, height, max);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(Math.max(max, Math.max(width, height) <= max ? Math.max(width, height) : max));
      expect(size.width).toBeLessThanOrEqual(width);
      expect(size.height).toBeLessThanOrEqual(height);
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(1);
    }), runs(5000));
  });
});

describe("Fuzz: database functions with random input", () => {
  let db: TestDb;
  let inspector: User;
  let owner: User;
  beforeAll(async () => {
    db = await TestDb.create();
    inspector = await db.signUp("inspector");
    owner = await db.signUp("store_owner");
  });

  it("the form and the database agree on which licence numbers are valid", async () => {
    await fc.assert(fc.asyncProperty(licenceLike, async (licence) => {
      const { error } = await db.rpc(inspector, "register_store_license", { p_license_number: licence, p_name: "Fuzz Store" });
      const acceptedByDatabase = !error || error.code === "23505"; // 23505: valid but already registered
      expect({ licence, form: validateLicenseNumber(licence).valid }).toEqual({ licence, form: acceptedByDatabase });
    }), runs(400));
  });

  it("link_store_by_license only ever answers with its documented errors", async () => {
    await fc.assert(fc.asyncProperty(fc.string({ unit: "grapheme", maxLength: 60 }), async (licence) => {
      const { error } = await db.rpc(owner, "link_store_by_license", { p_license_number: licence });
      if (error) expect(["PT404", "P0001", "42501"]).toContain(error.code);
    }), runs(300));
  });

  it("submit_inspection with random checklists either succeeds or refuses cleanly, and the daily deadline check keeps working", async () => {
    const store = await db.linkedStore(inspector, owner);
    const entry = fc.record({
      item: fc.oneof(fc.string(), fc.constantFrom("Handwash", "Fridge")),
      result: fc.oneof(fc.constantFrom("pass", "fail"), fc.string()),
      comment: fc.option(fc.string()),
      remediation_deadline: fc.option(deadlineLike),
      photo_path: fc.constant(null),
    }, { requiredKeys: [] });
    await fc.assert(fc.asyncProperty(fc.array(entry, { maxLength: 4 }), fc.option(fc.string({ maxLength: 1200 })), async (checklist, notes) => {
      const started = await db.rpc<{ id: string }>(inspector, "start_inspection", { p_store_id: store.id });
      const { error } = await db.rpc(inspector, "submit_inspection", { p_inspection_id: started.data!.id, p_checklist: checklist, p_notes: notes });
      if (error) {
        expect(["22023", "P0001"]).toContain(error.code);
        await db.rpc(inspector, "discard_inspection", { p_inspection_id: started.data!.id });
      }
      // Whatever was saved, the daily job must still run for every store.
      await expect(db.admin("select private.run_deadline_check()")).resolves.toBeDefined();
    }), runs(250));
  });

  it("regression: a failed item with an impossible deadline is refused", async () => {
    const store = await db.linkedStore(inspector, owner);
    for (const deadline of ["2099-02-30", "tomorrow", "20991231", "2099-1-5"]) {
      const { error } = await db.inspect(inspector, store.id, [fail("Handwash", deadline), pass("Fridge")]);
      expect(error?.message).toMatch(/remediation deadline/);
      await db.admin("delete from public.inspections where store_id = $1 and status = 'in_progress'", [store.id]);
    }
    await expect(db.admin("select private.run_deadline_check()")).resolves.toBeDefined();
  });
});
