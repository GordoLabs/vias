---
module: auth
prefix: AUTH
---

# Core auth spec

## Knowing who is making a request

### AUTH-R001: A request resolves to its user or to nobody

**Persona:** APP-BUILDER
**Outcome:** An app builder can ask one question, who is making this request, and trust the answer whichever authenticator is configured.
**Kind:** behavior
**Status:** active
**Why:** ADR-0006

An authenticator answers a request that carries a live session with that user's id, email and name. It answers a request with no session, a session whose signature does not verify, or a session past its expiry with nobody, and never with an error.

## Signing in with email and password

### AUTH-R002: A user signs in with their email and password

**Persona:** APP-USER
**Outcome:** An app user can get into the app as themselves.
**Kind:** behavior
**Status:** active
**Why:** ADR-0006

Signing in with a user's email, in any letter case, and their password starts a session, and requests carrying that session resolve to that user.

### AUTH-R003: A wrong password and an unknown email are refused alike

**Persona:** APP-USER
**Outcome:** An app user knows nobody can find out from the sign-in form whether they have an account.
**Kind:** behavior
**Status:** active

Signing in with the wrong password for a user, and signing in with an email no user has, are refused with the same status and the same body, and neither starts a session.

### AUTH-R004: Signing out ends the session

**Persona:** APP-USER
**Outcome:** An app user can leave a shared computer knowing the next person is not signed in as them.
**Kind:** behavior
**Status:** active

After a user signs out, a request carrying the session they signed out of resolves to nobody.

## Accounts

### AUTH-R005: Sign-up is closed unless the app opens it

**Persona:** APP-BUILDER
**Outcome:** An app builder can deploy an app knowing only the people the organization added can get in.
**Kind:** behavior
**Status:** active
**Why:** ADR-0006

Unless the app configures sign-up as open, a request to create an account is refused and creates no user. When sign-up is open, the same request creates the user.

### AUTH-R006: An app adds a user with an email, a name and a password

**Persona:** APP-BUILDER
**Outcome:** An app builder can give a person an account without opening sign-up.
**Kind:** behavior
**Status:** active

Adding a user returns the new user's id, and that user can then sign in. Adding a user with an email another user already has, in any letter case, is refused and changes nothing.

### AUTH-R007: A password shorter than 12 characters is refused

**Persona:** APP-USER
**Outcome:** An app user's account cannot be opened by guessing a short password.
**Kind:** behavior
**Status:** active

A user cannot be added, and an account cannot be created, with a password of fewer than 12 characters.

## Keeping credentials safe

### AUTH-R008: A password is stored only as a salted hash

**Persona:** APP-USER
**Outcome:** An app user's password cannot be read by someone who gets a copy of the database.
**Kind:** behavior
**Status:** active

No column of any `auth` table holds a user's password. Two users with the same password have different stored hashes.

### AUTH-R009: An app's own database role cannot read credentials

**Persona:** APP-USER
**Outcome:** An app user's password hash and sessions stay out of reach of a flaw in the app's own queries.
**Kind:** behavior
**Status:** active
**Why:** ADR-0006

A database role granted `auth_reader` can read the id, name and email of users. It cannot read accounts or sessions, and cannot change any `auth` table.

### AUTH-R010: The built-in authenticator refuses to start with a weak secret

**Persona:** APP-BUILDER
**Outcome:** An app builder cannot deploy an app whose sessions anyone could forge.
**Kind:** behavior
**Status:** active

Creating the built-in authenticator fails, naming the secret, when the secret is missing or shorter than 32 characters.
