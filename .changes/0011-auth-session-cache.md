---
spec-impact: none
---

Core auth. The built-in authenticator can remember sessions it has checked (`sessionCacheSeconds`, off by default, at most 300), so a request carrying one skips the two queries a session check costs; the issue tracker's performance budget needs it. Sign-out, and every other non-read request the authenticator's routes serve, clears the cache, and AUTH-R001 and AUTH-R004 are proven with it on. ADR-0006 records the trade-off. The guide names `v0.4.0` as the tag an app pins. No requirement changes.
