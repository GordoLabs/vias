---
id: platform
kind: platform
origin: ours
repository: https://github.com/GordoLabs/vias
pin: v0.4.0
license: FSL-1.1-ALv2
access: public
why: [ADR-0005, ADR-0007]
---

This repository: Core, the packs, the check CLI, the skills, the templates, the MCP server and the builder. Every app pins one of its tags in `platform.json` (ADR-0005). The pin is the latest release, and moves with each new tag.
