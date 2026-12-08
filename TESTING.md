# SafePlate Test Traceability

## Test approach

Automated unit tests run with Vitest (`pnpm test`):

- `src/test/db/` — every database function, trigger and access rule, run against the
  real `supabase/schema.sql` in an in-memory Postgres (PGlite) with Supabase-style
  roles, `auth.uid()` and storage policies.
- `src/lib/__tests__/` — helper logic (deadlines, history, notifications, auth).
- `src/components/__tests__/` — every form, list and page, rendered in jsdom with
  React Testing Library and a mocked Supabase client.

This file also lists manual acceptance tests for every implemented user story and
formal acceptance criterion. Run them
against production or a local build. Create an inspector, an owner with a linked
store, and a second owner to check data isolation. Use unique test emails.

## Production code map

| Area | Production code |
| --- | --- |
| Registration and role routing | `src/components/auth/register-form.tsx`, `src/lib/auth.ts`, `supabase/schema.sql` |
| Sign in and sign out | `src/components/auth/login-form.tsx`, `src/components/dashboard/workspace.tsx` |
| Store ownership and selection | `src/components/dashboard/store-link-form.tsx`, `src/app/inspector/page.tsx` |
| Checklist and evidence | `src/components/dashboard/inspection-checklist.tsx`, `supabase/schema.sql` |
| Tickets and notifications | `src/app/owner/page.tsx`, `src/components/dashboard/workspace.tsx`, `supabase/schema.sql` |
| Ticket evidence submission | `src/app/owner/tickets/[ticketId]/page.tsx`, `src/components/dashboard/evidence-upload-form.tsx`, `supabase/migrations/20261114000000_ticket_evidence.sql` |
| Remediation deadlines and priorities | `src/lib/deadlines.ts`, `src/components/dashboard/deadline-badge.tsx`, `src/components/dashboard/workspace.tsx`, `src/app/owner/tickets/[ticketId]/page.tsx` |
| Evidence review | `src/app/inspector/page.tsx`, `src/components/dashboard/evidence-review-queue.tsx`, `src/components/dashboard/review-decision-form.tsx`, `src/components/dashboard/item-status.tsx`, `supabase/migrations/20261116000000_review_ticket_evidence.sql` |
| Fix approval and owner notifications | `src/components/dashboard/review-decision-form.tsx`, `src/components/dashboard/owner-notifications.tsx`, `src/lib/notifications.ts`, `src/app/owner/page.tsx`, `supabase/migrations/20261117000000_approval_notifications.sql` |
| Fix rejection and follow-up inspections | `src/components/dashboard/review-decision-form.tsx`, `src/components/dashboard/follow-up-inspections.tsx`, `src/components/dashboard/verify-in-person-button.tsx`, `src/components/dashboard/item-status.tsx`, `supabase/migrations/20261118000000_reject_and_reinspect.sql` |
| Daily deadline check and overdue flags | `supabase/migrations/20261119000000_daily_deadline_check.sql`, `src/components/dashboard/overdue-issues.tsx`, `src/components/dashboard/inspector-notifications.tsx`, `src/app/inspector/page.tsx` |
| Store suspension | `supabase/migrations/20261120000000_store_suspensions.sql`, `src/components/dashboard/suspend-store-form.tsx`, `src/components/dashboard/store-operating-status.tsx`, `src/components/dashboard/suspension-banner.tsx`, `src/components/dashboard/overdue-issues.tsx` |
| Deadline warnings | `supabase/migrations/20261121000000_deadline_warnings.sql`, `src/components/dashboard/owner-notifications.tsx`, `src/lib/notifications.ts` |
| Inspector store history | `supabase/migrations/20261122000000_store_inspection_history.sql`, `src/app/inspector/stores/[storeId]/page.tsx`, `src/components/dashboard/store-history.tsx`, `src/components/dashboard/store-directory.tsx`, `src/lib/history.ts` |
| Owner store history | `supabase/migrations/20261123000000_owner_store_history.sql`, `src/app/owner/stores/[storeId]/page.tsx`, `src/components/dashboard/workspace.tsx` |

## Account and access

### Story 1: Register with a role

**Production code:** The registration form sends the selected role to Supabase Auth;
the profile trigger creates the matching `profiles` record.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-1.1 | Register one new F&B inspector and one new store owner. Sign in with both accounts. | The inspector reaches `/inspector`; the owner reaches `/owner`; each sees only their role's workspace. |

### Story 2: Secure login

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC2.1 Successful login | `signInWithPassword` authenticates and redirects based on the database profile role. | **MAN-2.1:** Sign in with valid inspector credentials, then valid owner credentials. | Each account is authenticated and reaches the correct dashboard. |
| AC2.2 Incorrect password | Authentication errors retain the user on the sign-in page. | **MAN-2.2:** Use a valid registered email with a wrong password. | No login occurs and “Invalid email or password” is displayed. |
| AC2.3 Malicious username / SQL injection | Email format validation rejects malformed input before authentication; Supabase Auth does not interpolate SQL. | **MAN-2.3:** Enter `' OR 1=1 --` as the email and any password. | No login occurs and “Enter a valid email address and password” is displayed. |

### Navigation behavior

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-NAV-1 | While signed in, select **Sign out**. | The session ends and the user lands on `/`, the sign-in page. |
| MAN-NAV-2 | Open `/` while signed out, then select **Create an account**. | `/` is a sign-in page and registration opens at `/register`. |

## Store ownership and opening an inspection

### Story 3: Link a store to its owner

