# SafePlate Test Traceability

## Test approach

Automated unit tests run with Vitest (`pnpm test`):

- `src/test/db/` — every database function, trigger and access rule, run against the
  real `supabase/schema.sql` in an in-memory Postgres (PGlite) with Supabase-style
  roles, `auth.uid()` and storage policies.
- `src/lib/__tests__/` — helper logic (deadlines, history, notifications, auth).
- `src/components/__tests__/` — every form, list and page, rendered in jsdom with
  React Testing Library and a mocked Supabase client.
- `src/test/fuzz/` — property-based fuzz tests (fast-check) on the helpers and the
  database functions; see **Fuzz testing** below.

In total 263 tests in 20 files. GitHub Actions runs them, with lint, type check
and build, on every push and pull request.

This file also lists manual acceptance tests for every user story. Acceptance
criteria are numbered as in the Sprint 3 report; the coverage table below maps each one to its tests. Run them
against production or a local build. Create an inspector, an owner with a linked
store, and a second owner to check data isolation. Use unique test emails.

**Where things are.** Both workspaces share a sidebar that stays on every page.
Store owners: **Home** (fix priorities, suspension banner), **Tickets** (every
ticket, with search and filters), **Stores** (linked stores, inspection history,
**Link a store**). Inspectors: **Home** (overdue issues, evidence to review,
follow-up inspections), **Inspect** (the three-step checklist), **Stores**
(operating status, store directory and history, **Register a licensed store**).
Notifications sit in a panel pinned to the right on wide screens and behind the
bell on narrower ones.

## Acceptance criteria coverage

Every acceptance criterion in the Sprint 3 report (Stories 1–25), numbered as in the report, with the automated tests (Vitest, run in CI on every push and pull request) and the manual acceptance tests below that cover it. Automated test names are `file › test`. A dash means the criterion is covered by the other column.

