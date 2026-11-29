import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
import {
	type BuiltinAuthenticator,
	type BuiltinOptions,
	createBuiltinAuthenticator,
} from "../typescript/index.ts";

const MIGRATIONS = new URL("../../../migrations/", import.meta.url);
const SERVER =
	process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54330";
export const BASE_URL = "http://localhost:3000";
export const SECRET = "test-secret-".padEnd(40, "x");

/** The `-- migrate:up` half of a dbmate migration file. */
const upHalf = (sql: string) =>
	sql.split("-- migrate:down")[0].replace("-- migrate:up", "");

export interface TestDatabase {
	/** Superuser connections, for setting up and inspecting. */
	admin: pg.Pool;
	/** Connections acting as `auth_service`, as the authenticator's are. */
	service: pg.Pool;
	/** Connections acting as `auth_reader`, as an app's own are. */
	reader: pg.Pool;
	options: BuiltinOptions;
	close(): Promise<void>;
}

/** A fresh database with the Core auth migrations applied. */
export async function createTestDatabase(): Promise<TestDatabase> {
	const name = `auth_test_${randomBytes(6).toString("hex")}`;
	const server = new pg.Client({ connectionString: `${SERVER}/postgres` });
	await server.connect();
	await server.query(`CREATE DATABASE ${name}`);
	const connectionString = `${SERVER}/${name}`;
	const admin = new pg.Pool({ connectionString });
	for (const file of readdirSync(MIGRATIONS).sort()) {
		if (!/_auth_.*\.sql$/.test(file)) continue;
		await admin.query(upHalf(readFileSync(new URL(file, MIGRATIONS), "utf8")));
	}
	// Neither role is a superuser or owns a table, so grants apply to both.
	const as = (role: string) =>
		new pg.Pool({ connectionString, options: `-c role=${role}` });
	const service = as("auth_service");
	const reader = as("auth_reader");
	return {
		admin,
		service,
		reader,
		options: { pool: service, secret: SECRET, baseUrl: BASE_URL },
		async close() {
			await Promise.all([admin.end(), service.end(), reader.end()]);
			// The pools' connections may still be closing on the server. Wait
			// for them instead of forcing them off: a forced disconnect reaches
			// a client that is already ending as an unhandled error.
			for (let attempt = 0; ; attempt++) {
				try {
					await server.query(`DROP DATABASE ${name}`);
					break;
				} catch (error) {
					const busy = (error as { code?: string }).code === "55006";
					if (!busy || attempt === 50) throw error;
					await new Promise((resolve) => setTimeout(resolve, 100));
				}
			}
			await server.end();
		},
	};
}

/** A browser's view of one authenticator: it keeps the cookies it is sent. */
export class Browser {
	cookie = "";
	readonly auth: BuiltinAuthenticator;
	constructor(auth: BuiltinAuthenticator) {
		this.auth = auth;
	}

	request(path = "/", init: RequestInit = {}): Request {
		const headers = new Headers(init.headers);
		headers.set("origin", BASE_URL);
		if (this.cookie) headers.set("cookie", this.cookie);
		return new Request(`${BASE_URL}${path}`, { ...init, headers });
	}

	async post(path: string, body: unknown = {}): Promise<Response> {
		const response = await this.auth.handler(
			this.request(`${this.auth.basePath}${path}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
			}),
		);
		const jar = new Map(
			this.cookie
				.split("; ")
				.filter(Boolean)
				.map((pair) => pair.split(/=(.*)/s) as [string, string]),
		);
		for (const set of response.headers.getSetCookie()) {
			const [name, value] = set.split(";")[0].split(/=(.*)/s);
			if (value === "" || /max-age=0/i.test(set)) jar.delete(name);
			else jar.set(name, value);
		}
		this.cookie = [...jar]
			.map(([name, value]) => `${name}=${value}`)
			.join("; ");
		return response;
	}

	signIn(email: string, password: string): Promise<Response> {
		return this.post("/sign-in/email", { email, password });
	}

	whoAmI() {
		return this.auth.authenticate(this.request());
	}
}

export const newAuthenticator = (
	database: TestDatabase,
	overrides: Partial<BuiltinOptions> = {},
) => createBuiltinAuthenticator({ ...database.options, ...overrides });
