import { localToday } from "@/lib/deadlines";

/** Result of a client-side validation rule. */
export type ValidationResult = { valid: true } | { valid: false; message: string };

const ok: ValidationResult = { valid: true };
const fail = (message: string): ValidationResult => ({ valid: false, message });

export const MIN_PASSWORD_LENGTH = 8;
export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export const messages = {
  passwordRules: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
  passwordsDoNotMatch: "Passwords do not match.",
  emailInvalid: "Email is invalid. Enter an address like you@example.com.",
  commentRequired: "Add a written comment describing the issue.",
  photoType: "Attach a JPEG, PNG or WebP image.",
  photoSize: "This photo is still over 5 MB after resizing. Try a smaller photo.",
  deadlineRequired: "Set a remediation deadline.",
  deadlineInPast: "Choose a remediation deadline that is today or later.",
  deadlineInvalid: "Enter the remediation deadline as a real date (YYYY-MM-DD).",
  roleRequired: "Select a role: F&B inspector or store owner.",
  licenseInvalid: "Enter a licence number of 3 to 40 letters, digits or dashes (for example FB-10234).",
} as const;

export type RegistrationRole = "inspector" | "store_owner";

// AC1.7 — Register with a role: a role must be chosen; there is no default.
export function validateRole(role: string | null | undefined): ValidationResult {
  return role === "inspector" || role === "store_owner" ? ok : fail(messages.roleRequired);
}

// AC1.1 / AC1.2 — Register with a role: the confirmation shown after registering.
export function registrationSuccessMessage(role: RegistrationRole, needsEmailConfirmation: boolean): string {
  const account = role === "inspector" ? "an F&B inspector" : "a store owner";
  return needsEmailConfirmation
    ? `You have registered as ${account}. Check your inbox to confirm your email, then sign in.`
    : `You have registered as ${account}. Welcome to SafePlate.`;
}

// AC3.1 / AC3.2 — Link account to store: licence numbers are compared without
// spaces and case, e.g. " fb 10234 " and "FB10234" are the same licence.
// Only ASCII spaces are removed and only ASCII letters are upper-cased, the
// same as the database's private.normalize_license_number, so the form and
// the database always agree on which licence numbers are valid (found by
// fuzz testing: "ß", ligatures and non-breaking spaces used to differ).
export function normalizeLicenseNumber(value: string | null | undefined): string {
  return (value ?? "").replace(/^ +| +$/g, "").replace(/[ \t\n\r\f\v]+/g, "").replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

const licensePattern = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
export function validateLicenseNumber(value: string | null | undefined): ValidationResult {
  return licensePattern.test(normalizeLicenseNumber(value)) ? ok : fail(messages.licenseInvalid);
}

// AC1.4 — Register with a role: password rules.
export function validatePassword(password: string): ValidationResult {
  return password.length >= MIN_PASSWORD_LENGTH ? ok : fail(messages.passwordRules);
}

// AC1.5 — Register with a role: the confirmation must match exactly.
export function validatePasswordMatch(password: string, confirmation: string): ValidationResult {
  return password === confirmation ? ok : fail(messages.passwordsDoNotMatch);
}

// AC1.6 / AC1.8 — Register with a role: a well-formed address (no spaces, one @,
// a dotted domain). Anything else — including SQL-injection strings — is
// rejected before any request is sent.
const emailPattern = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export function validateEmail(email: string): ValidationResult {
  return emailPattern.test(email.trim()) ? ok : fail(messages.emailInvalid);
}

export type ChecklistResult = "pass" | "fail";
export type ChecklistResponse = { result?: ChecklistResult; comment?: string; deadline?: string };

// AC5.3 — Mark checklist items: names of the items that have no pass/fail yet, in order.
export function findUnmarkedItems(items: readonly string[], responses: Record<string, ChecklistResponse | undefined>): string[] {
  return items.filter((item) => !responses[item]?.result);
}

// AC6.3 — Attach a written comment: whitespace-only comments are rejected.
export function validateComment(comment: string | null | undefined): ValidationResult {
  return comment && comment.trim() ? ok : fail(messages.commentRequired);
}

// AC7.2 / AC7.3 — Attach a photo: JPEG, PNG or WebP up to 5 MB.
export function validatePhoto(file: { type: string; size: number }): ValidationResult {
  if (!(ACCEPTED_PHOTO_TYPES as readonly string[]).includes(file.type)) return fail(messages.photoType);
  if (file.size > MAX_PHOTO_BYTES) return fail(messages.photoSize);
  return ok;
}

// AC8.1 / AC8.2 — Set a remediation deadline: today or later (YYYY-MM-DD, local date).
export function validateDeadline(deadline: string | null | undefined, today = localToday()): ValidationResult {
  if (!deadline) return fail(messages.deadlineRequired);
  if (!isIsoDate(deadline)) return fail(messages.deadlineInvalid);
  return deadline >= today ? ok : fail(messages.deadlineInPast);
}

/** True for a real calendar date written as YYYY-MM-DD ("2099-02-30" is false). Matches the database's private.is_iso_date. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day); // unlike Date.UTC, keeps years 0–99 as written
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// AC9.3 — Submit a completed inspection: every item marked; every failed item
// has a comment and a deadline of today or later. Returns the first problem.
export function validateInspectionSubmit({ storeId, items, responses, today = localToday() }: {
  storeId?: string;
  items: readonly string[];
  responses: Record<string, ChecklistResponse | undefined>;
  today?: string;
}): ValidationResult {
  if (!storeId) return fail("Select a store before starting the checklist.");
  const unmarked = findUnmarkedItems(items, responses);
  if (unmarked.length) return fail(`Mark every checklist item before submitting: ${unmarked.join("; ")}.`);
  const failed = items.filter((item) => responses[item]?.result === "fail");
  const missingComments = failed.filter((item) => !validateComment(responses[item]?.comment).valid);
  if (missingComments.length) return fail(`Add a written comment for every failed item before submitting: ${missingComments.join("; ")}.`);
  const missingDeadlines = failed.filter((item) => !responses[item]?.deadline);
  if (missingDeadlines.length) return fail(`Set a remediation deadline for every failed item before submitting: ${missingDeadlines.join("; ")}.`);
  const pastDeadlines = failed.filter((item) => !validateDeadline(responses[item]?.deadline, today).valid);
  if (pastDeadlines.length) return fail(`Choose a remediation deadline that is today or later: ${pastDeadlines.join("; ")}.`);
  return ok;
}
