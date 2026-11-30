import { betterAuth } from "better-auth";
import { Kysely, PostgresDialect, WithSchemaPlugin } from "kysely";
import type { Pool } from "pg";
import type { Authenticator, Identity } from "../index.ts";

export const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
export const MIN_SECRET_LENGTH = 32;
export const MAX_SESSION_CACHE_SECONDS = 300;
/** Sessions remembered at most, per authenticator; the oldest go first. */
const SESSION_CACHE_ENTRIES = 10_000;

/** A request to the kit that cannot be carried out; `code` is stable. */
export class AuthError extends Error {
	readonly code: "invalid_config" | "invalid_user" | "email_taken";
	constructor(code: AuthError["code"], message: string) {
		super(message);
		this.name = "AuthError";
		this.code = code;
	}
}

export interface BuiltinOptions {
	/**
	 * Connections that may read and write the `auth` schema: a login role
	 * granted `auth_service`. Not the pool the app's own queries use.
	 */
	pool: Pool;
	/** Signs session cookies. At least 32 characters, from the deploy's secrets. */
	secret: string;
	/** The app's public origin, such as `https://issues.example.com`. */
	baseUrl: string;
	/** Where the app mounts `handler`. Default `/api/auth`. */
	basePath?: string;
	/** `closed` (default): only `createUser` adds users. `open`: anyone may sign up. */
	signUp?: "closed" | "open";
	/**
	 * How long, in seconds, this authenticator remembers a session it has
	 * checked, so later requests carrying it skip the database. 0 (default)
	 * checks every request; at most 300.
	 *
	 * Any request `handler` serves that is not a read, sign-out among them,
	 * clears it at once, and no session is remembered past its own expiry. A
	 * session ended any other way stays good until its entry expires: one
	 * revoked in the database, or signed out through another process running
	 * the same app (ADR-0006).
	 */
	sessionCacheSeconds?: number;
}

export interface NewUser {
	email: string;
	name: string;
	password: string;
}

export interface BuiltinAuthenticator extends Authenticator {
	/** Adds a user who can then sign in. Returns the new user's id. */
	createUser(user: NewUser): Promise<{ userId: string }>;
}

/** The options the library is given. Exported for the schema drift test only. */
export function libraryOptions(options: BuiltinOptions) {
	const { pool, secret, baseUrl } = options;
	if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH) {
		throw new AuthError(
			"invalid_config",
			`secret must be at least ${MIN_SECRET_LENGTH} characters`,
		);
	}
	if (!URL.canParse(baseUrl)) {
		throw new AuthError("invalid_config", "baseUrl must be an absolute URL");
	}
	const timestamps = { createdAt: "created_at", updatedAt: "updated_at" };
	return {
		baseURL: baseUrl,
		basePath: options.basePath ?? "/api/auth",
		secret,
		database: {
			// The module's tables live in the `auth` schema, whatever the
			// connection's search_path says.
			db: new Kysely<unknown>({
				dialect: new PostgresDialect({ pool }),
				plugins: [new WithSchemaPlugin("auth")],
			}),
			type: "postgres" as const,
		},
		telemetry: { enabled: false },
		emailAndPassword: {
			enabled: true,
			minPasswordLength: MIN_PASSWORD_LENGTH,
			maxPasswordLength: MAX_PASSWORD_LENGTH,
		},
		disabledPaths: options.signUp === "open" ? [] : ["/sign-up/email"],
		user: {
			modelName: "users",
			fields: { emailVerified: "email_verified", ...timestamps },
		},
		session: {
			modelName: "sessions",
			fields: {
				userId: "user_id",
				expiresAt: "expires_at",
				ipAddress: "ip_address",
				userAgent: "user_agent",
				...timestamps,
			},
		},
		account: {
			modelName: "accounts",
			fields: {
				userId: "user_id",
				accountId: "account_id",
				providerId: "provider_id",
				accessToken: "access_token",
				refreshToken: "refresh_token",
				idToken: "id_token",
				accessTokenExpiresAt: "access_token_expires_at",
				refreshTokenExpiresAt: "refresh_token_expires_at",
				...timestamps,
			},
		},
		verification: {
			modelName: "verifications",
			fields: { expiresAt: "expires_at", ...timestamps },
		},
		advanced: { database: { generateId: "uuid" as const } },
	};
}

