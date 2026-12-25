---
date: 2026-12-22
topic: receipt-first-item-flow
type: technical-journal
---

# Receipt First-Item Flow

## Context

The receipt dialog showed an empty state when there were no active catalog items, but provided no way to create the first item. This blocked opening stock receipts in a new or empty catalog. The same stale empty message remained in the `/goods` receipt dialog, which is the route shown in the reported screenshot.

## Changes

- Added an action to create a catalog item from the empty receipt dialog on both `/receipts` and `/goods`.
- Reused the existing inventory item form and server action. After saving, the app returns to the receipt dialog and preselects the newly created item.
- Allowed employees to create a basic zero-stock item only from the receipt continuation form. A dedicated database RPC creates it as non-sellable and non-producible; existing catalog edits remain owner-only.
- Added an error state when the receipt dialog cannot load catalog items, rather than presenting it as an empty catalog.
- Routed successful item creation back to the relevant receipt form with the new item selected.
- Updated the README and Phase 2 plan to document the entry flow.

## Validation

- `pnpm lint` passed with 7 `@next/next/no-img-element` warnings.
- `pnpm build` passed with placeholder public Supabase environment values; no database connection was exercised.
- `git diff --check` passed.

## Follow-up

Apply the employee item-creation migration and confirm the flow with owner and employee accounts in a Supabase-backed environment. Both roles should create a first item, return to the receipt, and post it. Confirm that an employee cannot use the receipt shortcut to change an existing item or assign sellable/production flags.
