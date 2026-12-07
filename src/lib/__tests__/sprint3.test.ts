import { describe, expect, it } from "vitest";
import { forStore, resolveSelectedStore } from "@/lib/stores";
import { linkStoreErrorMessage } from "@/lib/supabase-errors";
import { normalizeLicenseNumber, registrationSuccessMessage, validateLicenseNumber, validateRole } from "@/lib/validation";

describe("validateRole", () => {
  // AC1.7 — Story 1: Register with a role
  it("rejects a registration with no role selected", () => {
    const result = validateRole(undefined);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.message).toMatch(/select a role/i);
  });

  it("accepts the inspector and store owner roles only", () => {
    expect(validateRole("inspector").valid).toBe(true);
    expect(validateRole("store_owner").valid).toBe(true);
    expect(validateRole("admin").valid).toBe(false);
  });
});

describe("registrationSuccessMessage", () => {
  // AC1.1 / AC1.2 — Story 1: Register with a role
  it("names the role the account was registered with", () => {
    expect(registrationSuccessMessage("inspector", false)).toMatch(/registered as an F&B inspector/i);
    expect(registrationSuccessMessage("store_owner", true)).toMatch(/registered as a store owner.*confirm your email/i);
  });
});

describe("validateLicenseNumber", () => {
  // AC3.1 / AC3.2 — Story 3: Link account to store
  it("normalizes spacing and case before comparing licence numbers", () => {
    expect(normalizeLicenseNumber("  fb 10234 ")).toBe("FB10234");
    expect(validateLicenseNumber(" fb-10234 ").valid).toBe(true);
  });

  it("rejects malformed licence numbers before any request is sent", () => {
    expect(validateLicenseNumber("").valid).toBe(false);
    expect(validateLicenseNumber("x").valid).toBe(false);
    expect(validateLicenseNumber("' OR 1=1--").valid).toBe(false);
  });
});

describe("linkStoreErrorMessage", () => {
  // AC3.2 / AC3.3 — Story 3: Link account to store
  it("explains an unknown licence number", () => {
    expect(linkStoreErrorMessage({ code: "P0002", message: "No store is registered under licence number X" })).toMatch(/no store is registered/i);
  });

  it("explains a store already linked to another owner", () => {
    expect(linkStoreErrorMessage({ code: "42501", message: "This store is already linked to another owner" })).toMatch(/another owner/i);
  });
});

describe("store switcher", () => {
  // AC3.4 — Story 3: Link account to store
  const stores = [{ id: "a" }, { id: "b" }];
  const tickets = [{ id: "t1", store_id: "a" }, { id: "t2", store_id: "b" }, { id: "t3", store_id: "a" }];

  it("shows only the selected store's tickets", () => {
    expect(forStore(tickets, resolveSelectedStore("b", stores)).map((ticket) => ticket.id)).toEqual(["t2"]);
  });

  it("shows every store when the selection is not one of the owner's stores", () => {
    expect(resolveSelectedStore("someone-elses-store", stores)).toBeUndefined();
    expect(forStore(tickets, undefined)).toHaveLength(3);
  });
});

describe("linkStoreErrorMessage after the 404 change", () => {
  // AC3.2 — the database now reports an unknown licence as PT404 (HTTP 404)
  it("explains an unknown licence number reported as PT404", () => {
    expect(linkStoreErrorMessage({ code: "PT404", message: "No store is registered under licence number X" })).toMatch(/no store is registered/i);
  });
});
