# vias

The platform repository for the vertically integrated application stack: Core, packs, skills, templates, and the checks that keep them in place. Each app lives in its own repository and pins a tag of this one (ADR-0005).

Start with [AGENTS.md](AGENTS.md) for the layout and rules, and [checks/AGENTS.md](checks/AGENTS.md) for the check CLI and the file formats it reads.

```bash
pnpm install
pnpm test
pnpm check
```

Requires Node 24.2 or later and pnpm 10.
