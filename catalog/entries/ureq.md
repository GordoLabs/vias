---
id: ureq
kind: library
origin: open-source
repository: https://github.com/algesten/ureq
pin: 2.12.1
license: MIT OR Apache-2.0
access: public
relationship: use
contributing: https://github.com/algesten/ureq/blob/main/CONTRIBUTING.md
agreement: none
automated: unknown
why: ADR-0010
---

The HTTP client of `core/agent`, the Rust kit every app's CLI is built on (ADR-0010), with rustls for TLS and the system's root certificates. `core/agent/Cargo.toml` takes it from crates.io at the same version as this pin; the entry has no `package` because the sync's bumps move npm packages only, so a bump here is applied to `Cargo.toml` and `Cargo.lock` by hand. It stays on 2.x until the kit is moved to 3.x's API.

The contribution guide asks for no CLA or DCO sign-off, only that contributions be dual licensed, and says nothing about automated or AI-assisted contributions, so that stance is `unknown`.
