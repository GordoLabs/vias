---
spec-impact: none
---

Tool tier, skills. The skills now say "app" where they said "tenant", and name paths from an app's repository root, where `skills/` and `checks/` are links into the pinned platform checkout (ADR-0005). `create-tenant` becomes `create-app` and scaffolds a new repository with its platform pin, sync script and links. `theme-tenant` becomes `theme-app`. `upgrade-core` moves the pinned tag, and its `overrides.ts` compares the pinned platform with the new tag. `orient` and `place-change` say which repository a change belongs in. No requirement changes.
