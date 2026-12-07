# SafePlate – F&B Inspection App

SafePlate replaces paper food-safety inspections. Inspectors record inspections digitally, and store owners receive tickets, submit evidence of fixes and track their history.

Live site: <https://safe-plate-seven.vercel.app/>

## Features

| Epic | What people can do |
| --- | --- |
| 1 – Account & Access | Register as an F&B inspector or a store owner and land in that role's workspace. Inspectors register licensed stores; owners link their stores by licence number. |
| 2 – Conducting an Inspection | Start an inspection of a store (saved as in progress), mark each item pass or fail, add comments, photos and remediation deadlines, then submit to raise a ticket. |
| 3 – Receiving & Responding to a Ticket | Owners get a notification, see each flagged item with its deadline, and upload photo evidence of the fix. |
| 4 – Reviewing Remediation | Inspectors approve a fix, send it back for new evidence, or reject it and schedule a follow-up visit. |
| 5 – Deadlines & Enforcement | A daily check flags overdue items and warns owners 3 days before a deadline; inspectors can suspend a store and lift the suspension. |
| 6 – Inspection History | Inspectors see any store's full history; owners see their own stores only. |

## Stack

Next.js 16 (App Router), React 19, TypeScript and Tailwind CSS on Vercel, with Supabase for Postgres, auth and photo storage. Row-level security and database functions enforce who can see and change what.

## Local setup

1. Create a Supabase project.
   - New project: run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor. It contains every migration.
   - Existing project: run the files in [`supabase/migrations/`](supabase/migrations) that it does not have yet, oldest first.
2. Copy `.env.example` to `.env.local` and add the project URL and **publishable** key from Supabase Connect.
3. Run `pnpm install`, then `pnpm dev`, and open <http://localhost:3000>.

The daily deadline check runs through `pg_cron` (job `safeplate-daily-deadline-check`, 06:05 UTC). Where `pg_cron` is not available, schedule `select private.run_deadline_check();` once a day another way.

To try the full flow, register an inspector and a store owner, register a store under a licence number as the inspector, then link it as the owner with the same number.

## Demo accounts

For presentations and grading, the sign-in page can show **Try the demo** buttons that sign straight in to a shared inspector account and a shared store owner account. Workspaces signed in this way show a "Demo account" badge.

1. Create the two accounts once (through Register, or reuse existing ones) and give the inspector at least one store to inspect.
2. In Vercel → Project → Settings → Environment Variables, add `DEMO_LOGIN_ENABLED=true`, `DEMO_INSPECTOR_EMAIL`, `DEMO_INSPECTOR_PASSWORD`, `DEMO_OWNER_EMAIL` and `DEMO_OWNER_PASSWORD`, then redeploy.
3. To turn the demo off, set `DEMO_LOGIN_ENABLED=false` (or remove it) and redeploy.

The passwords are read only on the server and never sent to the browser. Anyone who can open the site can use the demo accounts while they are on, so keep only demo data in them.

## Deployment

Vercel deploys `main` to production and every other branch to a preview. Add the two `NEXT_PUBLIC_SUPABASE_*` variables to the Vercel project. No service-role key is used.

Apply any new migration to the Supabase project before merging the code that needs it, because preview and production deployments share one database.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the app locally. |
| `pnpm test` | Runs all Vitest unit tests (database, helpers and screens). |
| `pnpm test:watch` | Re-runs affected tests whenever a file is saved. |
| `pnpm lint` | Runs ESLint. |
| `pnpm build` | Builds for production (also type-checks). |

Every pull request and every push to `main` runs the tests, lint, type check
and build on GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)).
A PR shows a red check if any of them fail.

[TESTING.md](TESTING.md) maps each acceptance criterion to its automated or manual test.
