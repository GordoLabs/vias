# ADR-0002: One language-neutral boundary lint first

**Status:** accepted (2026-11-28)

## Context

Core v0 Stack assigns the tier-boundary lint to one tool per language (dependency-cruiser, import-linter, ArchUnit, depguard). None of the four service templates exists yet, and placement has to be enforced before the first module is written.

## Decision

The check CLI carries one boundary lint that reads import statements in TypeScript/JavaScript, Python, Go and Java with regular expressions and applies the same three rules to all of them:

- **B1**: a lower tier never imports a higher one (core < pack < tenant).
- **B2**: tenants never import each other.
- **B3**: no module imports code under another module's `internal/` directory. Everything outside `internal/` is the module's public surface.

Each per-language lint is added with its template and must enforce at least these rules. The neutral lint stays as the common floor.

## Consequences

- The rules hold from the first commit, in every language, with no toolchain installed.
- It matches text, not resolved symbols. It can miss an import built at run time, and it only follows npm package names declared in a `package.json` inside the tiers.
- An import path counts as pointing at a module when it contains `core/<module>`, `packs/<module>` or `tenants/<module>` for a module that exists, so package and module paths must mirror the directory layout.
