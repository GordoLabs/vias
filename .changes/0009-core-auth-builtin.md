---
spec-impact: adds
requirements: [AUTH-R001, AUTH-R002, AUTH-R003, AUTH-R004, AUTH-R005, AUTH-R006, AUTH-R007, AUTH-R008, AUTH-R009, AUTH-R010]
---

Core tier, core/auth. New behavior wholly inside the module, no extension point needed: every app needs to know who is making a request. Adds the Authenticator interface and a basic built-in authenticator (email and password on Better Auth, ADR-0006), the auth schema migration with the auth_service and auth_reader roles, the personas APP-USER and APP-BUILDER, and a throwaway Postgres for Core tests.