/**
 * Email and password sign-in on Better Auth, with sessions in a signed
 * cookie. Basic by design: no SSO, no multi-factor, no password reset
 * (ADR-0006). Needs the `auth` schema from the Core migrations.
 */
export function createBuiltinAuthenticator(
	options: BuiltinOptions,
): BuiltinAuthenticator {
	const config = libraryOptions(options);
	const cacheSeconds = options.sessionCacheSeconds ?? 0;
	if (
		!Number.isInteger(cacheSeconds) ||
		cacheSeconds < 0 ||
		cacheSeconds > MAX_SESSION_CACHE_SECONDS
	) {
		throw new AuthError(
			"invalid_config",
			`sessionCacheSeconds must be a whole number from 0 to ${MAX_SESSION_CACHE_SECONDS}`,
		);
	}
	const auth = betterAuth(config);
	// Keyed by the whole Cookie header the library verified: a cookie that
	// differs at all, a forged signature among them, is checked afresh.
	const sessions = new Map<string, { identity: Identity; until: number }>();

	return {
		basePath: config.basePath,
		handler(request) {
			const reads = request.method === "GET" || request.method === "HEAD";
			if (!reads) sessions.clear();
			return auth.handler(request);
		},

		async authenticate(request): Promise<Identity | null> {
			const cookie = request.headers.get("cookie");
			if (cacheSeconds > 0 && cookie) {
				const cached = sessions.get(cookie);
				if (cached && cached.until > Date.now()) return cached.identity;
				if (cached) sessions.delete(cookie);
			}
			try {
				const found = await auth.api.getSession({ headers: request.headers });
				if (!found) return null;
				const { id, email, name } = found.user;
				const identity = { userId: id, email, name };
				if (cacheSeconds > 0 && cookie) {
					if (sessions.size >= SESSION_CACHE_ENTRIES) {
						sessions.delete(sessions.keys().next().value as string);
					}
					sessions.set(cookie, {
						identity,
						until: Math.min(
							Date.now() + cacheSeconds * 1000,
							new Date(found.session.expiresAt).getTime(),
						),
					});
				}
				return identity;
			} catch (error) {
				// A malformed cookie is nobody. A database that cannot be
				// reached is not: the caller must see that.
				if (isClientError(error)) return null;
				throw error;
			}
		},

		async createUser({ email, name, password }) {
			if (typeof name !== "string" || name.trim() === "") {
				throw new AuthError("invalid_user", "name must not be empty");
			}
			if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+$/.test(email)) {
				throw new AuthError("invalid_user", "email is not an email address");
			}
			if (
				typeof password !== "string" ||
				password.length < MIN_PASSWORD_LENGTH ||
				password.length > MAX_PASSWORD_LENGTH
			) {
				throw new AuthError(
					"invalid_user",
					`password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`,
				);
			}
			const context = await auth.$context;
			const normalized = email.toLowerCase();
			if (await context.internalAdapter.findUserByEmail(normalized)) {
				throw new AuthError("email_taken", "a user already has that email");
			}
			const hash = await context.password.hash(password);
			let user: { id: string };
			try {
				user = await context.internalAdapter.createUser(
					{ email: normalized, name: name.trim(), emailVerified: false },
					{ method: "email-password" },
				);
			} catch (error) {
				// Two calls raced for the same email; the unique index chose.
				if (isUniqueViolation(error)) {
					throw new AuthError("email_taken", "a user already has that email");
				}
				throw error;
			}
			try {
				await context.internalAdapter.linkAccount({
					userId: user.id,
					providerId: "credential",
					accountId: user.id,
					password: hash,
				});
			} catch (error) {
				// Never leave a user who exists and cannot sign in.
				await context.internalAdapter.deleteUser(user.id);
				throw error;
			}
			return { userId: user.id };
		},
	};
}

function isClientError(error: unknown): boolean {
	const status = (error as { statusCode?: unknown } | null)?.statusCode;
	return typeof status === "number" && status >= 400 && status < 500;
}

function isUniqueViolation(error: unknown): boolean {
	for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause) {
		if ((e as { code?: unknown }).code === "23505") return true;
	}
	return false;
}
