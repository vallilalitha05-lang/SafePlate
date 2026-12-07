/**
 * Shared demo accounts for presentations and grading. Credentials live only in
 * server environment variables (never NEXT_PUBLIC_), so the browser never sees
 * them. Demo sign-in is off unless DEMO_LOGIN_ENABLED is "true".
 *
 *   DEMO_LOGIN_ENABLED=true
 *   DEMO_INSPECTOR_EMAIL=...   DEMO_INSPECTOR_PASSWORD=...
 *   DEMO_OWNER_EMAIL=...       DEMO_OWNER_PASSWORD=...
 */
export type DemoRole = "inspector" | "store_owner";
export type DemoAccount = { role: DemoRole; email: string; password: string };
type Env = Record<string, string | undefined>;

const keys: Record<DemoRole, { email: string; password: string }> = {
  inspector: { email: "DEMO_INSPECTOR_EMAIL", password: "DEMO_INSPECTOR_PASSWORD" },
  store_owner: { email: "DEMO_OWNER_EMAIL", password: "DEMO_OWNER_PASSWORD" },
};

export function isDemoRole(value: unknown): value is DemoRole {
  return value === "inspector" || value === "store_owner";
}

/** The demo account for a role, or null when demo sign-in is off or not configured. */
export function demoAccountFor(role: DemoRole, env: Env = process.env): DemoAccount | null {
  if (env.DEMO_LOGIN_ENABLED !== "true") return null;
  const email = env[keys[role].email]?.trim();
  const password = env[keys[role].password];
  return email && password ? { role, email, password } : null;
}

/** Roles that have a working demo account, in the order the buttons appear. */
export function availableDemoRoles(env: Env = process.env): DemoRole[] {
  return (["inspector", "store_owner"] as const).filter((role) => demoAccountFor(role, env) !== null);
}

/** True when the signed-in email belongs to one of the configured demo accounts. */
export function isDemoEmail(email: string | null | undefined, env: Env = process.env): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (["inspector", "store_owner"] as const).some((role) => demoAccountFor(role, env)?.email.toLowerCase() === normalized);
}
