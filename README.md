# PantryKeep

A mobile-first household manager for budgeting, meal planning, grocery shopping and stock counts. Bring a weekly JSON file from an external planner, record real purchases and return the week's results to the planner. Receipt recognition runs on the device with Tesseract.js. No AI subscription, bank connection or external OCR service is required.

Built with Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Radix, Supabase Auth and PostgreSQL, Zod and Recharts. The interface is English. Amounts are MAD and dates default to Africa/Casablanca. Change the IANA time zone in Settings.

## Run locally

Use Node.js 22.16 or a newer supported LTS and npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). PantryKeep requires an existing account. There is no demo fallback, public signup or automatic email registration. The initial screen after the first login is an empty household setup form. Enter only your own balances and preferences.

The checked-in [project configuration](lib/project.ts) includes the deployment’s public Supabase URL and browser publishable key. These identify the Auth service and do not authorize database access. For a separate installation, override **both** public settings before running or building. Never use the existing project for development fixtures.

## Configure a separate Supabase project

1. Create a dedicated Supabase project with an empty public schema. Enable the email and password provider. Turn off **Allow new users to sign up** in Authentication → Sign In / Providers. Leave email verification enabled at project level.
2. Before applying the registration lock, use **Authentication → Users → Add user → Create new user** to provision the owner with a unique generated password and auto-confirm that account. Never put the owner's email or password in the source or build environment.
3. Apply the [household migration](supabase/migrations/202612250001_household.sql), the [registration lock](supabase/migrations/20261225141648_private_registration.sql) and the [preparation and receipts migration](supabase/migrations/20261225185557_preparation_and_receipts.sql) in order, once in the SQL editor. The second migration rejects all future inserts into auth.users, including administrator-created accounts. Existing users can sign in and change their passwords. For intentional account replacement, a database administrator must first remove the trigger in a controlled maintenance window and reapply it immediately afterward. The [optional seed](supabase/seed.sql) is for disposable local tests only.
4. Copy `.env.example` to `.env.local` and use your own project's [API keys](https://supabase.com/docs/guides/api/api-keys).

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser publishable key |
| `SUPABASE_SECRET_KEY` | Optional server-only secret for running the handler in Next.js instead of Supabase Edge |

5. By default, Next.js forwards the bearer token and command to the project's **household** Edge Function. Generate the function sources with `npm run edge`, then deploy using `npx supabase functions deploy household --project-ref YOUR_PROJECT_REF` from a CLI authenticated for your project. Repeat whenever the shared domain or server code changes. The handler reads the service role credential from the Supabase Edge environment. It validates every token via [Supabase Auth](https://supabase.com/docs/reference/javascript/auth-getuser) before reading any household or applying any command. This is why the gateway's legacy JWT check is disabled for this function. Alternatively, setting the server secret in Next.js runs the same handler directly without an Edge Function.
6. Restart Next.js and sign in with the confirmed owner. Check onboarding, refresh and sign out. No magic link or email OTP is required.

