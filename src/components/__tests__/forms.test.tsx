// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RegisterForm } from "@/components/auth/register-form";
import { LoginForm } from "@/components/auth/login-form";
import { StoreLinkForm } from "@/components/dashboard/store-link-form";
import { RegisterStoreForm } from "@/components/dashboard/register-store-form";
import { InspectionChecklist } from "@/components/dashboard/inspection-checklist";
import { query, resetMocks, router, storageBucket, supabase } from "@/test/supabase-mock";

vi.mock("next/navigation", async () => (await import("@/test/supabase-mock")).navigationModule);
vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);

beforeEach(() => resetMocks());

describe("Stories 1–2: RegisterForm", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, { password = "Passw0rd!", confirm = "Passw0rd!" } = {}) {
    await user.type(screen.getByLabelText("Full name"), "Jordan Lee");
    await user.type(screen.getByLabelText("Email address"), "jordan@example.com");
    await user.type(screen.getByLabelText("Password"), password);
    await user.type(screen.getByLabelText("Confirm password"), confirm);
  }

  it("asks for a role when none is chosen and does not contact Supabase", async () => {
    const user = userEvent.setup(); render(<RegisterForm />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Select a role: F&B inspector or store owner.");
    expect(supabase.auth.signUp).not.toHaveBeenCalled();
  });

  it("refuses mismatched passwords before any request", async () => {
    const user = userEvent.setup(); render(<RegisterForm />);
    await user.click(screen.getAllByRole("radio")[0]);
    await fill(user, { confirm: "Passw0rd?" });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/passwords do not match/i);
    expect(supabase.auth.signUp).not.toHaveBeenCalled();
  });

  it("registers with the chosen role and opens that role's workspace", async () => {
    supabase.auth.signUp.mockResolvedValue({ data: { session: {}, user: { id: "u" } }, error: null });
    const user = userEvent.setup(); render(<RegisterForm />);
    const inspectorRadio = screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "inspector")!;
    await user.click(inspectorRadio);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/inspector?registered=1"));
    expect(supabase.auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ email: "jordan@example.com", options: { data: { full_name: "Jordan Lee", role: "inspector" } } }));
  });

  it("tells the user to confirm their email when Supabase requires it", async () => {
    supabase.auth.signUp.mockResolvedValue({ data: { session: null, user: { id: "u" } }, error: null });
    const user = userEvent.setup(); render(<RegisterForm />);
    await user.click(screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "store_owner")!);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Check your inbox to confirm your email/);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("AC1.3 says the email is already registered instead of promising a confirmation email", async () => {
    supabase.auth.signUp.mockResolvedValue({ data: { session: null, user: { id: "u", identities: [] } }, error: null });
    const user = userEvent.setup(); render(<RegisterForm />);
    await user.click(screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "store_owner")!);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("An account with this email address already exists. Sign in instead.");
    expect(screen.queryByText(/Check your inbox/)).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("Stories 1–2: LoginForm", () => {
  async function signIn() {
    const user = userEvent.setup(); render(<LoginForm />);
    await user.type(screen.getByLabelText("Email address"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "Passw0rd!");
    await user.click(screen.getByRole("button"));
  }

  it("shows an error for wrong credentials", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: "Invalid login" } });
    await signIn();
    expect(await screen.findByText("Invalid email or password. Please try again.")).toBeInTheDocument();
  });

  it("sends inspectors to /inspector and store owners to /owner", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    supabase.from.mockImplementation(() => query({ data: { role: "inspector" }, error: null }));
    await signIn();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/inspector"));
    resetMocks();
    document.body.innerHTML = "";
    supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    supabase.from.mockImplementation(() => query({ data: { role: "store_owner" }, error: null }));
    await signIn();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/owner"));
  });

  it("signs out again when the account has no profile yet", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    supabase.from.mockImplementation(() => query({ data: null, error: null }));
    await signIn();
    expect(await screen.findByText(/profile is still being prepared/)).toBeInTheDocument();
    expect(supabase.auth.signOut).toHaveBeenCalled();
  });
});

