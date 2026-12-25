# Dashboard read policy · 2026-12-24

The user chose TanStack Query with the existing fullscreen flower for uncached primary reads. The shared layout currently reads the catalog for the stock bell, and several screens mix server revalidation with manual refreshes. Treat query activation and the loader as separate decisions.

The [pending plan](../../plans/261224-0847-dashboard-cache/plan.md) starts with network measurements and an Inventory/Goods pilot. The main rollout risk is a legacy writer leaving a cached balance fresh. Connect those writers before enabling cached screens. Proposed timings remain subject to pilot results.

Planning only. No dependency, application, database or runtime change.