| AC | Criterion | Automated tests | Manual tests |
| --- | --- | --- | --- |
| 1.1 | Registration as an inspector | forms.test.tsx › registers with the chosen role and opens that role's workspace; sprint3.test.ts › names the role the account was registered with; accounts-and-stores.test.ts › creates a profile with the chosen role and name | MAN-1.1, MAN-S3-1.1 |
| 1.2 | Registration as a store owner | same tests as 1.1 | MAN-1.1, MAN-S3-1.1 |
| 1.3 | Existing email address | forms.test.tsx › AC1.3 says the email is already registered instead of promising a confirmation email | MAN-1.3 |
| 1.4 | Invalid password | validation.test.ts › rejects a password shorter than 8 characters | — |
| 1.5 | Mismatched passwords | validation.test.ts › rejects mismatched passwords; forms.test.tsx › refuses mismatched passwords before any request | — |
| 1.6 | Invalid email address | validation.test.ts › rejects an invalid email address; rejects an empty email | — |
| 1.7 | Registration without a role | forms.test.tsx › asks for a role when none is chosen and does not contact Supabase; sprint3.test.ts › rejects a registration with no role selected; accounts-and-stores.test.ts › refuses a registration with no role | MAN-S3-1.7 |
| 1.8 | Malicious username | validation.test.ts › rejects a SQL-injection string | — |
| 2.1 | Successful login | forms.test.tsx › sends inspectors to /inspector and store owners to /owner; auth.test.ts › returns the signed-in user's name, role and email | MAN-2.1 |
| 2.2 | Incorrect password | forms.test.tsx › shows an error for wrong credentials | MAN-2.2 |
| 2.3 | Unknown account (non-existent email) | forms.test.tsx › shows an error for wrong credentials | MAN-2.3 |
| 2.4 | Malicious input (SQL injection) | validation.test.ts › rejects a SQL-injection string | MAN-2.4 |
| 3.1 | Successful linking of a store | accounts-and-stores.test.ts › links a store to the owner who enters its licence number, ignoring case and spaces; forms.test.tsx › links the store and confirms by name | MAN-S3-3.1 |
| 3.2 | Unknown licence number | accounts-and-stores.test.ts › refuses an unknown licence number; forms.test.tsx › explains an unknown licence number and a store linked to another owner; sprint3.test.ts › explains an unknown licence number | MAN-S3-3.2 |
| 3.3 | Store owned by someone else | accounts-and-stores.test.ts › refuses a store already linked to another owner, and re-linking your own; sprint3.test.ts › explains a store already linked to another owner | MAN-S3-3.3 |
| 3.4 | Switching between linked stores | sprint3.test.ts › shows only the selected store's tickets; shows every store when the selection is not one of the owner's stores | MAN-S3-3.4 |
| 3.5 | Denied access to an unlinked store | accounts-and-stores.test.ts › shows owners only their own stores and inspectors every store | MAN-3.1 |
| 3.6 | Inspector registers a licensed store | accounts-and-stores.test.ts › lets an inspector register a licensed store with no owner yet; forms.test.tsx › registers the store and confirms it | MAN-S3-3.6 |
| 3.7 | Duplicate licence number | accounts-and-stores.test.ts › refuses a malformed licence number, a short name and a duplicate licence; forms.test.tsx › explains a duplicate licence number | MAN-S3-3.7 |
| 3.8 | Form and database agree on licence numbers | fuzz.test.ts › the form and the database agree on which licence numbers are valid; link_store_by_license only ever answers with its documented errors | MAN-S3-3.8 |
| 4.1 | Successful start of an inspection | inspections.test.ts › records an in-progress inspection with its inspector and start time; forms.test.tsx › starts an inspection for the chosen store and shows who started it and when | MAN-4.1, MAN-S3-4.1 |
| 4.2 | Starting without selecting a store | inspections.test.ts › refuses owners, a missing store, an unknown store and a store no owner has linked | MAN-4.2 |
| 4.3 | Store owner attempts to open a checklist | inspections.test.ts › refuses owners, a missing store…; display-and-pages.test.tsx › sends inspectors away from owner pages and owners away from inspector pages | MAN-4.3 |
| 4.4 | Resume or discard an inspection | inspections.test.ts › resumes the same in-progress inspection instead of starting a second; lets only the inspector who started it discard an in-progress inspection; forms.test.tsx › discards an in-progress inspection | MAN-S3-4.4 |
| 4.5 | Store not linked by its owner | inspections.test.ts › refuses … a store no owner has linked; forms.test.tsx › does not start an inspection of a store no owner has linked | MAN-S3-4.5 |
| 4.6 | In-progress inspections are private | inspections.test.ts › hides in-progress inspections from the store owner | MAN-S3-4.6 |
| 5.1 | Marking an item as pass | forms.test.tsx › submits a passing inspection with every item marked | MAN-5.1 |
| 5.2 | Marking an item as fail | forms.test.tsx › asks for every item to be marked, and for a comment and deadline on failed items | MAN-5.2 |
| 5.3 | Submitting with an unmarked item | validation.test.ts › lists every unmarked item; inspections.test.ts › refuses an unmarked item, an empty checklist and notes over 1000 characters | MAN-5.3 |
| 5.4 | Changing a mark before submission | — | MAN-5.4 |
| 6.1 | Flagged item missing a comment | inspections.test.ts › refuses a failed item without a comment, without a deadline, or with a past deadline; forms.test.tsx › asks for … a comment and deadline on failed items | MAN-6.1 |
| 6.2 | Successful comment on a flagged item | inspections.test.ts › records a fail and raises a ticket listing only the failed items | MAN-9.2 |
| 6.3 | Comment with only blank spaces | validation.test.ts › rejects a whitespace-only comment | — |
| 7.1 | Attaching a comment and photo | forms.test.tsx › uploads a failed item's photo, and removes it again if the submission fails; inspections.test.ts › lets inspectors upload only into their own folder | MAN-7.1 |
| 7.2 | Unsupported photo file type | validation.test.ts › rejects an unsupported file type; forms.test.tsx › rejects an unsupported photo type for a failed item | MAN-7.2 |
| 7.3 | Photo larger than the size limit | validation.test.ts › rejects a file larger than 5 MB; photo-shrink.test.ts › lowers quality and size until the photo fits 5 MB; forms.test.tsx › resizes a large photo for a failed item before uploading it | MAN-12.5 |
| 8.1 | Setting a valid deadline | validation.test.ts › accepts a future date; inspections.test.ts › accepts a deadline of today (US Central) | MAN-8.1 |
| 8.2 | Deadline in the past | validation.test.ts › rejects a past date; inspections.test.ts › refuses … a past deadline | MAN-8.3 |
| 8.3 | No deadline for a passed item | inspections.test.ts › records a pass when every item passes and raises no ticket | MAN-9.1 |
| 8.4 | Deadline must be a real date | fuzz.test.ts › validateDeadline only accepts real YYYY-MM-DD dates on or after today; regression: a failed item with an impossible deadline is refused; isIsoDate agrees with the calendar | MAN-S3-8.4 |
| 9.1 | Submission with no flagged items | inspections.test.ts › records a pass when every item passes and raises no ticket | MAN-9.1 |
| 9.2 | Submission with flagged items | inspections.test.ts › records a fail and raises a ticket listing only the failed items | MAN-9.2 |
| 9.3 | Flagged item missing a deadline | validation.test.ts › rejects a failed item with no deadline; inspections.test.ts › refuses a failed item … without a deadline | MAN-8.2, MAN-9.3 |
| 10.1 | Notification for a new ticket | inspections.test.ts › delivers the ticket and a 'ticket issued' notification to the store owner only; remediation.test.tsx › shows each kind of notification with its message and details | MAN-10.1 |
| 10.2 | No notification for a passed inspection | inspections.test.ts › records a pass when every item passes and raises no ticket | MAN-10.2 |
| 10.3 | No notification for another store's ticket | inspections.test.ts › delivers the ticket … to the store owner only | MAN-10.1 |
| 11.1 | Viewing flagged issue details | display-and-pages.test.tsx › owner ticket page lists the ticket's items with an evidence upload form for its owner | MAN-11.1 |
| 11.2 | Flagged item without a photo | — | MAN-S3-11.2 |
| 11.3 | Viewing another store's ticket | display-and-pages.test.tsx › AC12.3 owner ticket page shows 'Not authorized' for another owner's ticket; inspections.test.ts › shows a store owner the photos on their own tickets only | MAN-11.3 |
| 12.1 | Evidence before the deadline | remediation.test.ts › AC12.1 attaches the photo and note…; remediation.test.tsx › AC12.1 uploads the photo… | MAN-12.1 |
| 12.2 | Evidence after the deadline | remediation.test.ts › AC12.2 still accepts evidence after the deadline and marks it resolved late; deadlines.test.ts › marks late evidence as resolved late | MAN-12.2 |
| 12.3 | Submission by a non-owner | remediation.test.ts › AC12.3 refuses another owner, both in storage and in the function; remediation.test.tsx › AC12.3 shows the authorization error… | MAN-12.3 |
| 13.1 | Viewing deadlines | display-and-pages.test.tsx › shows the deadline with a countdown in the viewer's local date; deadlines.test.ts › returns the days left until the deadline | MAN-13.1 |
| 13.2 | Deadline already passed | deadlines.test.ts › is true after the deadline with no evidence; display-and-pages.test.tsx › OverdueNotice appears only after the deadline | MAN-13.2 |
| 13.3 | Issues ordered by deadline | helpers.test.ts › sortByDeadline puts items needing action first, earliest deadline first, no deadline last | MAN-13.3 |
| 13.4 | Urgency colours | display-and-pages.test.tsx › marks due-today and overdue deadlines as urgent; helpers.test.ts › deadlineUrgency maps days left to overdue / today / soon (≤3) / upcoming / none | MAN-13.4 |
| 13.5 | Submitted items leave the list | helpers.test.ts › needsAction is true until evidence is submitted or the item is resolved; settledLabel replaces the countdown… | MAN-13.5 |
| 14.1 | Reviewing submitted evidence | remediation.test.ts › Story 14: shows the issuing inspector the pending evidence…; display-and-pages.test.tsx › shows the inspection photo beside the owner's evidence, the note and the decision form | MAN-14.1 |
| 14.2 | No evidence awaiting review | display-and-pages.test.tsx › shows an empty state when nothing is waiting | MAN-14.2 |
| 14.3 | Store owner attempts to review evidence | remediation.test.ts › only the issuing inspector can decide; owners and other inspectors are refused | MAN-14.3 |
| 14.4 | Request new evidence | remediation.test.ts › requesting new evidence needs feedback, can extend the deadline, and lets the owner resubmit; remediation.test.tsx › requests new evidence only with feedback… | MAN-14.4 |
| 14.5 | Request new evidence without feedback | same tests as 14.4 | MAN-14.5 |
| 14.6 | Only the issuing inspector reviews | remediation.test.ts › only the issuing inspector can decide…; remediation.test.tsx › shows the authorization error when someone other than the issuing inspector decides | MAN-14.6 |
| 15.1 | Approval of valid evidence | remediation.test.ts › Story 15 (AC15.1): approving resolves the item and notifies the owner; remediation.test.tsx › Story 15: approves the fix and confirms the owner was notified | MAN-15.1 |
| 15.2 | Approving an item without evidence | remediation.test.ts › Story 15: an item without submitted evidence cannot be approved | MAN-15.2 |
| 15.3 | Closing a ticket when all items are resolved | remediation.test.ts › Story 15: the ticket closes when the last item is resolved…; review.test.ts › is true only when every item is resolved | MAN-15.3 |
| 15.4 | Resolved items stay resolved | remediation.test.ts › an owner cannot resubmit evidence for a resolved item | MAN-15.4 |
| 16.1 | Rejection and re-inspection | remediation.test.ts › Story 16 (AC16.1): rejecting schedules a follow-up…; remediation.test.tsx › AC16.1 rejects with a reason and a future follow-up time | MAN-16.1 |
| 16.2 | Rejection without a reason | remediation.test.ts › Story 16 (AC16.2): refuses a rejection without a reason…; remediation.test.tsx › AC16.2 blocks a rejection without a reason…; review.test.ts › rejects a blank reason | MAN-16.2 |
| 16.3 | Follow-up date in the past | remediation.test.tsx › AC16.3 refuses a follow-up time in the past; review.test.ts › rejects a follow-up date in the past | MAN-16.3 |
| 17.1 | Deadline passes with no evidence | remediation.test.ts › AC17.1 flags an item past its deadline with no evidence as overdue and notifies the inspector; deadlines.test.ts › flags an expired item with no evidence | MAN-17.1 |
| 17.2 | Evidence already submitted | remediation.test.ts › AC17.2 leaves an item with evidence submitted before the deadline as pending review | MAN-17.2 |
| 17.3 | Resolved item is not flagged | remediation.test.ts › AC17.3 never flags a resolved item…; deadlines.test.ts › does not flag a resolved item | MAN-17.3 |
| 17.4 | Each item flagged once | — | MAN-17.4 |
| 18.1 | Successful suspension | suspensions-and-history.test.ts › records the suspension, marks the store suspended and notifies the owner with the reason; is visible to every inspector but not to other store owners | MAN-18.1 |
| 18.2 | Suspension without a reason | suspensions-and-history.test.ts › requires a reason, refuses a second suspension…; remediation.test.tsx › requires a reason before suspending, then suspends and confirms | MAN-18.2 |
| 18.3 | Store owner attempts to change status | suspensions-and-history.test.ts › refuses store owners: they cannot suspend, lift, or edit the record | MAN-18.3 |
| 18.4 | Lift a suspension | suspensions-and-history.test.ts › lifting needs a reason, keeps the record, reactivates the store and notifies the owner; remediation.test.tsx › requires a reason to lift a suspension, then lifts it | MAN-18.4 |
| 18.5 | Inspecting a suspended store | — | MAN-18.5 |
| 19.1 | Warning before the deadline | remediation.test.ts › Story 19: warns the owner once when a deadline is within 3 days… | MAN-19.1 |
| 19.2 | No warning once evidence is submitted | remediation.test.ts › Story 19: no warning for … items with evidence | MAN-19.2 |
| 19.3 | No warning when the deadline is far away | remediation.test.ts › Story 19: no warning for deadlines more than 3 days away… | MAN-19.3 |
| 19.4 | One warning per deadline | remediation.test.ts › Story 19: warns the owner once …, and again for an extended deadline | MAN-19.4 |
| 19.5 | Only the store owner is warned | — | MAN-19.5 |
| 20.1 | Inspector retrieves history for any store | suspensions-and-history.test.ts › AC20.1 gives an inspector the full history of any store…; display-and-pages.test.tsx › AC20.1 inspector history page… | MAN-20.1 |
| 20.2 | Store with no inspections | suspensions-and-history.test.ts › returns an empty history for a store that was never inspected…; helpers.test.ts › handles a store with no inspections | MAN-20.2 |
| 20.3 | Invalid store ID | suspensions-and-history.test.ts › … 'Store not found' for an unknown store; display-and-pages.test.tsx › AC20.1 … 'Store not found' for a bad ID | MAN-20.3 |
| 21.1 | Owner retrieves own store's history | suspensions-and-history.test.ts › AC21.1 gives a store owner the full history of their own store; display-and-pages.test.tsx › AC21.1 owner history page… | MAN-21.1 |
| 21.2 | Owner requests another store's history | suspensions-and-history.test.ts › AC21.2 refuses another owner's store…; display-and-pages.test.tsx › AC21.2 …; inspection-report.test.tsx › refuses an owner opening another owner's store (AC21.2) | MAN-21.2 |
| 21.3 | Own store with no inspections | display-and-pages.test.tsx › titles it as the owner's compliance history, and handles a store with no inspections | MAN-21.3 |
| 22.1 | Search stores | search-and-filters.test.tsx › finds a store by licence number typed with a space; filters.test.ts › searches by name, licence number and address; ignores case, and spaces or dashes in licence numbers | MAN-F.1, MAN-F.3 |
| 22.2 | Filter stores by status | search-and-filters.test.tsx › lists every store with counts for each status; filters.test.ts › filters by status: active, suspended or not linked | MAN-F.2 |
| 22.3 | Search and filter tickets | search-and-filters.test.tsx › shows only overdue tickets; searches by issue or inspector comment; shows counts and an Overdue badge on tickets with overdue items; filters.test.ts › filters open, overdue only and resolved tickets | MAN-F.4 |
| 22.4 | Nothing matches | search-and-filters.test.tsx › shows only suspended stores, then clears the filters from the empty state | MAN-F.2 |
| 23.1 | Open a report | inspection-report.test.tsx › shows the store, result, inspector, every checklist item, deadlines, statuses and notes; each inspection in the history links to its printable report; report.test.ts › attaches each failed item's ticket status and the deadline now in force | MAN-R.1 |
| 23.2 | Print or save as PDF | inspection-report.test.tsx › the print button opens the browser's print dialog; titles the page with the store and date, which names the saved PDF | MAN-R.2 |
| 23.3 | Report not allowed | inspection-report.test.tsx › refuses an owner opening another owner's store (AC21.2); says 'Inspection not found' for an unknown inspection or a malformed link | MAN-R.3 |
| 24.1 | Large photo made smaller | photo-shrink.test.ts › resizes a large phone photo to at most 2048 px as an upright JPEG; describes a resized photo with its new and original size; forms.test.tsx › resizes a large photo for a failed item before uploading it | MAN-12.5 |
| 24.2 | Small photo unchanged | photo-shrink.test.ts › leaves a small photo unchanged without decoding it; describes a small photo without resizing it | MAN-12.5 |
| 24.3 | Still too large or wrong type | photo-shrink.test.ts › rejects an unsupported type, and a photo still over 5 MB after resizing; validation.test.ts › rejects an unsupported file type | MAN-7.2, MAN-12.5 |
| 25.1 | Menu on every page | — | MAN-25.1 |
| 25.2 | Notifications always in reach | — | MAN-25.2 |
| 25.3 | Guided checklist | — | MAN-25.3 |
| 25.4 | Works on a phone | — | MAN-25.4 |

