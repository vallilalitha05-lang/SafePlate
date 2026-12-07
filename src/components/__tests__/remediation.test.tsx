// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EvidenceUploadForm } from "@/components/dashboard/evidence-upload-form";
import { ReviewDecisionForm } from "@/components/dashboard/review-decision-form";
import { VerifyInPersonButton } from "@/components/dashboard/verify-in-person-button";
import { LiftSuspensionForm, SuspendStoreForm } from "@/components/dashboard/suspend-store-form";
import { OwnerNotifications } from "@/components/dashboard/owner-notifications";
import { InspectorNotifications } from "@/components/dashboard/inspector-notifications";
import type { NotificationView } from "@/lib/notifications";
import { resetMocks, router, storageBucket, supabase } from "@/test/supabase-mock";

vi.mock("next/navigation", async () => (await import("@/test/supabase-mock")).navigationModule);
vi.mock("@/lib/supabase/client", async () => (await import("@/test/supabase-mock")).clientModule);

beforeEach(() => resetMocks());

const jpeg = () => new File(["img"], "fix.jpg", { type: "image/jpeg" });
const rpcCalls = (fn: string) => supabase.rpc.mock.calls.filter(([name]) => name === fn);

describe("Story 12: EvidenceUploadForm", () => {
  async function submit(file = jpeg(), note = "Soap refilled") {
    const user = userEvent.setup({ applyAccept: false });
    render(<EvidenceUploadForm ticketId="t1" item="Handwash" index={0} hasEvidence={false} />);
    await user.upload(screen.getByLabelText(/Evidence photo/), file);
    if (note) await user.type(screen.getByLabelText(/Note for the inspector/), note);
    await user.click(screen.getByRole("button", { name: /Submit for inspector review/ }));
    return user;
  }

  it("AC12.1 uploads the photo to the owner's folder for the ticket and submits it for review", async () => {
    supabase.rpc.mockResolvedValue({ data: { status: "pending_inspector_review", resolved_late: false }, error: null });
    await submit();
    expect(await screen.findByRole("status")).toHaveTextContent("Evidence submitted. This item is now pending inspector review.");
    const path = storageBucket.upload.mock.calls[0][0];
    expect(path).toMatch(/^user-1\/t1\/.+\.jpg$/);
    expect(supabase.rpc).toHaveBeenCalledWith("submit_ticket_evidence", { p_ticket_id: "t1", p_item: "Handwash", p_photo_path: path, p_note: "Soap refilled" });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("AC12.2 tells the owner when evidence was submitted after the deadline", async () => {
    supabase.rpc.mockResolvedValue({ data: { status: "pending_inspector_review", resolved_late: true }, error: null });
    await submit();
    expect(await screen.findByRole("status")).toHaveTextContent(/marked resolved late/);
  });

  it("AC12.3 shows the authorization error when the database refuses a non-owner", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "You are not authorized to submit evidence for this ticket" } });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("You are not authorized to submit evidence for this ticket.");
  });

  it("AC12.3 shows the authorization error when storage refuses the upload", async () => {
    storageBucket.upload.mockResolvedValue({ data: null, error: { statusCode: "403", message: "new row violates row-level security policy" } });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("You are not authorized to submit evidence for this ticket.");
    expect(rpcCalls("submit_ticket_evidence")).toHaveLength(0);
  });

  it("rejects an unsupported file type and a photo over 5 MB", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<EvidenceUploadForm ticketId="t1" item="Handwash" index={0} hasEvidence={false} />);
    await user.upload(screen.getByLabelText(/Evidence photo/), new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Attach a JPEG, PNG or WebP image.");
    await user.upload(screen.getByLabelText(/Evidence photo/), new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This photo is still over 5 MB after resizing. Try a smaller photo.");
  });

  it("resizes a large phone photo before uploading it, and says so", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4032, height: 3024, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({ fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(new Blob([new Uint8Array(1258291)], { type: "image/jpeg" })));
    supabase.rpc.mockResolvedValue({ data: { status: "pending_inspector_review", resolved_late: false }, error: null });
    try {
      const user = userEvent.setup();
      render(<EvidenceUploadForm ticketId="t1" item="Handwash" index={0} hasEvidence={false} />);
      await user.upload(screen.getByLabelText(/Evidence photo/), new File([new Uint8Array(8.4 * 1024 * 1024)], "IMG_0042.jpeg", { type: "image/jpeg" }));
      expect(await screen.findByText("Selected: IMG_0042.jpg · 1.2 MB (resized from 8.4 MB)")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Submit for inspector review/ }));
      await screen.findByRole("status");
      const [path, uploaded, options] = storageBucket.upload.mock.calls[0];
      expect(path).toMatch(/\.jpg$/);
      expect((uploaded as File).size).toBe(1258291);
      expect(options).toMatchObject({ contentType: "image/jpeg" });
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("asks for a photo before submitting", async () => {
    const user = userEvent.setup();
    render(<EvidenceUploadForm ticketId="t1" item="Handwash" index={0} hasEvidence={false} />);
    await user.click(screen.getByRole("button", { name: /Submit for inspector review/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a photo showing the fix before submitting.");
    expect(storageBucket.upload).not.toHaveBeenCalled();
  });

  it("removes the uploaded photo again when the submission fails", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "Upload an evidence photo" } });
    await submit();
    await screen.findByRole("alert");
    await waitFor(() => expect(storageBucket.remove).toHaveBeenCalledWith([storageBucket.upload.mock.calls[0][0]]));
  });
});

