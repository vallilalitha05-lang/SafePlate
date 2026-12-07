import { beforeEach, describe, expect, it, vi } from "vitest";
import { getViewer } from "@/lib/auth";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
  state: { sub: undefined as string | undefined, profile: null as unknown },
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: mocks.state.sub ? { claims: { sub: mocks.state.sub, email: "ana@example.com" } } : null }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: mocks.state.profile }) }) }) }),
  }),
}));

describe("auth.ts — Stories 1–2: getViewer (role-based access)", () => {
  beforeEach(() => { mocks.redirect.mockClear(); mocks.state.sub = undefined; mocks.state.profile = null; });

  it("returns the signed-in user's name, role and email", async () => {
    mocks.state.sub = "u1"; mocks.state.profile = { full_name: "Ana", role: "inspector" };
    await expect(getViewer()).resolves.toEqual({ full_name: "Ana", role: "inspector", email: "ana@example.com" });
  });

  it("sends visitors who are not signed in to the home page", async () => {
    await expect(getViewer()).rejects.toThrow("redirect:/");
  });

  it("sends a user without a valid role to the home page", async () => {
    mocks.state.sub = "u1"; mocks.state.profile = { full_name: "X", role: "admin" };
    await expect(getViewer()).rejects.toThrow("redirect:/");
  });
});