104 criteria: 95 have automated tests, 99 have manual tests, and every criterion has at least one.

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
| MAN-1.3 | AC1.3: Register again with an email address that already has an account. | No account is created and an error says the email address is already registered. |
| MAN-1.1 | Register one new F&B inspector and one new store owner. Sign in with both accounts. | The inspector reaches `/inspector`; the owner reaches `/owner`; each sees only their role's workspace. |

### Story 2: Secure login

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC2.1 Successful login | `signInWithPassword` authenticates and redirects based on the database profile role. | **MAN-2.1:** Sign in with valid inspector credentials, then valid owner credentials. | Each account is authenticated and reaches the correct dashboard. |
| AC2.2 Incorrect password | Authentication errors retain the user on the sign-in page. | **MAN-2.2:** Use a valid registered email with a wrong password. | No login occurs and “Invalid email or password” is displayed. |
| AC2.3 Unknown account | Supabase Auth returns the same error as for a wrong password, so the app does not reveal which emails are registered. | **MAN-2.3:** Sign in with an email that has no account. | No login occurs and “Invalid email or password” is displayed. |
| AC2.4 Malicious input / SQL injection | Email format validation rejects malformed input before authentication; Supabase Auth does not interpolate SQL. | **MAN-2.4:** Enter `' OR 1=1 --` as the email and any password. | No login occurs and “Enter a valid email address and password” is displayed. |