describe("Story 3: StoreLinkForm (owner links a store by licence number)", () => {
  async function link(license: string) {
    const user = userEvent.setup(); render(<StoreLinkForm />);
    await user.type(screen.getByLabelText("Store licence number"), license);
    await user.click(screen.getByRole("button"));
  }

  it("links the store and confirms by name", async () => {
    supabase.rpc.mockResolvedValue({ data: { name: "Corner Cafe" }, error: null });
    await link("fb-10234");
    expect(await screen.findByRole("status")).toHaveTextContent("Corner Cafe is now linked to your account.");
    expect(supabase.rpc).toHaveBeenCalledWith("link_store_by_license", { p_license_number: "FB-10234" });
  });

  it("explains an unknown licence number and a store linked to another owner", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "PT404", message: "No store" } });
    await link("FB-404");
    expect(await screen.findByRole("alert")).toHaveTextContent(/No store is registered under that licence number/);
    document.body.innerHTML = "";
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "This store is already linked to another owner" } });
    await link("FB-405");
    expect(await screen.findByRole("alert")).toHaveTextContent("That store is already linked to another owner's account.");
  });
});

describe("Story 3: RegisterStoreForm (inspector registers a licensed store)", () => {
  async function register(license: string, name: string) {
    const user = userEvent.setup(); render(<RegisterStoreForm />);
    await user.type(screen.getByLabelText("Licence number"), license);
    await user.type(screen.getByLabelText("Store name"), name);
    await user.click(screen.getByRole("button", { name: /Register store/ }));
  }

  it("registers the store and confirms it", async () => {
    await register("FB-1", "Harbor Street Bakery");
    expect(await screen.findByRole("status")).toHaveTextContent("Harbor Street Bakery is registered under licence FB-1");
    expect(supabase.rpc).toHaveBeenCalledWith("register_store_license", expect.objectContaining({ p_license_number: "FB-1", p_name: "Harbor Street Bakery" }));
  });

  it("explains a duplicate licence number", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "dup" } });
    await register("FB-2", "Harbor Street Bakery");
    expect(await screen.findByRole("alert")).toHaveTextContent("A store is already registered under licence FB-2.");
  });
});