**Production code:** `StoreLinkForm` inserts a store for the authenticated owner;
store RLS policies restrict each owner to their own records.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-3.1 | Owner A links “Owner A Test Cafe”. Sign out and sign in as Owner B. | Owner A sees the store; Owner B cannot view or manage it. |

### Story 4: Inspector selects a store and opens a checklist

**Production code:** The inspector page loads stores and passes them to
`InspectionChecklist`.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-4.1 | After Owner A links a store, sign in as an inspector and select “Owner A Test Cafe”. | The store appears in the selector and its digital checklist opens. |

## Conducting an inspection

### Story 5: Mark items pass or fail

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC5.1 Mark pass | The checklist stores `result: "pass"` without evidence requirements. | **MAN-5.1:** Mark an unmarked item **Pass**. | The item is shown as passed; no comment or photo is required. |
| AC5.2 Mark fail | Failed state reveals evidence and deadline controls. | **MAN-5.2:** Mark an unmarked item **Fail**. | Comment, photo, and remediation-deadline controls are shown. |
| AC5.3 Submit with unmarked item | The checklist calculates `unmarkedItems` before inserting an inspection. | **MAN-5.3:** Leave one item unmarked and submit. | Submission is rejected and names the unmarked item. |

### Story 6: Required comment for a flagged item

**Production code:** Both the browser and the ticket trigger reject failed items
without a comment.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-6.1 | Mark an item fail, leave its comment blank, set a deadline, complete all remaining items, and submit. | Submission is rejected and identifies the failed item needing a comment. |

### Story 7: Attach photo evidence

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| Successful attachment | Allowed images upload to the private bucket and `photo_path` is saved with the failed item. | **MAN-7.1:** Add a comment, future deadline, and small JPG/PNG/WebP to a failed item; complete and submit. Sign in as the linked owner. | The owner ticket has **View inspection photo**, which opens the evidence. |
| Unsupported file type | The form rejects types other than JPEG, PNG, and WebP; bucket restrictions provide a second check. | **MAN-7.2:** Attempt to attach a TXT or PDF file to a failed item. | The upload is rejected and accepted formats are stated. |

### Story 8: Remediation deadline

**Production code:** A failed item needs a deadline of today or later; client and
database trigger both enforce this.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-8.1 | Add a future deadline to a failed item, complete the inspection, and submit. | The deadline is accepted and shown on the owner ticket as “Fix by.” |
| MAN-8.2 | Leave the deadline blank for a failed item, complete the other items, and submit. | Submission is rejected and identifies the item requiring a deadline. |
| MAN-8.3 | Repeat MAN-8.2 using a past deadline. | Submission is rejected and asks for today or a later date. |

### Story 9: Submit an inspection and generate a ticket

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC9.1 All-pass submission | `create_remediation_ticket` aggregates only failed items. | **MAN-9.1:** Mark every item pass and submit, then sign in as the owner. | The inspection is saved as passed and no ticket appears. |
| AC9.2 Failed submission | The trigger creates one owner ticket containing every failed item. | **MAN-9.2:** Submit two failed items, each with comment and future deadline; sign in as the linked owner. | One ticket appears with both items, comments, and deadlines. |
| AC9.3 Missing deadline | Browser and trigger both reject a failed item without a deadline. | **MAN-9.3:** Fail an item, add a comment but no deadline, then submit. | Submission is rejected and asks the inspector to set a deadline. |

## Receiving and responding to a ticket

### Story 10: Receive a notification

**Production code:** `create_ticket_notification` inserts an owner-scoped
notification after `create_remediation_ticket`; owner RLS controls visibility.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-10.1 | Submit an inspection with at least one valid failed item for Owner A’s store. Sign in as Owner A, then Owner B. | Owner A sees “New inspection ticket” and the ticket. Owner B sees neither. |

### Story 11: View comments and photos

**Production code:** The owner page creates short-lived signed URLs after an
owner-scoped ticket query. Storage RLS permits only a ticket’s owner to read its
referenced photo.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-11.1 | Sign in as the linked owner for the ticket created in MAN-7.1. | Every failed item shows its comment and deadline; the evidence item has a working photo link. |
| MAN-11.2 | Sign in as a different owner and attempt to access the first owner’s ticket/evidence through normal app navigation. | The other owner cannot view the ticket or photo. |

### Story 12: Upload evidence that a flagged issue is fixed

