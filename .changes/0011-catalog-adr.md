---
spec-impact: adds
requirements: [CATALOG-R001, CATALOG-R002, CATALOG-R003, CATALOG-R004, CATALOG-R005, CATALOG-R006, CATALOG-R007, CATALOG-R008, CATALOG-R009, CATALOG-R010, CATALOG-R011, CATALOG-R012, CATALOG-R013, CATALOG-R014]
---

Tool tier, new module `catalog/` (registered in the check CLI's tool modules so its spec is checked; it is tooling for the whole stack, not a runtime connector, so not `core/connectors-sdk`). Records ADR-0008: one catalog lists every repository the stack is built from, ours and open source; changes to open source go upstream first, and every open source project we change has one GordoLabs fork kept with the existing customization records, drift check and merge-upstream, driven by a scheduled sync that also submits contributions upstream within each project's contribution policy. Adds the spec, all requirements proposed, and the UPSTREAM-MAINTAINER persona. Adds the first entry, the issue tracker. Nothing else is built.
