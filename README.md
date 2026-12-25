# PantryKeep

A mobile-first household manager for budgeting, meal planning, grocery shopping and stock counts. Bring a weekly JSON file from an external planner, record real purchases and return the week's results to the planner. No AI service, bank connection, scraping or OCR is used.

Built with Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Radix, Supabase Auth and PostgreSQL, Zod and Recharts. The interface is English. Amounts are MAD and dates use Africa/Casablanca.

## Run locally

Use Node.js 22.16 or a newer supported LTS and npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). Without both public Supabase settings the site runs a **temporary demo** in memory. The example household is fictional and resets on reload. Never enter real data in the demo. Go to **Settings → Try onboarding with an empty demo** for a blank household.

To try the workflow, download an example from **Import & export**, choose that JSON file, inspect its dates and estimates, then confirm. Open **Shopping**, choose an item, enter the actual package price and quantity, and confirm checkout. Check **Budget**, **Pantry** and **Price history**. In **Meals**, open a meal, select completed and optionally deduct available ingredients. Rate the recipe. In **Import & export**, select the same dates and download weekly feedback.

## Connect Supabase

1. Create a Supabase project. Use a dedicated project or an empty public schema. Apply [the migration](supabase/migrations/202612250001_household.sql) once through the SQL editor, or link a Supabase CLI project and run `supabase db push`. The migration expects the standard Supabase auth schema and roles. Leave the Data API available for the public schema. The [optional seed](supabase/seed.sql) does nothing until given a new local test user's UUID. It creates only a product. Never seed a production account.
2. Enable the email provider and the [magic link email flow](https://supabase.com/docs/guides/auth/auth-email-passwordless). Set the Site URL to the production origin and allow the exact local and production redirect URLs including the root path. During local setup use `http://localhost:3000/`. Configure production SMTP, sender verification and rate limits before inviting users.
3. Copy `.env.example` to `.env.local`. Get [project API keys](https://supabase.com/docs/guides/api/api-keys) from the same project. Keep the secret in server environment variables only.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser publishable key or legacy anon key |
| `SUPABASE_SECRET_KEY` | Server secret or legacy service role key |

4. Restart Next.js and sign in via email. Check that the demo label has disappeared. Complete onboarding, refresh and confirm that the settings persist. Before launch verify a second account sees an empty household. Use separate projects and keys for staging and production.

The server verifies each bearer token with [Supabase Auth](https://supabase.com/docs/reference/javascript/auth-getuser) and derives the account from the verified user. Clients cannot select a target account. The database uses [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and owner-scoped foreign keys. Authenticated users have read access to their own rows. Mutations pass through the server. Never publish the server key or put it in a variable starting with `NEXT_PUBLIC_`.

## Deploy to Vercel

1. Import this GitHub project into [Vercel as a Next.js app](https://vercel.com/docs/frameworks/full-stack/nextjs). Use the repository root, the npm lockfile, standard Next.js build settings and Node.js 22 or a newer compatible LTS. The API requires server functions.
2. Add all three environment variables to the correct deployment environment. Mark the server key sensitive. Configure the production domain in Supabase Auth. Redeploy after changing public variables because Next.js embeds them at build time.
3. On the HTTPS deployment verify the email redirect, two-account isolation, import, checkout, reload and export. Keep private preview URLs out of the production redirect list unless explicitly required.
4. On iPhone use Safari's Share menu and **Add to Home Screen**. The manifest, standalone mode, Apple touch icon and safe-area padding are included. The service worker has no fetch handler or data cache. Transactions require a connection. Sign out on shared devices.

## Financial and household behavior

- The cycle starts on day 25 by default. Short months clamp the selected day to the last day of that month. Changing the start day preserves saved cycles and can create a shorter transition period. Navigate cycles under **Budget** and enter each opening balance.
- Enter spendable funds after anything paid before the cycle. Leave prepaid bills out of expenses. Enter already allocated savings separately on setup. A transfer marked as already accounted for does not affect the opening balance. Other contributions reduce available cash and withdrawals increase it. Transfers stay out of expense totals.
- Financial totals use integer centimes. Decimal values are used at input, display and export boundaries. Budget bars show usage. The balance bar shows the remaining share. Four dashboard categories keep stable identifiers and may be renamed. Custom categories can be deleted while preserving their history.
- Weekly personal spending uses dated expenses in the personal category. Optional rollover carries positive unused amounts across configured weeks. Grocery trips belong to the selected list. Their financial expense belongs to the cycle containing the actual purchase date. Manual grocery expenses count toward the cycle. Link a matching expense at checkout to include it in the weekly trip total without a second charge.
- Recurring bills and planned savings transfers are monthly reminders. Confirm each occurrence to post it. The upcoming view looks ahead two weeks and the management view includes the previous 31 days and next 45 days.
- Confirmed purchases are immutable. Each purchased package group creates a stock lot. Use stock counts to record corrections and expiry dates. Low stock means at most a quarter of a package in matching units or at most one unit for a different stock unit. Expiry alerts start five days ahead. Meal deductions use compatible units and earliest expiry first, only up to available quantities. Deductions are optional and occur once per meal. Changing status later does not reverse a stock movement.
- Price history comes from confirmed purchase lines. Averages weight each purchase line equally. Normalized prices use kilograms, litres or individual units where possible and round to the nearest centime. Keep the same product ID across weeks and use a different ID for a distinct variant. Imported estimates never become purchase records.
- The optional recipe image field loads the supplied HTTPS URL in the browser. Use trusted hosts. Review notes, inventory, store names and totals before sharing a feedback file.

## Contracts and implementation

See the [weekly file guide](schemas/README.md), [sample import](schemas/example-import.json) and [sample feedback](schemas/example-export.json). Both examples contain fictional data.

| Path | Responsibility |
| --- | --- |
| `app/page.tsx`, `components/` | Signed-in shell, onboarding, responsive views and dialogs |
| `app/api/household/route.ts` | Authentication, validation and versioned writes |
| `lib/contract.ts`, `lib/export.ts` | Zod contracts, JSON feedback and CSV |
| `lib/actions.ts`, `lib/model.ts` | Household commands, accounting, unit conversions and invariants |
| `lib/storage.ts`, `supabase/migrations/` | Row changes, relational schema, isolation and transactional RPCs |

Each command reads the account snapshot, validates the action and commits only changed rows in one PostgreSQL transaction. The per-account revision prevents concurrent stale checkouts and lost updates. A conflict requires refreshing and reviewing the latest data. If a connection drops during payment, reload before retrying. A purchase line is also its historical price record. The security-invoker view joins the store and date. Estimates and import snapshots remain separate.

The initial release reads the full household including prior import snapshots. Monitor response sizes and database growth for long histories. Large households should add pagination and archive older snapshots before hitting host response limits. Use project backups and test restores regularly.

## Verification

```sh
npm run contracts
npm run lint
npm run typecheck
npm test
npm run build
npm run smoke
```

Contract generation rewrites the four JSON files under `schemas/`. Tests include embedded PostgreSQL via PGlite with simulated Supabase roles, migration execution, rollback, stale revisions, RLS, exact calculations and workflow regression cases. Browser tests require locally installed Google Chrome and a production build **without Supabase variables**. They start a temporary loopback server on port 3194 and exercise the demo on 390 × 844 and 1440 × 980 viewports. Screenshots go to ignored `test-results/`. Hosted Auth, email delivery and physical iPhone installation require separate checks.
