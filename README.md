# Flower shop operations

Internal inventory, production, and sales management for a flower shop. Staff sign in to receive goods, make products, record sales, and review stock and profit. There are no customer accounts or storefront pages.

## Local setup

1. Create a Supabase project and copy its project URL and publishable key.
2. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Apply every SQL file in `supabase/migrations/` in filename order. The first migration creates the existing item catalog; the later migrations add staff permissions, stock movements, receipts, production, sales, and optional expenses. If using the Supabase CLI, link the project and run `supabase db push` instead of pasting the files in the SQL Editor.
4. Create the first staff account in Supabase Auth. The migration creates its profile as an employee. Promote the intended shop owner in the Supabase SQL Editor:

   ```sql
   update public.profiles
   set role = 'OWNER', is_active = true, updated_at = now()
   where lower(email) = lower('owner@example.com');
   ```

   Confirm the email matches the account you created. New accounts can then be invited from **Nhân viên** after setting `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. This key stays on the server and is never exposed to the browser.
5. Install dependencies and start Next.js:

   ```bash
   pnpm install
   pnpm dev
   ```

Open `/sign-in` to log in. A receipt records stock for catalog items; when the catalog is empty, an owner or employee can create a basic zero-stock item from the receipt dialog and continue with it selected. That shortcut does not grant employees permission to edit existing catalog items, set sale prices, or mark them sellable or producible. Existing item quantities and costs are preserved by the migrations, but stock history begins with operations recorded after the audit trail is installed.

## Inventory and costing

- Every item has a stock unit, quantity, minimum-stock threshold, and a moving quantity-weighted average cost.
- Recipe-controlled items are deducted through production. Employees cannot directly deduct this stock.
- Flexible supplies such as ribbon and charms are still measured in their configured stock unit. Employees may record direct use with a reason; these are the only items employees can deduct outside production or sales.
- Receipt units can be converted into the stock unit. Damage, stock corrections, and flexible-supply use require a reason.
- Posted operations save cost snapshots so later purchases do not rewrite historical sale profit.
- Operating expenses are optional. Reports call net profit an estimate and exclude costs that have not been entered.

## Supabase clients and permissions

- `src/lib/supabase/client.ts` creates a browser client for Client Components.
- `src/lib/supabase/server.ts` creates a cookie-aware server client for Server Components and Server Actions.
- `src/lib/supabase/admin.ts` uses the server-only service-role key for employee invitations.
- Database writes go through authenticated PostgreSQL functions. Row-level security restricts reads to active staff; owner-only operations check the staff role inside the database.

## Product and receipt images

New catalog and receipt images are stored in a public Cloudflare R2 bucket. Anyone with an image URL can view that image, including receipt photos; avoid uploading receipt images that should remain confidential. Existing Supabase image paths remain readable during migration; keep the `flower-shop-images` Supabase bucket available until old images have been replaced or migrated.

1. Create an R2 bucket, enable public access through a custom domain, and create an R2 API token scoped to that bucket with object read and write permissions. Use the `r2.dev` public URL only for development.
2. Set these server-only values in `.env.local` and in the deployment environment:

   ```dotenv
   R2_ACCOUNT_ID=your-cloudflare-account-id
   R2_BUCKET_NAME=your-bucket-name
   R2_ACCESS_KEY_ID=your-r2-access-key-id
   R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
   R2_PUBLIC_BASE_URL=https://images.example.com
   ```

3. Add an R2 CORS rule for the exact local and deployed app origins. Replace the example production origin with the app's real HTTPS origin:

   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://your-app.example"],
       "AllowedMethods": ["GET", "HEAD", "PUT"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

The browser receives short-lived signed upload URLs; R2 credentials stay on the server. Reads use the configured public base URL, while database `image_paths` values contain object keys. Active staff can manage product photos from the image-only action without gaining inventory edit access, and staff can attach photos to receipts. Each image upload uses one `PUT`; image lists come from Supabase `image_paths`, so the app does not call R2 `ListObjects`.

## Validation

Run the checks against an isolated local Supabase workdir; do not run the resetting `pnpm test:db` or `pnpm test:all` against data that must be preserved:

```bash
E2E_SUPABASE_WORKDIR=/tmp/flower-catalog-u3-e2e pnpm exec supabase test db --workdir /tmp/flower-catalog-u3-e2e
E2E_SUPABASE_WORKDIR=/tmp/flower-catalog-u3-e2e pnpm test:e2e
pnpm exec playwright test --config=e2e/catalog-preview/playwright.config.ts
pnpm exec tsc --noEmit
pnpm lint
pnpm build
```

The live suite builds and serves production output in `.mio/next-e2e`, verifies local Supabase before starting, and leaves its test records in the disposable workdir. See [`docs/testing.md`](docs/testing.md) for coverage, test data behavior, and reset boundaries.

## Color themes

Themes are registered in `src/lib/themes/registry.ts`. Each entry defines its display name, original palette swatches, and semantic UI tokens. `ThemePicker` saves the selected theme in local storage.