describe("Stories 4–9: InspectionChecklist", () => {
  const stores = [
    { id: "s1", name: "Corner Cafe", address: null, license_number: "FB-1", linked: true },
    { id: "s2", name: "Unlinked Deli", address: null, license_number: "FB-2", linked: false },
  ];
  const items = 4;

  async function start(user: ReturnType<typeof userEvent.setup>) {
    supabase.rpc.mockResolvedValueOnce({ data: { id: "insp-1", store_id: "s1", status: "in_progress", started_at: "2026-11-16T15:00:00Z", inspector_name: "Ana" }, error: null });
    await user.click(screen.getByRole("button", { name: /Corner Cafe/ }));
    await screen.findByText("In progress");
  }

  it("starts an inspection for the chosen store and shows who started it and when", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} inspectorName="Ana" />);
    await start(user);
    expect(supabase.rpc).toHaveBeenCalledWith("start_inspection", { p_store_id: "s1" });
    expect(screen.getByText(/by Ana/)).toBeInTheDocument();
  });

  it("does not start an inspection of a store no owner has linked", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
    await user.click(screen.getByRole("button", { name: /Unlinked Deli/ }));
    expect(await screen.findByText(/has not been linked by its owner yet/)).toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("submits a passing inspection with every item marked", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
    await start(user);
    for (const button of screen.getAllByRole("button", { name: "Pass" })) await user.click(button);
    await user.click(screen.getByRole("button", { name: /Submit inspection/ }));
    expect(await screen.findByText("Inspection saved. You can begin another checklist when ready.")).toBeInTheDocument();
    const [, args] = supabase.rpc.mock.calls.find(([fn]) => fn === "submit_inspection")!;
    expect(args).toMatchObject({ p_inspection_id: "insp-1" });
    expect((args!.p_checklist as { result: string }[]).map((i) => i.result)).toEqual(Array(items).fill("pass"));
  });

  it("asks for every item to be marked, and for a comment and deadline on failed items", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
    await start(user);
    await user.click(screen.getAllByRole("button", { name: "Pass" })[0]);
    await user.click(screen.getByRole("button", { name: /Submit inspection/ }));
    expect(await screen.findByText(/Mark every checklist item before submitting/)).toBeInTheDocument();
    for (const button of screen.getAllByRole("button", { name: "Pass" }).slice(1)) await user.click(button);
    await user.click(screen.getAllByRole("button", { name: "Fail" })[1]);
    await user.type(screen.getByLabelText(/Comment/), "No soap");
    await user.click(screen.getByRole("button", { name: /Submit inspection/ }));
    expect(await screen.findByText(/Set a remediation deadline for every failed item/)).toBeInTheDocument();
    expect(supabase.rpc.mock.calls.some(([fn]) => fn === "submit_inspection")).toBe(false);
  });

  it("rejects an unsupported photo type for a failed item", async () => {
    const user = userEvent.setup({ applyAccept: false }); render(<InspectionChecklist stores={stores} />);
    await start(user);
    await user.click(screen.getAllByRole("button", { name: "Fail" })[0]);
    await user.upload(screen.getByLabelText(/Photo/), new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(await screen.findByText("Attach a JPEG, PNG or WebP image.")).toBeInTheDocument();
  });

  it("uploads a failed item's photo, and removes it again if the submission fails", async () => {
    supabase.rpc.mockImplementation(async (fn) => fn === "submit_inspection" ? { data: null, error: { code: "XX000", message: "boom" } } : { data: null, error: null });
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
    supabase.rpc.mockResolvedValueOnce({ data: { id: "insp-1", store_id: "s1", status: "in_progress", started_at: "2026-11-16T15:00:00Z", inspector_name: "Ana" }, error: null });
    await user.click(screen.getByRole("button", { name: /Corner Cafe/ }));
    await screen.findByText("In progress");
    const passes = screen.getAllByRole("button", { name: "Pass" });
    for (const button of passes.slice(1)) await user.click(button);
    await user.click(screen.getAllByRole("button", { name: "Fail" })[0]);
    await user.type(screen.getByLabelText(/Comment/), "Fridge at 9°C");
    await user.type(screen.getByLabelText(/Remediation deadline/), "2099-01-31");
    await user.upload(screen.getByLabelText(/Photo/), new File(["img"], "fridge.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: /Submit inspection/ }));
    expect(await screen.findByText("We could not save this inspection. Please try again.")).toBeInTheDocument();
    expect(storageBucket.upload).toHaveBeenCalledWith(expect.stringMatching(/^user-1\/.+\.jpg$/), expect.any(File), expect.anything());
    expect(storageBucket.remove).toHaveBeenCalledWith([storageBucket.upload.mock.calls[0][0]]);
  });

  it("resizes a large photo for a failed item before uploading it", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4032, height: 3024, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({ fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(new Blob([new Uint8Array(900 * 1024)], { type: "image/jpeg" })));
    try {
      const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
      await start(user);
      for (const button of screen.getAllByRole("button", { name: "Pass" }).slice(1)) await user.click(button);
      await user.click(screen.getAllByRole("button", { name: "Fail" })[0]);
      await user.type(screen.getByLabelText(/Comment/), "Fridge at 9°C");
      await user.type(screen.getByLabelText(/Remediation deadline/), "2099-01-31");
      await user.upload(screen.getByLabelText(/Photo/), new File([new Uint8Array(9 * 1024 * 1024)], "fridge.png", { type: "image/png" }));
      expect(await screen.findByText("Attached: fridge.jpg · 900 KB (resized from 9.0 MB)")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Submit inspection/ }));
      await screen.findByText(/Inspection saved/);
      const [path, uploaded] = storageBucket.upload.mock.calls[0];
      expect(path).toMatch(/^user-1\/.+\.jpg$/);
      expect((uploaded as File).type).toBe("image/jpeg");
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("discards an in-progress inspection", async () => {
    const user = userEvent.setup(); render(<InspectionChecklist stores={stores} />);
    await start(user);
    await user.click(screen.getByRole("button", { name: /Discard/ }));
    expect(await screen.findByText("Inspection discarded.")).toBeInTheDocument();
    expect(supabase.rpc).toHaveBeenCalledWith("discard_inspection", { p_inspection_id: "insp-1" });
  });
});
