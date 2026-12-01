# vias

The platform repository for the vertically integrated application stack: Core, packs, skills, templates, and the checks that keep them in place. Each app lives in its own repository and pins a tag of this one (ADR-0005).

Start with [AGENTS.md](AGENTS.md) for the layout and rules, and [checks/AGENTS.md](checks/AGENTS.md) for the check CLI and the file formats it reads.

```bash
pnpm install
pnpm test
pnpm check
```

Requires Node 24.2 or later, pnpm 10 and Rust 1.87 or later: the checks are the Rust binary `vias` (ADR-0001), run with `sh checks/bin/vias check …`.

## License

Source-available under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE.md) (ADR-0007). You may use, modify and redistribute it for any purpose except offering it as a competing product or service; each version becomes Apache 2.0 two years after it is published. To host it commercially, ask us for a license.
