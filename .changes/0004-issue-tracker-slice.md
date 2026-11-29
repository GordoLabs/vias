---

spec-impact: [adds, updates]
requirements: [ISSUES-R001, ISSUES-R002, ISSUES-R003, ISSUES-R004, ISSUES-R005, ISSUES-R006, ISSUES-R007, ISSUES-R008, ISSUES-R009, ISSUES-R010, ISSUES-R011, ISSUES-R012, ISSUES-R013, ISSUES-R014, ISSUES-R015, ISSUES-R016, ISSUES-R017, ISSUES-R018, ISSUES-R019, ISSUES-R020]
---

Tenant tier, issue-tracker; new behavior wholly inside the tenant, with stand-ins for Core recorded in ADR-0004. The slice built end to end in TypeScript: a SQL migration with row-level security, an OpenAPI contract and types generated from it, the API on Hono and Drizzle, one React screen, golden tests on Vitest, a performance budget, OpenTelemetry and a Compose deploy with SOPS-encrypted secrets.

R001 to R018 move from proposed to active, each proven by a tagged test. Adds R019 (the performance budget) and R020 (nothing happens without a known current user, which is what the row-level security enforces).
