# fias

Monorepo for the vertically integrated software stack: Core, packs, tenants, and the checks that keep them in place.

Start with [AGENTS.md](AGENTS.md) for the layout and rules, and [checks/AGENTS.md](checks/AGENTS.md) for the check CLI and the file formats it reads.

```bash
pnpm install
pnpm db:up     # Postgres for the tenant tests; needs Docker
pnpm test
pnpm check
```

Requires Node 24.2 or later and pnpm 10.
