import { vi } from "vitest";

/**
 * Fakes for component tests: the browser Supabase client, the server Supabase
 * client and Next.js navigation. Test files register them with
 *   vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);
 * and set return values per test on `supabase` / `server`.
 */
type Result = { data?: unknown; error?: { code?: string; message: string; statusCode?: string } | null };

export const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() };

export const storageBucket = {
  upload: vi.fn<(path: string, file: unknown, options?: unknown) => Promise<Result>>(),
  remove: vi.fn<(paths: string[]) => Promise<Result>>(),
  createSignedUrls: vi.fn<(paths: string[], expires: number) => Promise<Result>>(),
};

/** A chainable stand-in for supabase.from(table).select(...).eq(...)...; resolves to `result`. */
export function query(result: Result) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "in", "order", "limit", "neq"]) chain[method] = vi.fn(() => chain);
  chain.single = vi.fn(async () => result);
  chain.maybeSingle = vi.fn(async () => result);
  chain.then = (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

function makeClient() {
  return {
    auth: {
      signUp: vi.fn<(args: unknown) => Promise<Result>>(),
      signInWithPassword: vi.fn<(args: unknown) => Promise<Result>>(),
      signOut: vi.fn(async () => ({ error: null })),
      getUser: vi.fn<() => Promise<Result>>(),
      getClaims: vi.fn<() => Promise<Result>>(),
    },
    rpc: vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<Result>>(),
    from: vi.fn<(table: string) => unknown>(),
    storage: { from: vi.fn((bucket: string) => { void bucket; return storageBucket; }) },
  };
}

export const supabase = makeClient();
export const server = makeClient();

export const redirect = vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT:${path}`); });

export function resetMocks() {
  for (const client of [supabase, server]) {
    client.auth.signUp.mockReset(); client.auth.signInWithPassword.mockReset(); client.auth.signOut.mockClear();
    client.auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    client.auth.getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });
    client.rpc.mockReset().mockResolvedValue({ data: null, error: null });
    client.from.mockReset().mockImplementation(() => query({ data: null, error: null }));
  }
  storageBucket.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  storageBucket.remove.mockReset().mockResolvedValue({ data: [], error: null });
  storageBucket.createSignedUrls.mockReset().mockResolvedValue({ data: [], error: null });
  for (const fn of Object.values(router)) fn.mockClear();
  redirect.mockClear();
}

export const clientModule = { createClient: () => supabase };
export const serverModule = { createClient: async () => server };
export const navigationModule = {
  useRouter: () => router,
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect,
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
};