describe("Stories 14–16: ReviewDecisionForm", () => {
  const renderForm = () => render(<ReviewDecisionForm ticketId="t1" item="Handwash" index={0} />);
  const reason = () => screen.getByLabelText(/Reason \/ feedback for the store owner/);

  it("Story 15: approves the fix and confirms the owner was notified", async () => {
    supabase.rpc.mockResolvedValue({ data: { item_status: "resolved", ticket_status: "open" }, error: null });
    const user = userEvent.setup(); renderForm();
    await user.click(screen.getByRole("button", { name: /Approve fix/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Approved. The issue is resolved and the store owner has been notified.");
    expect(supabase.rpc).toHaveBeenCalledWith("review_ticket_evidence", expect.objectContaining({ p_ticket_id: "t1", p_item: "Handwash", p_decision: "resolved" }));
  });

  it("Story 15: says when approving closes the whole ticket", async () => {
    supabase.rpc.mockResolvedValue({ data: { item_status: "resolved", ticket_status: "resolved" }, error: null });
    const user = userEvent.setup(); renderForm();
    await user.click(screen.getByRole("button", { name: /Approve fix/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(/the ticket is closed/);
  });

  it("AC16.2 blocks a rejection without a reason, focuses the reason field and sends nothing", async () => {
    const user = userEvent.setup(); renderForm();
    await user.click(screen.getByRole("button", { name: /Reject fix…/ }));
    fireEvent.change(screen.getByLabelText(/Follow-up physical inspection/), { target: { value: "2099-01-01T10:00" } });
    await user.click(screen.getByRole("button", { name: /Reject and schedule re-inspection/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Provide a reason for rejecting this fix.");
    expect(reason()).toHaveFocus();
    expect(reason()).toHaveAttribute("aria-invalid", "true");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("AC16.1 rejects with a reason and a future follow-up time", async () => {
    supabase.rpc.mockResolvedValue({ data: { item_status: "re_inspection_required", ticket_status: "open" }, error: null });
    const user = userEvent.setup(); renderForm();
    await user.type(reason(), "Thermometer not visible");
    await user.click(screen.getByRole("button", { name: /Reject fix…/ }));
    fireEvent.change(screen.getByLabelText(/Follow-up physical inspection/), { target: { value: "2099-01-01T10:00" } });
    await user.click(screen.getByRole("button", { name: /Reject and schedule re-inspection/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Fix rejected. A follow-up inspection is scheduled/);
    expect(supabase.rpc).toHaveBeenCalledWith("review_ticket_evidence", expect.objectContaining({ p_decision: "re_inspection", p_comment: "Thermometer not visible", p_follow_up_at: new Date("2099-01-01T10:00").toISOString() }));
  });

  it("AC16.3 refuses a follow-up time in the past", async () => {
    const user = userEvent.setup(); renderForm();
    await user.type(reason(), "Blurry");
    await user.click(screen.getByRole("button", { name: /Reject fix…/ }));
    fireEvent.change(screen.getByLabelText(/Follow-up physical inspection/), { target: { value: "2000-01-01T10:00" } });
    await user.click(screen.getByRole("button", { name: /Reject and schedule re-inspection/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a future date and time for the follow-up inspection.");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("requests new evidence only with feedback, optionally with a new deadline", async () => {
    supabase.rpc.mockResolvedValue({ data: { item_status: "open", ticket_status: "open" }, error: null });
    const user = userEvent.setup(); renderForm();
    await user.click(screen.getByRole("button", { name: /Request new evidence…/ }));
    await user.click(screen.getByRole("button", { name: /Send back for new evidence/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Explain what the store owner still needs to show/);
    await user.type(reason(), "Clearer photo please");
    fireEvent.change(screen.getByLabelText(/New deadline/), { target: { value: "2099-02-01" } });
    await user.click(screen.getByRole("button", { name: /Send back for new evidence/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("New evidence requested.");
    expect(supabase.rpc).toHaveBeenCalledWith("review_ticket_evidence", expect.objectContaining({ p_decision: "not_resolved", p_new_deadline: "2099-02-01" }));
  });

  it("shows the authorization error when someone other than the issuing inspector decides", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "nope" } });
    const user = userEvent.setup(); renderForm();
    await user.click(screen.getByRole("button", { name: /Approve fix/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You are not authorized to review evidence for this ticket.");
  });
});

describe("Story 16: VerifyInPersonButton", () => {
  it("approves the item after the follow-up visit with an optional on-site note", async () => {
    const user = userEvent.setup();
    render(<VerifyInPersonButton ticketId="t1" item="Fridge" />);
    await user.type(screen.getByLabelText(/On-site note/), "Verified: 4°C");
    await user.click(screen.getByRole("button", { name: /Verified in person – approve fix/ }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("review_ticket_evidence", { p_ticket_id: "t1", p_item: "Fridge", p_decision: "resolved", p_comment: "Verified: 4°C" }));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("Story 18: SuspendStoreForm and LiftSuspensionForm", () => {
  it("requires a reason before suspending, then suspends and confirms", async () => {
    const user = userEvent.setup();
    render(<SuspendStoreForm stores={[{ id: "s1", name: "Corner Cafe" }]} idPrefix="t" />);
    await user.selectOptions(screen.getByLabelText("Store"), "s1");
    await user.click(screen.getByRole("button", { name: /Suspend store/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Provide a reason for suspending this store/);
    expect(supabase.rpc).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Reason for suspension/), "Overdue handwash issue");
    await user.click(screen.getByRole("button", { name: /Suspend store/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Corner Cafe is now suspended.");
    expect(supabase.rpc).toHaveBeenCalledWith("suspend_store", { p_store_id: "s1", p_reason: "Overdue handwash issue", p_ticket_id: null, p_item: null });
  });

  it("pre-fills and links an overdue issue when suspending from it", async () => {
    const user = userEvent.setup();
    render(<SuspendStoreForm storeId="s1" storeName="Corner Cafe" ticketId="t9" item="Fridge" defaultReason="Overdue issue: Fridge" idPrefix="o" />);
    await user.click(screen.getByRole("button", { name: /Suspend store/ }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("suspend_store", { p_store_id: "s1", p_reason: "Overdue issue: Fridge", p_ticket_id: "t9", p_item: "Fridge" }));
  });

  it("shows that only inspectors can suspend", async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "no" } });
    const user = userEvent.setup();
    render(<SuspendStoreForm storeId="s1" storeName="Corner Cafe" defaultReason="x" idPrefix="o" />);
    await user.click(screen.getByRole("button", { name: /Suspend store/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only inspectors can suspend a store.");
  });

  it("requires a reason to lift a suspension, then lifts it", async () => {
    const user = userEvent.setup();
    render(<LiftSuspensionForm storeId="s1" storeName="Corner Cafe" idPrefix="l" />);
    await user.click(screen.getByRole("button", { name: /Lift suspension/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Provide a reason for lifting this suspension.");
    await user.type(screen.getByLabelText(/Reason for reinstating Corner Cafe/), "Re-inspected");
    await user.click(screen.getByRole("button", { name: /Lift suspension/ }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("lift_store_suspension", { p_store_id: "s1", p_reason: "Re-inspected" }));
  });
});

describe("Stories 11, 15, 16, 18, 19: OwnerNotifications", () => {
  const n = (over: Partial<NotificationView>): NotificationView => ({ id: "n1", ticket_id: "t1", kind: "ticket_issued", item: null, created_at: "2026-11-16T15:00:00Z", store: "Corner Cafe", ticketResolved: false, ...over });

  it("shows each kind of notification with its message and details", () => {
    render(<OwnerNotifications notifications={[
      n({ id: "1" }),
      n({ id: "2", kind: "item_approved", item: "Handwash" }),
      n({ id: "3", kind: "item_rejected", item: "Fridge", follow_up_inspections: { reason: "Blurry photo", scheduled_for: "2099-01-01T16:00:00Z" } }),
      n({ id: "4", kind: "store_suspended", ticket_id: null, store_suspensions: { reason: "Overdue", lift_reason: null, stores: { name: "Corner Cafe" } } }),
      n({ id: "5", kind: "deadline_warning", item: "Labels", deadline: "2099-01-02" }),
    ]} />);
    for (const title of ["New inspection ticket", "Fix approved", "Fix rejected – follow-up inspection scheduled", "Store suspended", "Deadline approaching"]) expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText(/Blurry photo/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /View ticket|Upload evidence/ }).length).toBe(4); // no ticket link for the suspension
  });

  it("marks one or all notifications as read", async () => {
    const user = userEvent.setup();
    render(<OwnerNotifications notifications={[n({ id: "a" }), n({ id: "b", kind: "item_approved", item: "X" })]} />);
    await user.click(screen.getAllByRole("button", { name: "Mark as read" })[0]);
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("mark_owner_notifications_read", { p_ids: ["a"] }));
    await user.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("mark_owner_notifications_read", { p_ids: null }));
  });

  it("renders nothing when there are no unread notifications", () => {
    const { container } = render(<OwnerNotifications notifications={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Story 17: InspectorNotifications", () => {
  it("shows overdue alerts and marks them as read", async () => {
    const user = userEvent.setup();
    render(<InspectorNotifications notifications={[{ id: "i1", ticket_id: "t1", kind: "item_overdue", item: "Handwash", created_at: "2026-11-16T06:05:00Z", store: "Corner Cafe" }]} />);
    expect(screen.getByText(/“Handwash” at Corner Cafe passed its remediation deadline/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("mark_inspector_notifications_read", { p_ids: ["i1"] }));
  });
});