### Navigation behavior

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-NAV-1 | While signed in, select **Sign out** (the icon on the account card at the bottom of the sidebar, or in the top bar on a phone). | The session ends and the user lands on `/`, the sign-in page. |
| MAN-NAV-2 | Open `/` while signed out, then select **Create an account**. | `/` is a sign-in page and registration opens at `/register`. |

## Store ownership and opening an inspection

### Story 3: Link a store to its owner

**Production code:** Inspectors register licensed stores with `register_store_license`
(`RegisterStoreForm`); owners link one with `link_store_by_license` (`StoreLinkForm`).
Store RLS policies restrict each owner to their own stores. The store dropdown
beside the **Home** and **Tickets** headings filters tickets to one store (`resolveSelectedStore`, `forStore`).

| Acceptance criterion | Test case | Expected result |
| --- | --- | --- |
| AC3.1 Successful linking | **MAN-S3-3.1** (Sprint 3 section) | The store is linked and shown with its licence number. |
| AC3.2 Unknown licence number | **MAN-S3-3.2** | Not linked; “No store is registered under that licence number…” |
| AC3.3 Store owned by someone else | **MAN-S3-3.3** | Not linked; “That store is already linked to another owner’s account.” |
| AC3.4 Switching between stores | **MAN-S3-3.4** | Only the chosen store’s tickets and priorities are shown. |
| AC3.5 Denied access to an unlinked store | **MAN-3.1:** Owner A links a store. Sign out and sign in as Owner B. | Owner A sees the store; Owner B cannot view or manage it. |
| AC3.6 Inspector registers a licensed store | **MAN-S3-3.6** | The store is registered with no owner. |
| AC3.7 Duplicate licence number | **MAN-S3-3.7** | Refused: “A store is already registered under licence …” |

### Story 4: Inspector selects a store and opens a checklist

**Production code:** Selecting a store calls `start_inspection`, which creates an
`in_progress` inspection (or resumes the inspector’s open one); `submit_inspection`
records the result and raises the ticket; `discard_inspection` deletes an open one.

| Acceptance criterion | Test case | Expected result |
| --- | --- | --- |
| AC4.1 Successful start | **MAN-4.1:** As an inspector, select a store whose owner has linked it. Also **MAN-S3-4.1**. | The checklist opens unmarked with “In progress · Started <date> by <inspector>”. |
| AC4.2 No store selected | **MAN-4.2:** Open **Inspect** in the inspector workspace without selecting a store. | Only step 1, **Select a store**, is shown; the checklist and **Submit inspection** appear once a store is chosen. |
| AC4.3 Store owner attempts to open a checklist | **MAN-4.3:** As a store owner, open `/inspector?view=inspect`. | The owner is redirected to `/owner`; no checklist is shown. |
| AC4.4 Resume or discard | **MAN-S3-4.4** | The same inspection resumes; **Discard** deletes it. |
| AC4.5 Store not linked by its owner | **MAN-S3-4.5** | No inspection starts; the store is labelled “Not linked by owner” and the database refuses it (“…has not been linked by its owner yet…”). |
| AC4.6 In-progress inspections are private | **MAN-S3-4.6** | The in-progress inspection is not in the owner’s history. |

## Conducting an inspection

### Story 5: Mark items pass or fail

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC5.1 Mark pass | The checklist stores `result: "pass"` without evidence requirements. | **MAN-5.1:** Mark an unmarked item **Pass**. | The item is shown as passed; no comment or photo is required. |
| AC5.2 Mark fail | Failed state reveals evidence and deadline controls. | **MAN-5.2:** Mark an unmarked item **Fail**. | Comment, photo, and remediation-deadline controls are shown. |
| AC5.3 Submit with unmarked item | The checklist calculates `unmarkedItems` before inserting an inspection. | **MAN-5.3:** Leave one item unmarked and submit. | Submission is rejected and names the unmarked item. |
| AC5.4 Changing a mark | Marks can be changed until the inspection is submitted; the latest mark is saved. | **MAN-5.4:** Mark an item **Fail**, then **Pass**, and submit. | The item is saved as passed and needs no comment, photo or deadline. |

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
| MAN-10.2 | AC10.2: Submit an inspection where every item passes for Owner A’s store. Sign in as Owner A. | No ticket and no new-ticket notification. |
| MAN-10.1 | AC10.1 / AC10.3: Submit an inspection with at least one valid failed item for Owner A’s store. Sign in as Owner A, then Owner B. | Owner A sees “New inspection ticket” and the ticket. Owner B sees neither. |

### Story 11: View comments and photos

**Production code:** The owner page creates short-lived signed URLs after an
owner-scoped ticket query. Storage RLS permits only a ticket’s owner to read its
referenced photo.

