---
id: better-auth
kind: library
origin: open-source
repository: https://github.com/better-auth/better-auth
pin: v1.7.29
license: MIT
access: public
relationship: use
package: npm:better-auth
contributing: https://github.com/better-auth/better-auth/blob/main/CONTRIBUTING.md
agreement: none
automated: unknown
why: ADR-0006
---

`core/auth`'s built-in authenticator: email and password, sessions and sign-in rate limiting (ADR-0006). `core/auth/package.json` takes it from npm at the same version as this pin. We use it unchanged and turn on none of its plugins.

The contribution guide asks for no CLA or DCO sign-off, and says nothing about automated or AI-assisted contributions. That stance is recorded as `unknown`, so the sync will not submit here until someone checks with the maintainers.
