-- migrate:up

-- core/auth: users, their credentials and their sessions (ADR-0006).
--
-- The tables are the ones the built-in authenticator's library (Better Auth)
-- reads and writes, with our names. A test in core/auth fails if this schema
-- and the library's expectations drift apart.

-- The authenticator connects with this role's privileges. It owns nothing.
-- A deployment grants it to a login role: GRANT auth_service TO <login>.
DO $$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'auth_service') THEN
		CREATE ROLE auth_service NOLOGIN;
	END IF;
	-- What an app's own database role gets: who the users are, and nothing
	-- that could be used to sign in as one. GRANT auth_reader TO <app role>.
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'auth_reader') THEN
		CREATE ROLE auth_reader NOLOGIN;
	END IF;
END
$$;

CREATE SCHEMA auth;

CREATE TABLE auth.users (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	name text NOT NULL,
	-- Stored in lower case by the authenticator.
	email text NOT NULL UNIQUE,
	email_verified boolean NOT NULL DEFAULT false,
	image text,
	created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One row per way a user can sign in. For email and password, provider_id is
-- 'credential' and password holds a salted scrypt hash, never the password.
CREATE TABLE auth.accounts (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	account_id text NOT NULL,
	provider_id text NOT NULL,
	user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
	access_token text,
	refresh_token text,
	id_token text,
	access_token_expires_at timestamptz,
	refresh_token_expires_at timestamptz,
	scope text,
	password text,
	created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX accounts_user_id_idx ON auth.accounts (user_id);

-- A session token is a credential for as long as the row lives.
CREATE TABLE auth.sessions (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	expires_at timestamptz NOT NULL,
	token text NOT NULL UNIQUE,
	created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
	ip_address text,
	user_agent text,
	user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE
);
CREATE INDEX sessions_user_id_idx ON auth.sessions (user_id);

-- Short-lived tokens the library issues (unused until email flows exist).
CREATE TABLE auth.verifications (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	identifier text NOT NULL,
	value text NOT NULL,
	expires_at timestamptz NOT NULL,
	created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX verifications_identifier_idx ON auth.verifications (identifier);

GRANT USAGE ON SCHEMA auth TO auth_service, auth_reader;
GRANT SELECT, INSERT, UPDATE, DELETE
	ON auth.users, auth.accounts, auth.sessions, auth.verifications
	TO auth_service;
GRANT SELECT (id, name, email) ON auth.users TO auth_reader;

-- migrate:down

-- The roles stay: they are shared by every database in the cluster.
DROP SCHEMA auth CASCADE;
