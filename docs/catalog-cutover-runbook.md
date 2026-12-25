# Catalog cutover runbook

This runbook coordinates the catalog schema and matching application version. It is a release checklist; no hosted or production cutover was performed during U3.

## Preflight

1. Name the release owner and confirm the application build matches the reviewed migration set. Do not serve the old application against the split schema.
2. Confirm the clean-install and populated-upgrade rehearsals, pgTAP, type-check, lint, build, and live browser suite passed on isolated local data. Review the classification report and every approved `catalog_kind_overrides` row.
3. Take a database backup and verify that it can be restored to a disposable instance. Preserve the current migration version and snapshots of catalog IDs, active state, units, balances, costs, opening offsets, movements, receipts, recipes, production, sales, and report totals.
4. Back up the R2 objects referenced by catalog and receipt image paths, or verify the provider’s object versioning and restore procedure. Database backup alone does not restore external image objects.
5. Confirm that the previous application artifact and its matching database snapshot are retained until post-switch acceptance.

## Short write pause and switch

1. Announce the maintenance window and pause receipt, production, sale, adjustment, and media mutations. Drain in-flight writes and confirm none remain.
2. Take a final database backup and record the current migration version. Keep the write pause active through migration, application switch, and smoke checks.
3. Apply the reviewed catalog migrations in order, including `20261223105000_catalog_kind_overrides_staging.sql` and `20261223110000_split_catalog_and_shared_stock.sql`. Stop on any unresolved classification row or reconciliation difference; do not guess a kind or edit historical snapshots.
4. Start the matching application build and verify that it is connected to the intended database and storage configuration. Do not reopen writes with an older application build.

## Smoke checks before reopening writes

1. Sign in as owner and employee. Confirm role-appropriate routes and controls.
2. Post one mixed material receipt with one new and one existing material. Verify one receipt, source-linked movements, updated balances, and full-period spend.
3. Produce from a product with a saved owner recipe as both owner and employee. Verify material deductions and product output; employee access must not require reading owner-only recipe tables.
4. Sell one finished product and verify revenue, cost, gross profit, and inventory movements. Confirm no material can be submitted as a sale line.
5. Review inventory history, receipt detail, and reports against the recorded IDs and snapshots. Confirm image references resolve and no new provider integration is required.

Reopen writes only after these checks match the reviewed baseline and the release owner records the migration version, application artifact, smoke-check results, and backup location.

## Rollback

- **Before writes resume:** keep the pause active, switch the application back, and restore the matching pre-cutover database and object-store state together. Re-run smoke checks against the restored pair before reopening writes.
- **After writes resume:** never restore an old snapshot over new transactions. Pause writes, reconcile new activity and image references, then use a reviewed forward repair or a coordinated application/schema rollback that preserves all post-switch transactions.
- Keep the original backups and old application artifact until the release owner confirms reconciliation and retention requirements are met.
