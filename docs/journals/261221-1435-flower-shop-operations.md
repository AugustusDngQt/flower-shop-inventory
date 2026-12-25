---
date: 2026-12-21
topic: flower-shop-operations
type: technical-journal
---

# Flower Shop Operations Implementation

## Context

The existing Next.js and Supabase app was a static dashboard. The requested system is for internal staff and needs to track receiving, production, sales, flexible supplies, and estimated profit.

## What happened

- Added staff sign-in, owner and employee roles, item management, receipts, recipes, production, sales, operating expenses, and reporting.
- Added PostgreSQL migrations for weighted-average item cost, unit conversion, immutable stock movements, transaction snapshots, and role-checked write functions.
- Kept flexible supplies measurable by stock quantity and unit. Employees can directly record flexible-supply use; recipe-controlled stock stays behind production and owner-only correction rules.
- Replaced sample dashboard data with live stock and sales summaries, added a movement ledger, and documented Supabase setup and owner bootstrap in the README.
- Review found nullable owner checks and JSON-array checks that could bypass authorization or validation. These were hardened; existing Auth users are backfilled into profiles. Recipe-controlled receipt write-offs are now owner-only.
- Added database idempotency keys and form-generated request keys so retries do not post receipts, production runs, sales, flexible-use deductions, corrections, or expenses twice. Sale discounts are allocated in cents by largest fractional remainder so zero-price lines stay at zero and no line receives a discount larger than its subtotal.
- Updated theme and mobile hooks to satisfy current lint rules, and wrapped request-time auth/search-param reads in Suspense for Next.js 16 Cache Components.

## Reflection

`pnpm lint`, `git diff --check`, and `pnpm build` passed. The build used placeholder `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` values and does not verify connectivity or database behavior. Static security and implementation reviews were completed. No Supabase project credentials were available, so migrations and owner/employee end-to-end flows were not run against a database.

## Decisions

- Keep the existing `products` catalog and migrate it additively.
- Calculate average cost by normalized received quantity and preserve historical cost snapshots on production and sales.
- Allow flexible-supply direct use for employees, while restricting direct recipe-stock adjustments and recipe-controlled receipt write-offs to owners.
- Keep operating expenses optional and label net profit as an estimate.

## Next

Apply the migrations to a Supabase test project, create an owner and employee, then verify the receive → produce → sell flow, direct-deduction permissions, and rollback/no-negative-stock behavior.
