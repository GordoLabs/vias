# ADR-0006: Core auth ships a basic built-in authenticator on Better Auth; SSO and advanced auth stay with providers

**Status:** accepted (2026-11-29)

## Context

Core v0 Stack decided to buy identity (WorkOS, behind an identity connector) and listed "our own identity provider" under what v0 deliberately leaves out. That left apps with nothing: the issue tracker identifies a user by an unverified `X-User-Id` header (its ADR-0004), and no app can be shown to anyone, or run by an organization without a provider contract, until a connector exists. Apps need a way to sign in now, and an organization must be able to run an app with no service of ours or anyone else's in the path (ADR-0005).

## Decision

- **Basic authentication is in scope for Core.** `core/auth` ships a built-in authenticator: email and password, sessions in a cookie, users provisioned by the app. Nothing else.
- **Advanced authentication stays out of scope and goes to a provider**: single sign-on (SAML, OIDC), social sign-in, multi-factor, passkeys, directory sync, organization management. We do not build these and do not switch on the library's plugins for them.
- **Apps depend on an interface, not on the built-in.** `Authenticator` answers one question, "who is making this request?", and serves the provider's own sign-in routes. The built-in is one implementation; a WorkOS (or other) connector is another, added later without changing the apps' code that asks the question.
- **The built-in is a library, not our own code: Better Auth** (MIT), the self-hosted option Core v0 Stack already named. It hashes passwords with scrypt, signs the session cookie, checks request origins and rate-limits sign-in. We configure it and do not reimplement any of that.
- **The schema is ours.** The library's tables live in the `auth` Postgres schema with our names, created by a plain SQL migration like every other table, not by the library's migration tool. A test compares the two and fails on drift.
- **Credentials are fenced off in the database.** The authenticator uses the `auth_service` role. An app's own role gets `auth_reader`: the id, name and email of users, and no access to password hashes or session tokens.
- **Sign-up is closed unless the app opens it.** An internal business app does not want strangers creating accounts; the app provisions users with `createUser`.
- **Roles and permissions are not part of this.** They stay in Postgres row-level security, as decided, and arrive with their own requirements.

## Alternatives

- **Wait for the WorkOS connector.** Keeps to the original decision, and leaves every app on an unverified header until then, and every organization dependent on a provider to run at all.
- **Write our own** (scrypt from `node:crypto`, a sessions table, a cookie). A few hundred lines with no dependency, and exactly the code the original decision said we should not own: timing-safe comparison, cookie signing, origin checks, rate limits, session rotation.
- **A self-hosted identity server** (Keycloak, Zitadel, Ory Kratos, Authentik). Language-neutral and full-featured, and a whole extra service to deploy, upgrade and back up in every installation, against "few moving parts".
- **Lucia.** Deprecated by its author in 2025 in favor of writing the code yourself.
- **Auth.js (NextAuth).** Built around OAuth providers; its credentials sign-in is deliberately limited, and it has since been folded into Better Auth.
- **Let the library own its schema** (its CLI migration). One step fewer, and a second migration stream with table names we do not choose.

## Consequences

- An app can have real sign-in today, and an organization can run it with no identity provider.
- **Whether the built-in is fit for production depends on the deployment.** The cryptography and session handling are the library's and are sound. What is missing is what a company of any size needs around them: password reset and email verification (both need an email connector Core does not have), multi-factor, SSO, and lockout policy. It is reasonable for a small team on a private network; anything larger should use a provider.
- Better Auth is TypeScript, so only the TypeScript kit has the built-in. Kits in other languages will need to verify the signed session cookie and read `auth.sessions` themselves, or put a TypeScript service in front. Not designed yet.
- The library's rate limiter keeps its counts in process memory: correct for one instance, per-instance for several.
- **An app may have the built-in remember checked sessions** (`sessionCacheSeconds`, off by default, at most 5 minutes), so most requests skip the two queries a session check costs. The cache is per process and keyed by the exact cookie the library verified. Any request the authenticator's own routes serve that is not a read, sign-out among them, clears it at once, so AUTH-R004 holds. What it gives up: a session ended outside those routes (deleted in the database, or signed out through another instance of the same app) stays good until its entry expires. We chose this over the library's own cookie cache, which keeps a signed-out session's stolen cookie working until it expires, against AUTH-R004.
- We take on a dependency with its own release cadence in the most security-sensitive module. It is pinned to an exact version, and the drift test and golden tests run on every bump.
- Core v0 Stack's "buy, don't build" now reads "buy advanced identity; ship basic sign-in from a library".
- Revisit if the built-in starts growing features from the out-of-scope list, or if a second language needs the built-in rather than a provider.