Clients cannot select a target account. The database uses [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and owner-scoped foreign keys. Authenticated users have read access to their own rows. Mutations pass through the authenticated server handler. Never put a privileged key in a variable starting with `NEXT_PUBLIC_`.

## Deploy to Vercel

1. Import the GitHub project into [Vercel as a Next.js app](https://vercel.com/docs/frameworks/full-stack/nextjs). Use the repository root, npm lockfile, standard Next.js build settings and Node.js 22 or a newer compatible LTS.
2. For a separate project, configure the two public variables for the correct deployment environment and redeploy. Keep secrets out of builds from untrusted forks. Verify password sign-in, reload and sign-out over HTTPS.
3. On iPhone use Safari's Share menu and **Add to Home Screen**. The service worker has no fetch handler or data cache. Transactions require a connection. Sign out on shared devices.

## Upgrade an existing 1.0 installation

Apply only the [preparation and receipts migration](supabase/migrations/20261225185557_preparation_and_receipts.sql) once. Then rebuild and deploy the household function as in step 5, and deploy the website with npm run build. Reload existing sessions. The migration adds the profile time zone, preparation events, receipt drafts and confirmations, owner-scoped indexes, and five security-invoker views. It updates both household RPCs and allows package prices rounded to a centime while keeping an exact purchase total. The migration retains existing rows, registration settings, import snapshots and product aliases. Do not re-run seeds.

Use the npm build and dev scripts so the OCR worker, language packs and WebAssembly bundles are copied from installed packages into the generated public/ocr directory. Verify that /ocr/worker.min.js and /ocr/fra.traineddata.gz load from the site after deployment. The first scan downloads the selected language and OCR engine. Language files can be cached by the browser.

## Saturday shopping

1. Import and confirm a [1.1 weekly plan](schemas/example-import-1.1.json). Select the right week under **Shopping**. Older plans work with the scanner too.
2. Choose **Scan Receipt**. Take a photo or upload up to ten non-overlapping images in order. Rotate or crop each before **Read receipt**. Use a flat, well-lit receipt. Use JPEG or PNG if the device cannot decode a photo. French is the default. English and Arabic recognition models are available, with parsing tuned primarily for French supermarket layouts.
3. Compare printed amounts, quantities, weights, discounts and dates. Expand matched rows to edit them. Review uncertain matches, choose substitutions, create products, save aliases or change expense categories. Remove non-products or duplicate rows. Use **Add line manually** if OCR misses an item. Enter line totals before any separately entered discount. Do not enter a promotion twice. Basket discounts and fees are distributed proportionally using integer centimes.
4. **Save draft** stores structured fields under the account. Resume or discard it from Shopping. Closing an unsaved review or leaving the page loses unsaved edits. Photos and full OCR output stay in temporary browser memory. No photo or raw text archive is created. Check extracted fields for unrelated personal details before saving.
5. Confirm only when the printed and reviewed totals agree. Exact duplicate receipt identifiers or matching baskets without numbers are blocked. A corresponding manual checkout is also blocked. Review similar payments, link an existing grocery expense when appropriate and mark a payment as separate only if it really is a different trip. Other categories create expenses without stock. Unrelated checked items remain in the cart.
6. Open **After Shopping** after checkout or from Shopping. Expand a task for directions, portions and meal links. Check or uncheck to record progress. Missing items, substitutions and short portions need review. Use **Pantry → Move or split stock** to change locations explicitly. Dashboard, meal and recipe reminders are in-app only.

## Financial and household behavior

- The cycle starts on day 25 by default. Short months clamp the selected day to the last day of that month. Changing the start day preserves saved cycles and can create a shorter transition period. Navigate cycles under **Budget** and enter each opening balance.
- Enter spendable funds after anything paid before the cycle. Leave prepaid bills out of expenses. Enter already allocated savings separately on setup. A transfer marked as already accounted for does not affect the opening balance. Other contributions reduce available cash and withdrawals increase it. Transfers stay out of expense totals.
- Financial totals use integer centimes. Decimal values are used at input, display and export boundaries. Budget bars show usage. The balance bar shows the remaining share. Four dashboard categories keep stable identifiers and may be renamed. Custom categories can be deleted while preserving their history.
- Weekly personal spending uses dated expenses in the personal category. Optional rollover carries positive unused amounts across configured weeks. Grocery trips belong to the selected list. Their financial expense belongs to the cycle containing the actual purchase date. Manual grocery expenses count toward the cycle. Link a matching expense at checkout to include it in the weekly trip total without a second charge.
- Recurring bills and planned savings transfers are monthly reminders. Confirm each occurrence to post it. The upcoming view looks ahead two weeks and the management view includes the previous 31 days and next 45 days.
- Confirmed purchases are immutable. Each purchased package group creates a stock lot. Use stock counts to record corrections and expiry dates. Low stock means at most a quarter of a package in matching units or at most one unit for a different stock unit. Expiry alerts start five days ahead. Meal deductions use compatible units and earliest expiry first, only up to available quantities. Deductions are optional and occur once per meal. Changing status later does not reverse a stock movement.
- Price history comes from confirmed purchase lines. Averages weight each purchase line equally. Normalized prices use kilograms, litres or individual units where possible and round to the nearest centime. Keep the same product ID across weeks and use a different ID for a distinct variant. Imported estimates never become purchase records.
- The optional recipe image field loads the supplied HTTPS URL in the browser. Use trusted hosts. Review notes, inventory, store names and totals before sharing a feedback file.

## Correct or remove an imported plan

Open **Import & export → Import history**. On a phone, open **More** first.

- **Download JSON** saves the validated input for editing. Upload the corrected file with the same `weekId` and choose **Confirm update**. The app keeps prior versions and recorded activity.
- **Previous versions → Remove version** deletes only that older file.
- **Remove plan** shows a preview before permanently removing all saved versions for that week, unedited meals and untouched shopping items with their estimates. Download any files you need first. Recipes, products, reviews, edited meals, cart activity, purchases, expenses and pantry records remain available.

An unused week and its limits are removed so you can reuse the dates. If the week has retained activity or edited settings, it stays in place. Use its original `weekId` when importing a replacement.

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

Contract generation rewrites the versioned schemas and examples under `schemas/`. Tests include embedded PostgreSQL via PGlite with simulated Supabase roles, migration execution, rollback, stale revisions, RLS, exact calculations and workflow regression cases. Browser tests require Google Chrome and a production build. They use isolated mock Auth and household responses, block outbound requests and exercise login, onboarding, checkout, meals, export and logout at 390 × 844 and 1440 × 980 on port 3194. The scan test builds a synthetic Marjane-style image, exercises multi-photo selection, rotation, crop, real local OCR, draft, checkout and preparation undo. For mobile WebKit, install the browser with npx playwright-core install webkit and set PANTRYKEEP_WEBKIT=1 before running npm run smoke. This uses the browser engine with a simulated mobile viewport and a file input. Physical camera capture and iOS Safari still need a device test. Screenshots go to ignored `test-results/`. Check live Auth and physical iPhone installation separately.
