# Functional Testing

The automated suite uses Supabase local for PostgreSQL/RPC tests and Playwright for browser workflows. It never uses the linked Supabase project.

## Prerequisites

- Docker is running.
- Node.js and pnpm are installed.
- Install Playwright's Chromium once: `pnpm exec playwright install chromium`.

## Commands

```bash
pnpm exec supabase start --workdir /tmp/flower-catalog-u3-e2e
E2E_SUPABASE_WORKDIR=/tmp/flower-catalog-u3-e2e pnpm exec supabase test db --workdir /tmp/flower-catalog-u3-e2e
E2E_SUPABASE_WORKDIR=/tmp/flower-catalog-u3-e2e pnpm test:e2e
pnpm exec playwright test --config=e2e/catalog-preview/playwright.config.ts
pnpm exec tsc --noEmit
pnpm lint
pnpm build
```

The documented commands target a disposable local Supabase workdir. `pnpm seed:demo` creates demo accounts through the local Auth API and runs the seed through the local database container. `pnpm seed:products` also targets that local container. Both scripts reject non-local Supabase configuration and never use `--remote`.

`pnpm test:db` runs `supabase db reset --no-seed` followed by `supabase test db`, and `pnpm test:all` starts with that resetting command. Never run either against a local database whose data must be preserved. The L2 rehearsal used `/tmp/flower-catalog-l2-baseline` on database port `55432` for clean installs and SQL tests, plus `/tmp/flower-catalog-l2-upgrade-v1` on `55433` for a populated upgrade.

`pnpm test:e2e` reads the local API URL and keys from `supabase status --workdir "$E2E_SUPABASE_WORKDIR"`. It refuses to start if the API hostname is not `localhost`, `127.0.0.1`, or `::1`. It builds the production app under `.mio/next-e2e`, then starts that output with `next start` on port 3100. The Playwright web server receives those local keys even when `.env.local` points to a hosted project. For a focused run, pass Playwright arguments after the script name, for example `E2E_SUPABASE_WORKDIR=/tmp/flower-catalog-u3-e2e pnpm exec node scripts/test-e2e.mjs --grep 'duplicate SKU'`.

E2E tests prepare local-only accounts:

- Owner: `e2e-owner@flower-test.local`
- Employee: `e2e-staff@flower-test.local`
- Password: `LocalOnly-E2E-2026!`

Test records remain in the local database between standalone `test:e2e` runs, including the 205-row receipt pagination fixture. The E2E fixtures use unique IDs and tolerate an already-populated disposable database. A manual `pnpm exec supabase db reset --no-seed --workdir /tmp/flower-catalog-u3-e2e` clears that workdir's local test data.

## Coverage

Database tests currently have 63 pgTAP assertions covering typed catalog writes and grants, role checks, mixed receipts with inline material creation, normalized SKU collisions, per-line history, owner-only receipt damage, same-key replay/conflict, invalid conversion rollback, period totals, reversed line-price order, recipe/flexible production, product-only sales, shared acceptance totals, source-linked movements, adjustments, and inactive account denial. U3 passed all 63 assertions in `/tmp/flower-catalog-u3-e2e`. The clean-install L2 rehearsal passed all assertions. The populated-upgrade rehearsal preserved stable IDs, opening balances, archived state, receipt lines, a historical material sale, and ledger snapshots after one reviewed kind override; see `plans/261223-1338-catalog-logic/phase-02-logic.md`.

The 19 live browser tests cover authentication and dashboard routes, receipt drafts and retries, normalized duplicate-SKU row errors, mixed receipts, weighted-cost movement order, employee production with an owner-created recipe, inventory history and pagination past 200 receipts, fractional production and recipe saves, manual flexible-material use, stock adjustments, fractional sales, made-to-order atomicity, expenses/reporting, employee access, and locking/restoring an employee. The integrated acceptance flow follows materials from receipt through recipe save, production, and sale, then reconciles product balances, money totals, and source-linked movements. Six preview browser tests cover unauthenticated UI states and role controls without Supabase or R2. Image upload and email delivery need external R2/SMTP behavior and are not simulated by these suites; local Supabase's mail catcher can be inspected manually for invite flows.

Next.js can log an instant-navigation diagnostic for request-bound authentication reads, and the preview run may warn about smooth scrolling. The integrated browser test separates the framework diagnostic from JavaScript exceptions and other browser console errors.

The database stores stock quantities to three decimal places, conversion factors to six, unit costs to four, and currency values to two. The suite checks representative fractional, tie, and rounding boundaries. It does not prove correctness for every possible decimal input or large JavaScript report aggregate; browser-side totals still use JavaScript numbers.

## Safety

Do not add `--remote` to test commands. Do not point `NEXT_PUBLIC_SUPABASE_URL` in Playwright configuration at a hosted project. The E2E configuration validates the local hostname and overrides `.env.local` values before starting Next.js.
