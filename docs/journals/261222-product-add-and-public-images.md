---
date: 2026-12-22
topic: flower-shop-product-add-and-images
type: technical-journal
---

# Product Addition and Public Image URLs

## Context

The product workflow previously presented stock creation as recording a production batch. The user asked for a direct add-product flow that reuses materials from the latest prior use and scales them to the requested output count. The user also selected public URLs for item and receipt images.

## Changes

- Replaced the batch-entry wording and modal with an add-product-to-stock flow.
- Added `get_latest_product_materials()`, a stable `SECURITY INVOKER` RPC that normalizes material use from each product's latest posted transaction. Its reads remain subject to active-staff RLS.
- The form now scales material totals from per-product quantities as output quantity changes. It uses the saved recipe when no prior use exists, and only offers active recipe-controlled fallback inputs. Flexible-use reasons must be entered for each new transaction.
- Changed R2 reads to use `R2_PUBLIC_BASE_URL`; uploads still use short-lived presigned PUT URLs. Supabase image paths continue to use signed URLs while old media is being migrated.
- Updated setup docs and the plan to note public receipt-image visibility and the required R2 URL configuration.

## Validation

- `pnpm lint` passed with 7 `@next/next/no-img-element` warnings.
- `pnpm build` passed with placeholder public Supabase environment values; it does not validate remote Supabase behavior.
- `git diff --check` passed.
- The new SQL migration has not been applied to a Supabase project. The workspace still lacks a usable local database connection and Supabase CLI authentication, as recorded in the earlier implementation journal.

## Follow-up

Configure `R2_PUBLIC_BASE_URL` with the enabled public bucket domain, apply migrations in order to the Supabase project, then verify latest-material loading and the receive → add product → sell flow with owner and employee accounts.
