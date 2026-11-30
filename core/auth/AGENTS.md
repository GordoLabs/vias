# Core auth

**Purpose:** Tells an app who is making a request. One interface, `Authenticator`, with a basic built-in implementation (email and password) and room for identity providers behind the same interface.

**Status:** the TypeScript kit and the built-in authenticator are built, and every requirement in `SPEC.md` is active. Not built: provider connectors (WorkOS and others), provisioning sync, roles and permissions, password reset and email verification, and the kits for Python, Java and Go.

## Use it from an app

```ts
import { createBuiltinAuthenticator } from "@vias/auth";

const auth = createBuiltinAuthenticator({
	pool: authPool, // a login role granted auth_service; not the app's own pool
	secret: process.env.AUTH_SECRET, // 32+ random characters, from SOPS
	baseUrl: "https://issues.example.com",
	sessionCacheSeconds: 60, // optional: remember checked sessions for a minute
});

app.on(["GET", "POST"], `${auth.basePath}/*`, (c) => auth.handler(c.req.raw));
const identity = await auth.authenticate(c.req.raw); // { userId, email, name } or null
await auth.createUser({ email, name, password }); // sign-up is closed by default
```

The app runs the Core migration (`migrations/*_auth_*.sql`), grants `auth_service` to the role the authenticator connects as and `auth_reader` to its own role, and may reference `auth.users (id)` from its tables. Everything past "who is this" (what they may see or do) is the app's row-level security, keyed on `userId`.

## Layout

| Path                             | What lives there                                                          |
| -------------------------------- | ------------------------------------------------------------------------- |
| `typescript/index.ts`            | The public surface: `Authenticator`, `Identity`, the built-in's factory   |
| `typescript/internal/builtin.ts` | The built-in authenticator: Better Auth's configuration and `createUser`  |
| `contracts/builtin.openapi.yaml` | The built-in's HTTP routes an app's screens may call                      |
| `tests/golden/`                  | One or more tagged tests per requirement, against a real Postgres         |
| `tests/schema.test.ts`           | Fails when the SQL migration and the library's expected schema drift      |
| `../../migrations/*_auth_*`      | The `auth` schema and the `auth_service` and `auth_reader` roles          |

Run the tests with `pnpm db:up` (a throwaway Postgres on 127.0.0.1:54330), then `pnpm test:auth`.

## Rules

- Requirements live in `SPEC.md`; every active one needs a passing test tagged `[AUTH-Rnnn]`.
- Code other modules must not import goes under an `internal/` directory.
- **Basic only.** The built-in does email and password. SSO, social sign-in, multi-factor, passkeys and directory sync belong to a provider's connector: do not enable a Better Auth plugin for them (ADR-0006).
- Apps and other modules use `Authenticator`, never Better Auth's API or types.
- Never write cryptography, password comparison or cookie signing here. If the library does not do it, the answer is a provider.
- The schema changes in a SQL migration first; the field mapping in `internal/builtin.ts` follows it. The library's migration tool is not used.
- `better-auth` is pinned to an exact version. Bump it on its own, and run the tests.
- `auth_reader` never gains a column of `auth.accounts` or `auth.sessions`.
- See the root `AGENTS.md` for the tier rules and the checks.

## Extension points

- **Another authenticator**: implement `Authenticator` in `typescript/internal/<provider>.ts`, export its factory from `index.ts`, and prove AUTH-R001 against it. It provisions rows in `auth.users` so that `userId` means the same thing whichever authenticator is in use.
- **Open sign-up**: `signUp: "open"`.
- **Session cache**: `sessionCacheSeconds` (0 to 300, default 0) remembers a checked session in this process, so a request carrying it skips the database. Sign-out and every other non-read request to `handler` clear it at once. A session ended any other way, in the database or through another instance, stays good until its entry expires (ADR-0006).

## Decisions

ADR-0006: basic sign-in is in scope and built on Better Auth; advanced authentication and SSO go to providers.

## Do not touch

- Applied migration files. Add a new one instead.
- The cookie's name and format, and the library's password hash format: live sessions and stored hashes depend on them.