**Production code:** The owner opens a ticket at `/owner/tickets/[ticketId]` and
uploads a photo per flagged item to the private `remediation-evidence` bucket
(path `<owner id>/<ticket id>/<file>`). `submit_ticket_evidence` checks ticket
ownership, attaches the evidence to the flagged item, sets its status to
`pending_inspector_review` and sets `resolved_late` when the deadline has passed.
Storage RLS only lets the ticket's owner upload, and lets the issuing inspector read.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC12.1 Evidence before deadline | The photo is uploaded, then `submit_ticket_evidence` stores `evidence_photo_path` on the item and sets `status: "pending_inspector_review"`. | **MAN-12.1:** As Owner A, open a ticket with a future deadline via **Upload evidence of fixes**, choose a JPG/PNG/WebP photo for one item, and select **Submit for inspector review**. | The item shows **Pending inspector review** and **View submitted evidence** opens the photo. No email is needed. |
| AC12.2 Evidence after deadline | The function still accepts the submission and sets `resolved_late: true` when today is after the item's deadline. | **MAN-12.2:** In the Supabase SQL editor, move one flagged item's `remediation_deadline` on Owner A's open ticket to a past date. As Owner A, submit evidence for that item. | The submission is accepted; the item shows **Pending inspector review** and **Resolved late**. A warning shows before submission. |
| AC12.3 Non-owner submission | RLS hides the ticket from other owners; the page shows an authorization error. Storage RLS and the function (`42501`) reject uploads and submissions from non-owners. | **MAN-12.3:** Copy the URL of Owner A's ticket page. Sign in as Owner B (Store B) and open that URL. Optionally, in the browser console, call `submit_ticket_evidence` with Owner A's ticket ID. | Owner B sees **Not authorized** with “You are not authorized to submit evidence for this ticket.” The RPC call is rejected and nothing changes on Owner A's ticket. |
| Unsupported file type | The form accepts only JPEG, PNG and WebP up to 5 MB; the bucket enforces the same limits. | **MAN-12.4:** Choose a PDF or TXT file as evidence. | The file is rejected and the accepted formats are stated. |
| Large phone photo | Photos over 1.5 MB are resized in the browser (longest side 2048 px, JPEG) before upload, so photos over 5 MB no longer fail. Automated: `photo-shrink.test.ts`. | **MAN-12.5:** Choose a phone photo over 5 MB as evidence (or as a failed item's photo on the checklist). | The form shows "Preparing photo…", then the new size and "resized from" the original size. Submitting succeeds and the stored photo opens upright. |

### Story 13: See the remediation deadline for each issue

**Production code:** `DeadlineBadge` shows each flagged item's deadline as a
readable date with a countdown worked out from the owner's own local date, so
“Due today” is right in the owner's timezone. `sortByDeadline` orders items
needing action by earliest deadline; items with submitted evidence come last.
The **Fix priorities** card lists every outstanding item across open tickets.

No formal acceptance criteria were supplied with this story; these were derived from it.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC13.1 Deadline on every issue | Each flagged item on the dashboard and ticket page shows **Fix by:** with the formatted date and a countdown. | **MAN-13.1:** As Owner A, open the workspace and a ticket page for a ticket with two failed items. | Every item shows its deadline (e.g. “Fix by: Fri, Nov 20, 2026 · Due in 5 days”). |
| AC13.2 Prioritized by deadline | **Fix priorities** lists outstanding items from all open tickets, earliest deadline first. Ticket items are sorted the same way. | **MAN-13.2:** Create two tickets for Owner A whose items have different deadlines (e.g. +7 days and +1 day). Open the workspace. | The +1 day item appears first in **Fix priorities** and first within its ticket. |
| AC13.3 Urgency is clear | Overdue and due-today items are red, items due within 3 days are amber, later items are neutral. | **MAN-13.3:** In the Supabase SQL editor, set one item's deadline to today, one to tomorrow and one to a past date. Reload the workspace. | Labels read “Due today” (red), “Due tomorrow” (amber) and “Overdue by N days” (red). The overdue item is listed first. |
| AC13.4 Submitted items drop off the list | Items with evidence submitted leave **Fix priorities** and show “Evidence submitted” instead of a countdown. | **MAN-13.4:** Submit evidence for one item (MAN-12.1) and return to the workspace. | That item is no longer in **Fix priorities**; on its ticket it shows “Evidence submitted” and is listed after outstanding items. |
| Data isolation | Deadlines come from the owner-scoped ticket query (RLS). | **MAN-13.5:** Sign in as Owner B. | Owner B sees none of Owner A's deadlines or priorities. |

### Story 14: Review evidence submitted by a store owner

**Production code:** The inspector workspace shows **Evidence to review**: every
flagged item on the inspector's own open tickets with status
`pending_inspector_review`, oldest submission first, with the inspection photo
beside the owner's evidence. `review_ticket_evidence` only lets the inspector who
raised the ticket decide. **Approve fix** sets the item to `resolved`; the ticket
becomes `resolved` once every item is. **Request new evidence** requires feedback, can set
a new deadline (today or later) and returns the item to the owner (`open`,
`review_decision: "not_resolved"`). Owners cannot resubmit a resolved item.

No formal acceptance criteria were supplied with this story; these were derived from it.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC14.1 Inspector sees submitted evidence | The queue lists pending evidence from the inspector's own tickets with both photos, the owner's note, submission time and late status. | **MAN-14.1:** As Owner A, submit evidence (MAN-12.1). Sign in as the inspector who raised the ticket. | **Evidence to review** shows the item, store, finding, inspection photo, evidence photo and note. |
| AC14.2 Mark resolved | The item becomes **Resolved**; when it is the last open item the ticket becomes `resolved`. | **MAN-14.2:** Select **Approve fix** (optionally with a comment). Sign in as Owner A. | The item leaves the queue. Owner A sees **Resolved** with the inspector's confirmation, the item leaves **Fix priorities** and no upload form is shown. With all items resolved the ticket shows `resolved`. |
| AC14.3 Not resolved | Feedback is required; the item returns to the owner with the feedback and optional new deadline. | **MAN-14.3:** Select **Not resolved** with no feedback, then with feedback and a new deadline. Sign in as Owner A. | Without feedback an error asks for it. With feedback, Owner A sees **Not resolved – resubmit**, the feedback and the new deadline; the item is back in **Fix priorities** and can be resubmitted. |
| AC14.4 Only the issuing inspector can decide | The function rejects any other user with `42501`; RLS hides other inspectors' tickets. | **MAN-14.4:** Sign in as a different inspector; then, as Owner A, call `review_ticket_evidence` from the browser console. | The other inspector's queue does not include the item. The console call is rejected with “You are not authorized to review evidence for this ticket.” |
| AC14.5 Resolved items stay resolved | `submit_ticket_evidence` rejects evidence for a resolved item; a resolved ticket accepts no new reviews or evidence. | **MAN-14.5:** As Owner A, call `submit_ticket_evidence` for a resolved item from the console. | Rejected with “The inspector has already marked this item as resolved.” |

### Story 15: Approve a submitted fix

**Production code:** **Approve fix** calls `review_ticket_evidence` with
`resolved`. In the same transaction the item's status becomes `resolved` and an
`item_approved` row is added to `owner_notifications` for the ticket's owner.
The owner workspace lists unread notifications with **Mark as read** /
**Mark all as read** (`mark_owner_notifications_read`).

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC15.1 Approval of valid evidence | The item's status changes to `resolved` and the store owner receives an `item_approved` notification naming the item and store. | **MAN-15.1:** As Owner A, submit evidence (MAN-12.1). As the issuing inspector, open **Evidence to review** and select **Approve fix**. Sign in as Owner A. | The inspector sees “Approved. The issue is resolved and the store owner has been notified.” Owner A's **Notifications** shows **Fix approved** for that item and store, and the item shows **Resolved**. |
| Not resolved does not notify approval | Only an approval creates an `item_approved` notification. | **MAN-15.2:** As the inspector, mark another item **Not resolved** with feedback. Sign in as Owner A. | No **Fix approved** notification for that item; the feedback shows on the item instead. |
| Notifications are private and can be cleared | RLS limits notifications to their owner; only the owner can mark them read. | **MAN-15.3:** As Owner A select **Mark as read**, then reload. Sign in as Owner B. | The notification no longer shows for Owner A. Owner B never sees Owner A's notifications. |

### Story 16: Reject a submitted fix and schedule a follow-up physical inspection

**Production code:** **Reject fix…** asks for a reason and a follow-up date and
time, then calls `review_ticket_evidence` with `re_inspection`. In one
transaction the item's status becomes `re_inspection_required`, a
`follow_up_inspections` row is scheduled and an `item_rejected` notification
(linked to the follow-up, which holds the reason and visit time) is sent to the
store owner. The form and the function both refuse a rejection without a reason.
After the visit the inspector uses **Verified in person – approve fix** under
**Scheduled follow-up inspections**, which resolves the item, completes the
follow-up and notifies the owner (story 15). **Request new evidence…** (story 14)
remains for asking for a better photo without a visit.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC16.1 Rejection and re-inspection | Status → `re_inspection_required`; follow-up scheduled; owner notified with the reason. | **MAN-16.1:** As Owner A, submit evidence (MAN-12.1). As the issuing inspector, open **Evidence to review**, enter a reason, select **Reject fix…**, choose a future date and time and select **Reject and schedule re-inspection**. Sign in as Owner A. | The inspector sees the confirmation and the visit under **Scheduled follow-up inspections**. Owner A's **Notifications** shows **Fix rejected – follow-up inspection scheduled** with the reason and visit time; the item shows **Re-inspection required** and no upload form. |
| AC16.2 Rejection without a reason | The form blocks the action, highlights and focuses the reason field and shows a prompt; the function also refuses (`22023`). | **MAN-16.2:** Leave the reason empty (or only spaces), select **Reject fix…**, choose a date and select **Reject and schedule re-inspection**. | “Provide a reason for rejecting this fix.” is shown, the reason field is marked **A reason is required.**, and the item stays **Pending inspector review**. |
| Follow-up time must be in the future | The form and function refuse a missing or past time. | **MAN-16.3:** Enter a reason but no date (or a past time) and confirm. | “Choose a future date and time for the follow-up inspection.” Nothing changes. |
| Verify in person | Approving from **Scheduled follow-up inspections** resolves the item and completes the follow-up. | **MAN-16.4:** After MAN-16.1, select **Verified in person – approve fix**. Sign in as Owner A. | The follow-up leaves the list; Owner A sees **Fix approved** and the item shows it was verified in person. |
| Owner cannot bypass the visit | `submit_ticket_evidence` refuses evidence while the item is `re_inspection_required`. | **MAN-16.5:** As Owner A, call `submit_ticket_evidence` for that item from the console. | Rejected: a follow-up inspection is scheduled for this item. |

### Story 17: Flag issues not resolved by their deadline

**Production code:** `private.run_deadline_check()` runs daily at 06:05 UTC
(00:05 US Central) through `pg_cron` (`safeplate-daily-deadline-check`). On each
open ticket it flags items still waiting on the owner — no status yet, or sent
back for new evidence — whose deadline is before today: `status` becomes
`overdue` with `overdue_since`, and an `item_overdue` row is added to
`inspector_notifications` for the inspector who raised the ticket. Items pending
review, awaiting a follow-up visit, resolved or already overdue are untouched,
so the check is safe to run more than once. Inspectors see **Notifications** and
an **Overdue issues** list; owners see an **Overdue** badge and can still submit
late evidence (AC12.2).

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC17.1 Deadline passes with no evidence | The daily check sets the item to `overdue` and notifies the assigned inspector. | **MAN-17.1:** In the Supabase SQL editor, set one flagged item's `remediation_deadline` on an open ticket to yesterday (no evidence submitted), then run `select private.run_deadline_check();`. Sign in as the inspector who raised the ticket, then as the owner. | The function returns `{"overdue": 1, …}`. The inspector sees **Issue overdue** under **Notifications** and the item under **Overdue issues**; the owner sees an **Overdue** badge. |
| AC17.2 Evidence submitted before the deadline | Items in `pending_inspector_review` are skipped. | **MAN-17.2:** Submit evidence for an item (MAN-12.1), then set its deadline to yesterday and run `select private.run_deadline_check();`. | The item is not flagged overdue, stays **Pending inspector review** and still appears in **Evidence to review**; no overdue notification is created. |
| Runs daily and only once per item | The cron job exists; re-running does not duplicate flags or notifications. | **MAN-17.3:** Run `select jobname, schedule from cron.job;` then run the check twice. | `safeplate-daily-deadline-check` with `5 6 * * *`. The second run returns `{"overdue": 0, "warnings": 0}`. |
| Notifications are private | RLS limits `inspector_notifications` to the inspector it was sent to. | **MAN-17.4:** Sign in as a different inspector and as a store owner. | Neither sees the overdue notification. |

### Story 18: Suspend a store's operating status

**Production code:** `stores.operating_status` is `active` or `suspended`.
`suspend_store` (inspectors only) requires a reason, records a
`store_suspensions` row (who, when, why, optional overdue ticket and item), sets
the store to `suspended` and sends the owner a `store_suspended` notification.
`lift_store_suspension` (inspectors only, reason required) closes the record,
reactivates the store and notifies the owner. Owners can only edit a store's
name and address, so they cannot change its status; suspension records cannot
be edited or deleted by users.

No formal acceptance criteria were supplied with this story; these were derived from it.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC18.1 Suspension is officially recorded | A `store_suspensions` row stores the store, owner, inspector, time, reason and any related overdue issue; the store becomes `suspended`. | **MAN-18.1:** As an inspector, under **Overdue issues** open **Initiate suspension of …** (reason pre-filled) and select **Suspend store**. In the SQL editor run `select * from store_suspensions;`. | Confirmation shown. One active record with your user, the reason, the ticket and item; `stores.operating_status` is `suspended`. |
| AC18.2 Visible to relevant parties | Owner: red banner, **Suspended** badge on the store and a **Store suspended** notification with the reason. Inspectors: **Store operating status** lists it for every inspector and the checklist store picker shows **Suspended**. | **MAN-18.2:** Sign in as the store owner, then as a different inspector. Then sign in as another store owner. | Owner sees the banner, badge and notification. The other inspector sees the store as suspended. The other owner sees nothing about it. |
| AC18.3 A reason is required | The form blocks a blank reason and focuses the field; `suspend_store` also refuses it. | **MAN-18.3:** In **Suspend a store**, choose a store, leave the reason empty and select **Suspend store**. | “Provide a reason for suspending this store…” and the store stays active. |
| AC18.4 Only inspectors can change operating status | `suspend_store` / `lift_store_suspension` refuse non-inspectors (`42501`); owners have no update privilege on `operating_status`. | **MAN-18.4:** As the store owner, from the browser console call `suspend_store` / `lift_store_suspension`, or update `stores.operating_status`. | All are refused; the status does not change. |
| AC18.5 Suspension can be lifted and the lift is recorded | `lift_store_suspension` sets `lifted_at`, `lifted_by` and `lift_reason`, reactivates the store and notifies the owner. | **MAN-18.5:** Under **Currently suspended**, enter a reason and select **Lift suspension**. Sign in as the owner. | The store is active again; the record keeps both the suspension and the lift; the owner gets **Suspension lifted**. |
| AC18.6 No double suspension | Only one active suspension per store. | **MAN-18.6:** Call `suspend_store` again for a suspended store. | “This store is already suspended.” |

### Story 19: Warn store owners as a deadline approaches

**Production code:** the daily `private.run_deadline_check()` (story 17) now also
sends the store owner a `deadline_warning` notification for each item still
waiting on them (no status yet, or sent back for new evidence) whose deadline is
today or within the next 3 days. The item records `deadline_warning_sent_for`,
so each deadline is warned about once; an extended deadline gets a new warning.
The check returns `{"overdue": n, "warnings": n}`. Owners see **Deadline
approaching** with the item, store, deadline countdown, the suspension
consequence and an **Upload evidence** link.

No formal acceptance criteria were supplied with this story; these were derived from it.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC19.1 Warning before the deadline | An item needing action with a deadline today or within 3 days triggers one owner notification. | **MAN-19.1:** In the SQL editor set an item's deadline (no evidence) to 2 days from today and run `select private.run_deadline_check();`. Sign in as the owner. | `{"overdue": 0, "warnings": 1}`. **Deadline approaching** names the item and store, shows “Due in 2 days”, warns that missed deadlines can lead to suspension and links to **Upload evidence**. |
| AC19.2 No warning once evidence is in or the issue is resolved | Items pending review, awaiting a follow-up visit, resolved or overdue are skipped. | **MAN-19.2:** Submit evidence for an item due tomorrow, then run the check. | No warning for that item. |
| AC19.3 Warned once per deadline | Re-running does not duplicate; an extended deadline is warned about again when it comes within 3 days. | **MAN-19.3:** Run the check twice. Then, as the inspector, **Request new evidence…** with a new deadline 2 days out and run the check. | The second run returns `{"warnings": 0}`. The extended deadline produces one new warning. |
| AC19.4 Only the store owner is warned | Warnings are `owner_notifications` for the ticket's owner (RLS). | **MAN-19.4:** Sign in as another store owner and as an inspector. | Neither sees the warning. |
| AC19.5 Items further out are not warned yet | Deadlines more than 3 days away are skipped until they come within range. | **MAN-19.5:** Set a deadline 5 days out and run the check. | No warning until the check runs 3 days before the deadline. |

### Story 20: Inspector retrieves the full inspection history for any store

**Production code:** `get_store_inspection_history(store_id)` (inspectors only)
returns the store, every inspection of it newest first — whichever inspector
carried it out, with that inspector's name, the checklist and its remediation
ticket — and the store's suspension record. Inspectors open it from **Store
history** in their workspace (`/inspector/stores/[storeId]`), which shows pass
rate, repeat violations, violation trends, every inspection and suspensions.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC20.1 Inspector retrieves history for any store | For a signed-in inspector and a valid store ID, the function returns the full list of past inspections for that store, including those by other inspectors. | **MAN-20.1:** Have two inspectors each submit an inspection for Store A. Sign in as one of them, open **Store history** and select Store A. | **All inspections** lists both inspections newest first with date, inspector, result, failed items, comments, deadlines and remediation status; totals and pass rate match. |
| History for a store you never inspected | Same function; not limited to the caller's own inspections. | **MAN-20.2:** Open a store inspected only by another inspector. | Its inspections are listed. |
| Invalid or unknown store ID | The page shows **Store not found**. | **MAN-20.3:** Open `/inspector/stores/not-a-store` and `/inspector/stores/00000000-0000-0000-0000-000000000000`. | **Store not found** in both cases. |
| Non-inspectors cannot use it | The function refuses non-inspectors (`42501`); `/inspector/...` redirects owners. | **MAN-20.4:** As a store owner, call `get_store_inspection_history` from the console. | Refused for stores they do not own (see story 21). |

### Story 21: Store owner retrieves the inspection history for their own store only

**Production code:** `get_store_inspection_history(store_id)` (story 20) now
also serves store owners, for stores they own. For any other store ID — another
owner's store or one that does not exist — it raises the same `42501`
authorization error, so owners cannot discover other stores. Owners open it
from **Inspection history** on each linked store (`/owner/stores/[storeId]`),
which shows the same trends, inspections and suspension record as story 20.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC21.1 Owner retrieves their own store's history | For an owner of Store A, the function returns the full list of Store A's inspections (all inspectors). | **MAN-21.1:** Sign in as Owner A and select **Inspection history** under Store A. | All of Store A's inspections, newest first, with results, failed items, remediation status, trends and the suspension record. |
| AC21.2 Owner requests another store's history | The function refuses with `42501`; the page shows **Not authorized** and the authorization error. | **MAN-21.2:** As Owner B, open Store B's history and copy its URL. Sign in as Owner A and open that URL. | **Not authorized** – “You are not authorized to view this store's inspection history.” No Store B data is shown. |
| Unknown or invalid store ID | Same authorization error for owners (no probing). | **MAN-21.3:** As Owner A open `/owner/stores/00000000-0000-0000-0000-000000000000`. | **Not authorized**, identical to MAN-21.2. |
| Inspector access unchanged | Inspectors still get any store (story 20). | **MAN-21.4:** Repeat MAN-20.1. | Unchanged. |

## Sprint 3: closed acceptance-criteria gaps

**Production code:** `supabase/migrations/20261208000000_sprint3_gap_fixes.sql`
(`register_store_license`, `link_store_by_license`, `start_inspection`,
`submit_inspection`, `discard_inspection`, updated `get_store_inspection_history`),
`src/components/auth/register-form.tsx`, `src/components/dashboard/store-link-form.tsx`,
`src/components/dashboard/register-store-form.tsx`,
`src/components/dashboard/inspection-checklist.tsx`, `src/components/dashboard/workspace.tsx`,
`src/app/owner/page.tsx`, `src/app/inspector/page.tsx`, `src/app/owner/tickets/[ticketId]/page.tsx`.

| AC | Test case | Expected result |
| --- | --- | --- |
| AC1.1 / AC1.2 | **MAN-S3-1.1:** Register a new inspector, then a new store owner (email confirmation off). | Each lands on their workspace with “You have registered as an F&B inspector / a store owner. Your account is ready.” With confirmation on, the form shows the same confirmation and asks the person to confirm their email. |
| AC1.7 | **MAN-S3-1.7:** Open `/register`, fill every field but choose no role, submit. | No account is created; “Select a role: F&B inspector or store owner.” No role is preselected. |
| AC3.1 | **MAN-S3-3.1:** As an inspector, register licence `FB-10234` (“Harbor Bakery”) under **Register a licensed store**. As Owner A, enter `fb 10234` under **Link a store**. | “Harbor Bakery is now linked to your account.” The store shows on Owner A’s dashboard with “Licence FB-10234”. |
| AC3.2 | **MAN-S3-3.2:** As Owner A, enter licence `NOPE-999`. | Not linked; “No store is registered under that licence number…” |
| AC3.3 | **MAN-S3-3.3:** As Owner B, enter `FB-10234`. | Not linked; “That store is already linked to another owner’s account.” |
| AC3.4 | **MAN-S3-3.4:** As Owner A with two linked stores that both have tickets, use **Viewing:** to choose each store, then **All stores**. | Tickets and fix priorities show only the chosen store; the chosen store is highlighted; **All stores** shows both. |
| AC4.1 | **MAN-S3-4.1:** As an inspector select a linked store. In the SQL editor run `select status, overall_status, inspector_id, created_at from inspections where status = 'in_progress';`. | The checklist opens unmarked with “In progress · Started <date> by <inspector>”. One `in_progress` row exists with the date and inspector and no result. Selecting the store again resumes it; **Discard** removes it; submitting turns it `submitted` and raises any ticket. |
| AC4.1 | **MAN-S3-4.1b:** Select a store registered by licence that no owner has linked. | No inspection starts; the inspector is told the owner has not linked the store yet. |
| AC4.1 | **MAN-S3-4.1c:** As the store owner, open the store’s inspection history while an inspection is in progress. | The in-progress inspection is not listed. |
| AC11.2 | **MAN-S3-11.2:** Submit a failed item with a comment and no photo; open it as the owner (dashboard and ticket page). | The comment shows with “No photo attached”. |

## Enhancement: search and filters

**Production code:** `src/lib/filters.ts` (`matchesQuery`, `filterStores`, `filterTickets`), shared UI in `ListFilters`, used by `StoreDirectory`, `TicketList` and the store picker in `InspectionChecklist`. Filtering runs in the browser over lists RLS has already limited, so it cannot reveal other owners' data. Automated: `filters.test.ts`, `search-and-filters.test.tsx`.

| Feature | Test case | Expected result |
| --- | --- | --- |
| Store directory search | **MAN-F.1:** As an inspector, type part of a store name, a licence number with a space instead of the dash (e.g. `fb 10234`), or part of an address into **Search stores**. | Only matching stores remain; "Showing X of Y stores" updates. The ✕ button clears the search. |
| Store status filter | **MAN-F.2:** Select **Suspended**, then **Not linked**, then **Active**. | Each button shows its count; the list shows only stores with that status. A search with no matches offers **Clear filters**. |
| Store picker search | **MAN-F.3:** With more than 5 stores, search above **1. Select a store** on the checklist. | The list narrows; a store already selected stays visible. With 5 or fewer stores no search box is shown. |
| Owner ticket filters | **MAN-F.4:** As an owner, search tickets by store, issue (e.g. "fridge") or inspector comment, and select **Open**, **Overdue only** and **Resolved**. | Only matching tickets remain. Tickets with an overdue item show an **Overdue** badge and are the ones under **Overdue only**. |

## Enhancement: printable inspection report

**Production code:** `/reports/[storeId]/[inspectionId]` (`src/app/reports/...`), `buildInspectionReport` in `src/lib/report.ts`, `PrintButton`, print styles in `globals.css`. The page loads the inspection through `get_store_inspection_history`, so it has the same access rules as the history pages. Automated: `report.test.ts`, `inspection-report.test.tsx`.

| Feature | Test case | Expected result |
| --- | --- | --- |
| Open a report | **MAN-R.1:** As an inspector, open any store's history and select **Printable report** on an inspection. As an owner, do the same from **Inspection history**, and from a ticket page via **Printable inspection report**. | The report shows the store, licence, address, PASSED/FAILED, items passed, inspection time, inspector, every checklist item with comment, fix-by date (and "extended from" if changed), each failed item's current status, notes and photos. |
| Save as PDF | **MAN-R.2:** Select **Print / Save as PDF** and choose **Save as PDF**. | One Letter page with no buttons or navigation; colours are kept. The suggested file name is "Inspection report – <store> – <date>". |
| Access | **MAN-R.3:** As Owner B, open the report link of Owner A's inspection. Change the inspection ID in the link to a random one. | **Not authorized** for Owner A's store; **Inspection not found** for the random ID. |

## Fuzz testing

`src/test/fuzz/fuzz.test.ts` runs property-based fuzz tests with [fast-check](https://fast-check.dev) (fixed seed 20261207, so a failure is reproducible). It sends random Unicode text, impossible dates and random checklist JSON to the helpers and straight to the database functions (bypassing the forms), and checks that nothing crashes and that documented rules always hold. It found two bugs, both fixed:

| Bug | Shortest failing input | Fix |
| --- | --- | --- |
| A failed item's deadline was compared as text, so a value that is not a real date was saved; the next daily deadline check then failed for every store. | `submit_inspection` with `remediation_deadline: "2099-02-30"` | Migration `20261212000000_validate_deadline_dates.sql` (`private.is_iso_date`); `validateDeadline` now requires a real YYYY-MM-DD date. |
| The form and the database normalised licence numbers differently, so the form accepted numbers the database refused. | `"ßa"` (also a non-breaking space or the "ﬁ" ligature) | `normalizeLicenseNumber` now changes only ASCII spaces and letters, like `private.normalize_license_number`. |

## Automated tests (Vitest)

Run `pnpm test` (or `pnpm test:watch`). Tests live in `src/lib/__tests__/` and
cover the shared rules in `src/lib/validation.ts`, `src/lib/deadlines.ts` and
`src/lib/review.ts`. The register form, inspection checklist, evidence upload
and review forms call these same functions, so the tests exercise production
code. `shouldFlagOverdue` and `allItemsResolved` mirror the database rules in
`run_deadline_check` and `review_ticket_evidence`.

| User story | AC | Test file › function | Test (`it`) | Input → expected output |
| --- | --- | --- | --- | --- |
| 1 Register with a role | 1.4 | `validation.test.ts › validatePassword` | `rejects a password shorter than 8 characters` | Input "abc123". Expected: { valid: false } with the password-rules message. |
| 1 Register with a role | 1.5 | `validation.test.ts › validatePasswordMatch` | `rejects mismatched passwords` | Input "Passw0rd!" and "Passw0rd?". Expected: { valid: false } with "passwords do not match". |
| 1 Register with a role | 1.6 | `validation.test.ts › validateEmail` | `rejects an invalid email address` | Input "safeplate.com". Expected: { valid: false } with "email is invalid". |
| 1 Register with a role | 1.8 | `validation.test.ts › validateEmail` | `rejects a SQL-injection string` | Input "' OR 1=1--". Expected: { valid: false }, so no database call is made. |
| 5 Mark checklist items pass or fail | 5.3 | `validation.test.ts › findUnmarkedItems` | `lists every unmarked item` | Three items, the second unmarked. Expected: returns the second item's name. |
| 6 Attach a written comment | 6.3 | `validation.test.ts › validateComment` | `rejects a whitespace-only comment` | Input "   ". Expected: { valid: false }; the comment is not saved. |
| 7 Attach a photo | 7.2 | `validation.test.ts › validatePhoto` | `rejects an unsupported file type` | File type "text/plain", 1 KB. Expected: { valid: false } listing JPEG, PNG and WebP. |
| 7 Attach a photo | 7.3 | `validation.test.ts › validatePhoto` | `rejects a file larger than 5 MB` | JPEG of 5 MB + 1 byte. Expected: { valid: false } with the 5 MB limit message. |
| 8 Set a remediation deadline | 8.1 | `validation.test.ts › validateDeadline` | `accepts a future date` | Today + 7 days. Expected: { valid: true }. |
| 8 Set a remediation deadline | 8.2 | `validation.test.ts › validateDeadline` | `rejects a past date` | Yesterday. Expected: { valid: false } with an error message. |
| 9 Submit a completed inspection | 9.3 | `validation.test.ts › validateInspectionSubmit` | `rejects a failed item with no deadline` | One item "fail" with a comment but no deadline. Expected: { valid: false } asking for a deadline. |
| 12 Upload remediation evidence | 12.2 | `deadlines.test.ts › evidenceStatusForSubmission` | `marks late evidence as resolved late` | Deadline yesterday, evidence submitted today. Expected: submission accepted, "resolved late". |
| 13 View remediation deadlines | 13.1 | `deadlines.test.ts › getDaysRemaining` | `returns the days left until the deadline` | Today 2026-11-15, deadline 2026-11-18. Expected: 3. |
| 13 View remediation deadlines | 13.2 | `deadlines.test.ts › isOverdue` | `is true after the deadline with no evidence` | Deadline yesterday, no evidence. Expected: true. |
| 15 Approve fix | 15.3 | `review.test.ts › allItemsResolved` | `is true only when every item is resolved` | [resolved, resolved] → true; [resolved, pending] → false. |
| 16 Reject fix & schedule re-inspection | 16.2 | `review.test.ts › validateRejectionReason` | `rejects a blank reason` | Input "". Expected: { valid: false } prompting for a reason. |
| 16 Reject fix & schedule re-inspection | 16.3 | `review.test.ts › validateFollowUpDate` | `rejects a follow-up date in the past` | Yesterday. Expected: { valid: false } with an error message. |
| 17 Flag overdue issues | 17.1 | `deadlines.test.ts › shouldFlagOverdue` | `flags an expired item with no evidence` | Deadline passed, no evidence, not resolved. Expected: true. |
| 17 Flag overdue issues | 17.2 | `deadlines.test.ts › shouldFlagOverdue` | `does not flag an item with evidence already submitted` | Deadline passed, evidence submitted before the deadline. Expected: false. |
| 17 Flag overdue issues | 17.3 | `deadlines.test.ts › shouldFlagOverdue` | `does not flag a resolved item` | Status "resolved", deadline passed. Expected: false. |
| 1 Register with a role | 1.7 | `sprint3.test.ts › validateRole` | `rejects a registration with no role selected` | `undefined` → { valid: false } with “Select a role”. |
| 1 Register with a role | 1.1 / 1.2 | `sprint3.test.ts › registrationSuccessMessage` | `names the role the account was registered with` | inspector / store owner → message naming that role. |
| 3 Link account to store | 3.1 / 3.2 | `sprint3.test.ts › validateLicenseNumber` | `normalizes spacing and case…`, `rejects malformed licence numbers…` | " fb-10234 " → valid; "", "x", "' OR 1=1--" → invalid. |
| 3 Link account to store | 3.2 / 3.3 | `sprint3.test.ts › linkStoreErrorMessage` | `explains an unknown licence number`, `explains a store already linked to another owner` | P0002 → “No store is registered…”; 42501 → “…another owner…”. |
| 3 Link account to store | 3.4 | `sprint3.test.ts › store switcher` | `shows only the selected store's tickets`, `shows every store when…` | Selected store → its tickets only; unknown store → all tickets. |

### Other automated tests (boundary cases)

| # | Test file › function | Test (`it`) | Input → expected output |
| --- | --- | --- | --- |
| 1 | `deadlines.test.ts › getDaysRemaining` | `returns 0 on the deadline day` | Deadline equal to today → 0. |
| 2 | `validation.test.ts › validateEmail` | `rejects an empty email` | `""` → { valid: false }, no exception. |
| 3 | `validation.test.ts › validatePhoto` | `accepts a file exactly at the size limit` | JPEG of exactly 5 MB → { valid: true }. |

## Baseline release checks

```bash
pnpm run lint
pnpm exec next build --webpack
```

Run both commands before release. They were used for every implementation delivery to date.
