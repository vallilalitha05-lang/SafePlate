import { describe, expect, it } from "vitest";
import { availableDemoRoles, demoAccountFor, isDemoEmail, isDemoRole } from "@/lib/demo";

const configured = {
  DEMO_LOGIN_ENABLED: "true",
  DEMO_INSPECTOR_EMAIL: " inspector.demo@example.com ",
  DEMO_INSPECTOR_PASSWORD: "inspector-secret",
  DEMO_OWNER_EMAIL: "owner.demo@example.com",
  DEMO_OWNER_PASSWORD: "owner-secret",
};

describe("demo accounts", () => {
  it("are off unless DEMO_LOGIN_ENABLED is exactly true", () => {
    expect(availableDemoRoles({ ...configured, DEMO_LOGIN_ENABLED: undefined })).toEqual([]);
    expect(availableDemoRoles({ ...configured, DEMO_LOGIN_ENABLED: "1" })).toEqual([]);
    expect(availableDemoRoles(configured)).toEqual(["inspector", "store_owner"]);
  });

  it("offer only roles whose email and password are both set", () => {
    expect(availableDemoRoles({ ...configured, DEMO_OWNER_PASSWORD: "" })).toEqual(["inspector"]);
    expect(demoAccountFor("store_owner", { ...configured, DEMO_OWNER_EMAIL: undefined })).toBe(null);
  });

  it("trim the configured email", () => {
    expect(demoAccountFor("inspector", configured)?.email).toBe("inspector.demo@example.com");
  });

  it("recognise a signed-in demo account by email, ignoring case", () => {
    expect(isDemoEmail("Owner.Demo@Example.com", configured)).toBe(true);
    expect(isDemoEmail("someone@example.com", configured)).toBe(false);
    expect(isDemoEmail("owner.demo@example.com", { ...configured, DEMO_LOGIN_ENABLED: "false" })).toBe(false);
  });

  it("accept only the two app roles", () => {
    expect(isDemoRole("inspector")).toBe(true);
    expect(isDemoRole("admin")).toBe(false);
  });
});
