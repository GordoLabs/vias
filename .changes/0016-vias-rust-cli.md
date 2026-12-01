---
spec-impact: [adds, updates]
requirements: [CHECKS-R015, CHECKS-R023, MCP-R005, MCP-R009]
---

Tool tier. Rewrites ADR-0001: the check CLI and the builder's MCP server are one Rust binary, `vias` (`vias check …`, `vias mcp`), ported with the same commands, output, exit codes, messages and nine tools, and released for Linux, macOS and Windows by `agent-release.yml` on every tag. `checks/bin/vias` gets the binary for a fresh clone, the git hook and CI: `VIAS_BIN`, else the release an app pins by SHA-256 in `vias.lock` (written by `checks/bin/pin-vias <tag>`), else built from source with cargo, as this repository does. `run_checks` now runs the checks in-process and offers exactly `vias check`'s commands, so it gains `catalog`, the command PR 11 left out. The golden tests run the binary as a program on all three systems; skill scripts keep a TypeScript parser library in `checks/lib`. Adds CHECKS-R023 (a fresh clone gets the checks it pins) and updates CHECKS-R015 (the default root), MCP-R005 (in-process, one command list) and MCP-R009 (`vias mcp`). `create-app` and `upgrade-core` now pin `vias.lock`, and every skill and doc runs `sh checks/bin/vias check`.
