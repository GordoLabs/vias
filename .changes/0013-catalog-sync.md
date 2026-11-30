---
spec-impact: updates
requirements: [CATALOG-R007, CATALOG-R009, CATALOG-R010, CATALOG-R013]
---

Tool tier, `catalog/`. Builds the catalog sync's deterministic part (ADR-0008) in `catalog/src/`, which uses the Node standard library and the `gh` CLI. It lives here, not in `checks/`, because the checks must never go online. `plan` checks each open source fork (CATALOG-R007) and each record's upstream status (R009). It plans pin bumps (R010), classifies who may submit each candidate (R013), and detects merges, packaging and retirements for the agent jobs. `apply` opens pull requests for pin bumps and for entries going back to `use`. A bump also moves the dependency named by the entry's new `package` field, so the entry's pin and the lockfile never disagree. `.github/workflows/catalog-sync.yml` runs it weekly, plan-only until the variable CATALOG_SYNC_MODE is `apply` and the secret CATALOG_SYNC_TOKEN is set. The agent jobs (R011, R012) are a disabled placeholder. R007, R009, R010 and R013 are now active, with statements narrowed to what is built. Adds `catalog/tsconfig.json`, and `test:catalog` to `pnpm test`.
