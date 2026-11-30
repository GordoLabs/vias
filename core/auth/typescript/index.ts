/**
 * Core auth, TypeScript kit: who is making this request?
 *
 * An app depends on `Authenticator` and is handed one at startup. The
 * built-in authenticator (email and password) is one implementation; an
 * identity provider's connector is another (ADR-0006).
 */

/** The user a request was made by. */
export interface Identity {
	/** The user's id in `auth.users`. */
	userId: string;
	email: string;
	name: string;
}

export interface Authenticator {
	/**
	 * The user making this request, or `null` when it carries no live session.
	 * Never throws for a bad, forged or expired session.
	 */
	authenticate(request: Request): Promise<Identity | null>;
	/** Where the app must mount `handler`, such as `/api/auth`. */
	readonly basePath: string;
	/**
	 * Serves the authenticator's own routes (sign in, sign out and whatever
	 * else it needs) for every request under `basePath`.
	 */
	handler(request: Request): Promise<Response>;
}

export {
	AuthError,
	type BuiltinAuthenticator,
	type BuiltinOptions,
	createBuiltinAuthenticator,
	MAX_SESSION_CACHE_SECONDS,
	MIN_PASSWORD_LENGTH,
	MIN_SECRET_LENGTH,
	type NewUser,
} from "./internal/builtin.ts";