| Test ID | Manual test case | Expected result |
| --- | --- | --- |
| MAN-11.1 | AC11.1: Sign in as the linked owner for the ticket created in MAN-7.1. | Every failed item shows its comment and deadline; the evidence item has a working photo link. |
| MAN-11.2 | AC11.2: see **MAN-S3-11.2**. | “No photo attached” beside the comment. |
| MAN-11.3 | AC11.3: Sign in as a different owner and attempt to access the first owner’s ticket/evidence through normal app navigation. | The other owner cannot view the ticket or photo. |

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
| Large phone photo (Story 24) | Photos over 1.5 MB are resized in the browser (longest side 2048 px, JPEG) before upload, so photos over 5 MB no longer fail. Automated: `photo-shrink.test.ts`. | **MAN-12.5:** Choose a phone photo over 5 MB as evidence (or as a failed item's photo on the checklist). | The form shows "Preparing photo…", then the new size and "resized from" the original size. Submitting succeeds and the stored photo opens upright. |

### Story 13: See the remediation deadline for each issue

**Production code:** `DeadlineBadge` shows each flagged item's deadline as a
readable date with a countdown worked out from the owner's own local date, so
“Due today” is right in the owner's timezone. `sortByDeadline` orders items
needing action by earliest deadline; items with submitted evidence come last.
The **Fix priorities** card on **Home** lists every outstanding item across open tickets.

Acceptance criteria are numbered as in the Sprint 3 report.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC13.1 Deadline on every issue | Each flagged item on the dashboard and ticket page shows **Fix by:** with the formatted date and a countdown. | **MAN-13.1:** As Owner A, open the workspace and a ticket page for a ticket with two failed items. | Every item shows its deadline (e.g. “Fix by: Fri, Nov 20, 2026 · Due in 5 days”). |
| AC13.2 Deadline already passed | A passed deadline with no evidence shows **Overdue by N days** in red, and the ticket shows the overdue notice. | **MAN-13.2:** In the Supabase SQL editor, set an item's deadline (no evidence) to yesterday. Reload the workspace and ticket. | “Overdue by 1 day” in red, listed first in **Fix priorities**. |
| AC13.3 Prioritized by deadline | **Fix priorities** lists outstanding items from all open tickets, earliest deadline first. Ticket items are sorted the same way. | **MAN-13.3:** Create two tickets for Owner A whose items have different deadlines (e.g. +7 days and +1 day). Open the workspace. | The +1 day item appears first in **Fix priorities** and first within its ticket. |
| AC13.4 Urgency is clear | Overdue and due-today items are red, items due within 3 days are amber, later items are neutral. | **MAN-13.4:** In the Supabase SQL editor, set one item's deadline to today, one to tomorrow and one to a past date. Reload the workspace. | Labels read “Due today” (red), “Due tomorrow” (amber) and “Overdue by N days” (red). The overdue item is listed first. |
| AC13.5 Submitted items drop off the list | Items with evidence submitted leave **Fix priorities** and show “Evidence submitted” instead of a countdown. | **MAN-13.5:** Submit evidence for one item (MAN-12.1) and return to the workspace. | That item is no longer in **Fix priorities**; on its ticket it shows “Evidence submitted” and is listed after outstanding items. |
| Data isolation | Deadlines come from the owner-scoped ticket query (RLS). | **MAN-13.6:** Sign in as Owner B. | Owner B sees none of Owner A's deadlines or priorities. |

### Story 14: Review evidence submitted by a store owner

**Production code:** The inspector's **Home** shows **Evidence to review**: every
flagged item on the inspector's own open tickets with status
`pending_inspector_review`, oldest submission first, with the inspection photo
beside the owner's evidence. `review_ticket_evidence` only lets the inspector who
raised the ticket decide. **Approve fix** sets the item to `resolved`; the ticket
becomes `resolved` once every item is. **Request new evidence** requires feedback, can set
a new deadline (today or later) and returns the item to the owner (`open`,
`review_decision: "not_resolved"`). Owners cannot resubmit a resolved item.

Acceptance criteria are numbered as in the Sprint 3 report.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC14.1 Inspector sees submitted evidence | The queue lists pending evidence from the inspector's own tickets with both photos, the owner's note, submission time and late status. | **MAN-14.1:** As Owner A, submit evidence (MAN-12.1). Sign in as the inspector who raised the ticket. | **Evidence to review** shows the item, store, finding, inspection photo, evidence photo and note. |
| AC14.2 No evidence awaiting review | With nothing pending, **Evidence to review** shows an empty state. | **MAN-14.2:** Sign in as an inspector with no pending evidence. | “No evidence is waiting for your review.” |
| AC15.1 / AC15.3 Mark resolved (Story 15) | The item becomes **Resolved**; when it is the last open item the ticket becomes `resolved`. | **MAN-15.3:** Select **Approve fix** (optionally with a comment). Sign in as Owner A. | The item leaves the queue. Owner A sees **Resolved** with the inspector's confirmation, the item leaves **Fix priorities** and no upload form is shown. With all items resolved the ticket shows `resolved`. |
| AC14.4 / AC14.5 Request new evidence (feedback required) | Feedback is required; the item returns to the owner with the feedback and optional new deadline. | **MAN-14.5:** Select **Request new evidence…** with no feedback. **MAN-14.4:** Then with feedback and a new deadline. Sign in as Owner A. | Without feedback an error asks for it. With feedback, Owner A sees **Not resolved – resubmit**, the feedback and the new deadline; the item is back in **Fix priorities** and can be resubmitted. |
| AC14.6 Only the issuing inspector can decide (AC14.3 for store owners) | The function rejects any other user with `42501`; RLS hides other inspectors' tickets. | **MAN-14.6:** Sign in as a different inspector. **MAN-14.3:** As Owner A, call `review_ticket_evidence` from the browser console. | The other inspector's queue does not include the item. The console call is rejected with “You are not authorized to review evidence for this ticket.” |
| AC15.4 Resolved items stay resolved (Story 15) | `submit_ticket_evidence` rejects evidence for a resolved item; a resolved ticket accepts no new reviews or evidence. | **MAN-15.4:** As Owner A, call `submit_ticket_evidence` for a resolved item from the console. | Rejected with “The inspector has already marked this item as resolved.” |

### Story 15: Approve a submitted fix

**Production code:** **Approve fix** calls `review_ticket_evidence` with
`resolved`. In the same transaction the item's status becomes `resolved` and an
`item_approved` row is added to `owner_notifications` for the ticket's owner.
The **Notifications** panel (pinned on the right on wide screens, behind the bell
on narrower ones) lists unread notifications with **Mark as read** /
**Mark all as read** (`mark_owner_notifications_read`).

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC15.1 Approval of valid evidence | The item's status changes to `resolved` and the store owner receives an `item_approved` notification naming the item and store. | **MAN-15.1:** As Owner A, submit evidence (MAN-12.1). As the issuing inspector, open **Evidence to review** and select **Approve fix**. Sign in as Owner A. | The inspector sees “Approved. The issue is resolved and the store owner has been notified.” Owner A's **Notifications** shows **Fix approved** for that item and store, and the item shows **Resolved**. |
| AC15.2 Approving an item without evidence | `review_ticket_evidence` refuses any decision on an item with no evidence waiting (fixed in Sprint 3, migration 20261211000000). | **MAN-15.2:** As the issuing inspector, call `review_ticket_evidence` from the browser console for an item with no evidence. | Refused: “This item has no evidence waiting for review.” The item is unchanged. |
| Requesting new evidence does not notify approval | Only an approval creates an `item_approved` notification. | **MAN-15.5:** As the inspector, select **Request new evidence…** with feedback for another item. Sign in as Owner A. | No **Fix approved** notification for that item; the feedback shows on the item instead. |
| Notifications are private and can be cleared | RLS limits notifications to their owner; only the owner can mark them read. | **MAN-15.6:** As Owner A select **Mark as read**, then reload. Sign in as Owner B. | The notification no longer shows for Owner A. Owner B never sees Owner A's notifications. |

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
| AC16.3 Follow-up date in the past | The form and function refuse a missing or past time. | **MAN-16.3:** Enter a reason but no date (or a past time) and confirm. | “Choose a future date and time for the follow-up inspection.” Nothing changes. |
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
so the check is safe to run more than once. Inspectors see it in **Notifications** and in
the **Overdue issues** list on **Home**; owners see an **Overdue** badge and can still submit
late evidence (AC12.2).

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC17.1 Deadline passes with no evidence | The daily check sets the item to `overdue` and notifies the assigned inspector. | **MAN-17.1:** In the Supabase SQL editor, set one flagged item's `remediation_deadline` on an open ticket to yesterday (no evidence submitted), then run `select private.run_deadline_check();`. Sign in as the inspector who raised the ticket, then as the owner. | The function returns `{"overdue": 1, …}`. The inspector sees **Issue overdue** under **Notifications** and the item under **Overdue issues**; the owner sees an **Overdue** badge. |
| AC17.2 Evidence submitted before the deadline | Items in `pending_inspector_review` are skipped. | **MAN-17.2:** Submit evidence for an item (MAN-12.1), then set its deadline to yesterday and run `select private.run_deadline_check();`. | The item is not flagged overdue, stays **Pending inspector review** and still appears in **Evidence to review**; no overdue notification is created. |
| AC17.3 Resolved item is not flagged | Resolved items are skipped. | **MAN-17.3:** Set a resolved item's deadline to yesterday and run `select private.run_deadline_check();`. | The item stays **Resolved**; no overdue notification. |
| AC17.4 Each item flagged once (runs daily) | The cron job exists; re-running does not duplicate flags or notifications. | **MAN-17.4:** Run `select jobname, schedule from cron.job;` then run the check twice. | `safeplate-daily-deadline-check` with `5 6 * * *`. The second run returns `{"overdue": 0, "warnings": 0}`. |
| Notifications are private (MAN-17.5) | RLS limits `inspector_notifications` to the inspector it was sent to. | **MAN-17.5:** Sign in as a different inspector and as a store owner. | Neither sees the overdue notification. |

### Story 18: Suspend a store's operating status

**Production code:** `stores.operating_status` is `active` or `suspended`.
`suspend_store` (inspectors only) requires a reason, records a
`store_suspensions` row (who, when, why, optional overdue ticket and item), sets
the store to `suspended` and sends the owner a `store_suspended` notification.
`lift_store_suspension` (inspectors only, reason required) closes the record,
reactivates the store and notifies the owner. Owners can only edit a store's
name and address, so they cannot change its status; suspension records cannot
be edited or deleted by users.

Acceptance criteria are numbered as in the Sprint 3 report.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC18.1 Suspension is officially recorded | A `store_suspensions` row stores the store, owner, inspector, time, reason and any related overdue issue; the store becomes `suspended`. | **MAN-18.1:** As an inspector, under **Overdue issues** on **Home** open **Initiate suspension of …** (reason pre-filled) and select **Suspend store**. In the SQL editor run `select * from store_suspensions;`. | Confirmation shown. One active record with your user, the reason, the ticket and item; `stores.operating_status` is `suspended`. |
| AC18.1 Visible to relevant parties | Owner: red banner, **Suspended** badge on the store and a **Store suspended** notification with the reason. Inspectors: **Store operating status** (under **Stores**) lists it for every inspector and the checklist store picker shows **Suspended**. | **MAN-18.6:** Sign in as the store owner, then as a different inspector. Then sign in as another store owner. | Owner sees the banner, badge and notification. The other inspector sees the store as suspended. The other owner sees nothing about it. |
| AC18.2 A reason is required | The form blocks a blank reason and focuses the field; `suspend_store` also refuses it. | **MAN-18.2:** In **Suspend a store**, choose a store, leave the reason empty and select **Suspend store**. | “Provide a reason for suspending this store…” and the store stays active. |
| AC18.3 Only inspectors can change operating status | `suspend_store` / `lift_store_suspension` refuse non-inspectors (`42501`); owners have no update privilege on `operating_status`. | **MAN-18.3:** As the store owner, from the browser console call `suspend_store` / `lift_store_suspension`, or update `stores.operating_status`. | All are refused; the status does not change. |
| AC18.4 Suspension can be lifted and the lift is recorded | `lift_store_suspension` sets `lifted_at`, `lifted_by` and `lift_reason`, reactivates the store and notifies the owner. | **MAN-18.4:** Under **Currently suspended**, enter a reason and select **Lift suspension**. Sign in as the owner. | The store is active again; the record keeps both the suspension and the lift; the owner gets **Suspension lifted**. |
| AC18.5 Inspecting a suspended store | A suspended store can still be inspected; the store picker labels it **Suspended**. | **MAN-18.5:** As an inspector, select a suspended store on the checklist. | The checklist opens and the store shows a **Suspended** badge. |
| No double suspension | Only one active suspension per store. | **MAN-18.7:** Call `suspend_store` again for a suspended store. | “This store is already suspended.” |

### Story 19: Warn store owners as a deadline approaches

**Production code:** the daily `private.run_deadline_check()` (story 17) now also
sends the store owner a `deadline_warning` notification for each item still
waiting on them (no status yet, or sent back for new evidence) whose deadline is
today or within the next 3 days. The item records `deadline_warning_sent_for`,
so each deadline is warned about once; an extended deadline gets a new warning.
The check returns `{"overdue": n, "warnings": n}`. Owners see **Deadline
approaching** with the item, store, deadline countdown, the suspension
consequence and an **Upload evidence** link.

Acceptance criteria are numbered as in the Sprint 3 report.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC19.1 Warning before the deadline | An item needing action with a deadline today or within 3 days triggers one owner notification. | **MAN-19.1:** In the SQL editor set an item's deadline (no evidence) to 2 days from today and run `select private.run_deadline_check();`. Sign in as the owner. | `{"overdue": 0, "warnings": 1}`. **Deadline approaching** names the item and store, shows “Due in 2 days”, warns that missed deadlines can lead to suspension and links to **Upload evidence**. |
| AC19.2 No warning once evidence is in or the issue is resolved | Items pending review, awaiting a follow-up visit, resolved or overdue are skipped. | **MAN-19.2:** Submit evidence for an item due tomorrow, then run the check. | No warning for that item. |
| AC19.4 Warned once per deadline | Re-running does not duplicate; an extended deadline is warned about again when it comes within 3 days. | **MAN-19.4:** Run the check twice. Then, as the inspector, **Request new evidence…** with a new deadline 2 days out and run the check. | The second run returns `{"warnings": 0}`. The extended deadline produces one new warning. |
| AC19.5 Only the store owner is warned | Warnings are `owner_notifications` for the ticket's owner (RLS). | **MAN-19.5:** Sign in as another store owner and as an inspector. | Neither sees the warning. |
| AC19.3 Items further out are not warned yet | Deadlines more than 3 days away are skipped until they come within range. | **MAN-19.3:** Set a deadline 5 days out and run the check. | No warning until the check runs 3 days before the deadline. |

### Story 20: Inspector retrieves the full inspection history for any store

**Production code:** `get_store_inspection_history(store_id)` (inspectors only)
returns the store, every inspection of it newest first — whichever inspector
carried it out, with that inspector's name, the checklist and its remediation
ticket — and the store's suspension record. Inspectors open it from **Store
history** from **Stores** (`/inspector/stores/[storeId]`), which shows pass
rate, repeat violations, violation trends, every inspection and suspensions.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC20.1 Inspector retrieves history for any store | For a signed-in inspector and a valid store ID, the function returns the full list of past inspections for that store, including those by other inspectors. | **MAN-20.1:** Have two inspectors each submit an inspection for Store A. Sign in as one of them, open **Store history** and select Store A. | **All inspections** lists both inspections newest first with date, inspector, result, failed items, comments, deadlines and remediation status; totals and pass rate match. |
| AC20.2 Store with no inspections | The history is empty and says so. | **MAN-20.2:** Open the history of a store that has never been inspected. | “This store has not been inspected yet.”; totals show 0. |
| History for a store you never inspected (MAN-20.4) | Same function; not limited to the caller's own inspections. | **MAN-20.4:** Open a store inspected only by another inspector. | Its inspections are listed. |
| AC20.3 Invalid store ID | The page shows **Store not found**. | **MAN-20.3:** Open `/inspector/stores/not-a-store` and `/inspector/stores/00000000-0000-0000-0000-000000000000`. | **Store not found** in both cases. |
| Non-inspectors cannot use it (MAN-20.5) | The function refuses non-inspectors (`42501`); `/inspector/...` redirects owners. | **MAN-20.5:** As a store owner, call `get_store_inspection_history` from the console. | Refused for stores they do not own (see story 21). |

### Story 21: Store owner retrieves the inspection history for their own store only

**Production code:** `get_store_inspection_history(store_id)` (story 20) now
also serves store owners, for stores they own. For any other store ID — another
owner's store or one that does not exist — it raises the same `42501`
authorization error, so owners cannot discover other stores. Owners open it
from **Inspection history** on each store under **Stores** (`/owner/stores/[storeId]`),
which shows the same trends, inspections and suspension record as story 20.

| Acceptance criterion | Production behavior | Test case | Expected result |
| --- | --- | --- | --- |
| AC21.1 Owner retrieves their own store's history | For an owner of Store A, the function returns the full list of Store A's inspections (all inspectors). | **MAN-21.1:** Sign in as Owner A and select **Inspection history** under Store A. | All of Store A's inspections, newest first, with results, failed items, remediation status, trends and the suspension record. |
| AC21.2 Owner requests another store's history | The function refuses with `42501`; the page shows **Not authorized** and the authorization error. | **MAN-21.2:** As Owner B, open Store B's history and copy its URL. Sign in as Owner A and open that URL. | **Not authorized** – “You are not authorized to view this store's inspection history.” No Store B data is shown. |
| AC21.3 Own store with no inspections | The owner sees an empty history for a linked store that has never been inspected. | **MAN-21.3:** As an owner, open **Inspection history** for a newly linked store. | “This store has not been inspected yet.”; no error. |
| Unknown or invalid store ID (MAN-21.4) | Same authorization error for owners (no probing). | **MAN-21.4:** As Owner A open `/owner/stores/00000000-0000-0000-0000-000000000000`. | **Not authorized**, identical to MAN-21.2. |
| Inspector access unchanged | Inspectors still get any store (story 20). | **MAN-21.5:** Repeat MAN-20.1. | Unchanged. |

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
| AC3.1 | **MAN-S3-3.1:** As an inspector, register licence `FB-10234` (“Harbor Bakery”) under **Stores › Register a licensed store**. As Owner A, enter `fb 10234` under **Stores › Link a store**. | “Harbor Bakery is now linked to your account.” The store shows under Owner A’s **Stores** with “Licence FB-10234”. |
| AC3.2 | **MAN-S3-3.2:** As Owner A, enter licence `NOPE-999`. | Not linked; “No store is registered under that licence number…” |
| AC3.3 | **MAN-S3-3.3:** As Owner B, enter `FB-10234`. | Not linked; “That store is already linked to another owner’s account.” |
| AC3.4 | **MAN-S3-3.4:** As Owner A with two linked stores that both have tickets, use the store dropdown beside the **Home** heading to choose each store, then **All stores**; repeat on **Tickets**. | Tickets and fix priorities show only the chosen store; the dropdown shows the chosen store; **All stores** shows both. |
| AC3.8 | **MAN-S3-3.8:** As an owner, enter a licence number containing a non-breaking space or the letter “ß” (e.g. paste `FB 10234` with a non-breaking space) under **Stores › Link a store**. | The form and the database give the same answer: the number is either linked or refused with the same message; never “valid” in the form and then a database error. |
| AC8.4 | **MAN-S3-8.4:** As an inspector, from the browser console call `submit_inspection` with a failed item whose `remediation_deadline` is `2099-02-30`. | Refused: “Every failed checklist item must include a comment and a remediation deadline that is today or later”. No ticket is created and the daily deadline check still runs. |
| AC4.1 | **MAN-S3-4.1:** As an inspector select a linked store. In the SQL editor run `select status, overall_status, inspector_id, created_at from inspections where status = 'in_progress';`. | The checklist opens unmarked with “In progress · Started <date> by <inspector>”. One `in_progress` row exists with the date and inspector and no result. Selecting the store again resumes it; **Discard** removes it; submitting turns it `submitted` and raises any ticket. |
| AC4.1 | **MAN-S3-4.1b:** Select a store registered by licence that no owner has linked. | No inspection starts; the inspector is told the owner has not linked the store yet. |
| AC4.1 | **MAN-S3-4.1c:** As the store owner, open the store’s inspection history while an inspection is in progress. | The in-progress inspection is not listed. |
| AC11.2 | **MAN-S3-11.2:** Submit a failed item with a comment and no photo; open it as the owner (dashboard and ticket page). | The comment shows with “No photo attached”. |

## Story 22 (enhancement): search and filters

**Production code:** `src/lib/filters.ts` (`matchesQuery`, `filterStores`, `filterTickets`), shared UI in `ListFilters`, used by `StoreDirectory`, `TicketList` and the store picker in `InspectionChecklist`. Filtering runs in the browser over lists RLS has already limited, so it cannot reveal other owners' data. Automated: `filters.test.ts`, `search-and-filters.test.tsx`.

| Feature | Test case | Expected result |
| --- | --- | --- |
| Store directory search | **MAN-F.1:** As an inspector, type part of a store name, a licence number with a space instead of the dash (e.g. `fb 10234`), or part of an address into **Search stores** under **Stores**. | Only matching stores remain; "Showing X of Y stores" updates. The ✕ button clears the search. |
| Store status filter | **MAN-F.2:** Select **Suspended**, then **Not linked**, then **Active**. | Each button shows its count; the list shows only stores with that status. A search with no matches offers **Clear filters**. |
| Store picker search | **MAN-F.3:** With more than 5 stores, search above **Select a store** under **Inspect**. | The list narrows; a store already selected stays visible. With 5 or fewer stores no search box is shown. |
| Owner ticket filters | **MAN-F.4:** As an owner, search tickets by store, issue (e.g. "fridge") or inspector comment, and select **Open**, **Overdue only** and **Resolved**. | Only matching tickets remain. Tickets with an overdue item show an **Overdue** badge and are the ones under **Overdue only**. |

## Story 23 (enhancement): printable inspection report

**Production code:** `/reports/[storeId]/[inspectionId]` (`src/app/reports/...`), `buildInspectionReport` in `src/lib/report.ts`, `PrintButton`, print styles in `globals.css`. The page loads the inspection through `get_store_inspection_history`, so it has the same access rules as the history pages. Automated: `report.test.ts`, `inspection-report.test.tsx`.

| Feature | Test case | Expected result |
| --- | --- | --- |
| Open a report | **MAN-R.1:** As an inspector, open any store's history and select **Printable report** on an inspection. As an owner, do the same from **Inspection history**, and from a ticket page via **Printable inspection report**. | The report shows the store, licence, address, PASSED/FAILED, items passed, inspection time, inspector, every checklist item with comment, fix-by date (and "extended from" if changed), each failed item's current status, notes and photos. |
| Save as PDF | **MAN-R.2:** Select **Print / Save as PDF** and choose **Save as PDF**. | One Letter page with no buttons or navigation; colours are kept. The suggested file name is "Inspection report – <store> – <date>". |
| Access | **MAN-R.3:** As Owner B, open the report link of Owner A's inspection. Change the inspection ID in the link to a random one. | **Not authorized** for Owner A's store; **Inspection not found** for the random ID. |

## Story 25: Workspace navigation and layout

**Production code:** `src/app/owner/layout.tsx` and `src/app/inspector/layout.tsx`
render `AppShell` (`src/components/dashboard/app-shell.tsx`) around every
workspace page, with `ShellNav` (sidebar links and the current page),
`NotificationBell` (the bell on narrower screens) and the notification panel
pinned on the right on wide screens. `src/lib/shell-data.ts` loads the sidebar
counts and unread notifications. `StoreSelect` is the owner's store dropdown;
`InspectionChecklist` shows the three inspection steps.

| Acceptance criterion | Test case | Expected result |
| --- | --- | --- |
| AC25.1 Menu on every page | **MAN-25.1:** As a store owner, select **Home**, **Tickets** and **Stores**, then open a ticket and a store's **Inspection history**. Repeat as an inspector with **Home**, **Inspect**, **Stores** and a store's history. | The sidebar stays on every page and highlights the current one (**Tickets** on a ticket page, **Stores** on a history page). The owner's sidebar shows counts; the inspector's shows none. |
| AC25.2 Notifications always in reach | **MAN-25.2:** As Owner A with unread notifications, view the workspace in a window at least 1280 px wide, then narrow it. Open the bell, press Escape, open it again and click outside it. Mark every notification read. | Wide: notifications are in a panel on the right. Narrow: a bell shows the unread count and opens them; Escape and an outside click close it. With none unread: “You're all caught up.” |
| AC25.3 Guided checklist | **MAN-25.3:** As an inspector open **Inspect**. Select a store, mark two items **Pass** and one **Fail**, select **Change store**, then select the same store again. Mark the last item. | Before a store is chosen only step 1 **Select a store** shows. After choosing, the store list folds away and step 2 reads “Checklist · n of 4 marked”; the summary counts passed, failed and not marked. **Change store** reopens the list. With every item marked, step 3 **Review & submit** is highlighted. |
| AC25.4 Works on a phone | **MAN-25.4:** Open the owner and inspector workspaces at phone width (e.g. 390 px in the browser's device toolbar). | The menu is a row of tabs at the top; the bell and sign-out are in the top bar; nothing runs off the screen. |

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
| 3 Link account to store | 3.8 | `fuzz.test.ts › database functions` | `the form and the database agree on which licence numbers are valid` | Random Unicode licence numbers (e.g. "ßa", a non-breaking space) → the form and `register_store_license` accept or refuse the same ones. |
| 8 Set a remediation deadline | 8.4 | `fuzz.test.ts › database functions` | `regression: a failed item with an impossible deadline is refused` | `remediation_deadline: "2099-02-30"` → `submit_inspection` refused; `run_deadline_check` still runs. |
| 8 Set a remediation deadline | 8.4 | `fuzz.test.ts › pure helpers` | `validateDeadline only accepts real YYYY-MM-DD dates on or after today` | Random text and impossible dates → { valid: false }; real dates from today → { valid: true }. |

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
