// What the golden tests share: the Rust binaries, built once per test file,
// a fake app API that speaks core/auth's sign-in, and ways to run the CLI as
// a program and to reach its MCP server as a real client would.
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export const crate = resolve(import.meta.dirname, "..");
const exe = process.platform === "win32" ? ".exe" : "";
export const notes = join(crate, "target", "debug", `notes${exe}`);
export const generator = join(crate, "target", "debug", `vias-agent${exe}`);
export const contract = join(crate, "example", "contracts", "openapi.yaml");

let built = false;
/** Builds the example app's CLI and the generator, as an app's build would. */
export function build(): void {
	if (built) return;
	execFileSync(
		"cargo",
		[
			"build",
			"--quiet",
			"--locked",
			"--manifest-path",
			join(crate, "Cargo.toml"),
			"--workspace",
			"--features",
			"build",
		],
		{ stdio: ["ignore", "inherit", "inherit"] },
	);
	built = true;
}

export const PASSWORD = "correct horse battery";
export const ROSA = { id: "u-rosa", name: "Rosa", email: "rosa@example.com" };
export const LEO = { id: "u-leo", name: "Leo", email: "leo@example.com" };
const USERS = [ROSA, LEO];

interface Note {
	id: number;
	title: string;
	body: string | null;
	color: string | null;
	pinned: boolean;
	author: string;
}

export interface Seen {
	method: string;
	path: string;
	/** The user the request's session belongs to, if any. */
	user: string | null;
	surface: string | undefined;
	client: string | undefined;
}

export interface FakeApi {
	url: string;
	/** Every request to `/api/` outside sign-in, in order. */
	seen: Seen[];
	notes: Note[];
	/** Live sessions: token to user id. */
	sessions: Map<string, string>;
}

const COLORS = ["yellow", "blue", "green"];

/** A notes app that answers as the real one would, with core/auth's sign-in. */
export async function fakeApi(t: TestContext): Promise<FakeApi> {
	const api: FakeApi = {
		url: "",
		seen: [],
		notes: [],
		sessions: new Map(),
	};
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk as Buffer);
		const text = Buffer.concat(chunks).toString("utf8");
		let body: Record<string, unknown> = {};
		try {
			body = text ? JSON.parse(text) : {};
		} catch {
			return send(response, 400, error("bad_request", "Not JSON."));
		}
		handle(api, request, response, body);
	});
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
	api.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	t.after(() => new Promise<void>((done) => server.close(() => done())));
	return api;
}

const error = (code: string, message: string, field?: string) => ({
	error: { code, message, ...(field ? { field } : {}) },
});

function send(response: ServerResponse, status: number, body: unknown) {
	response.writeHead(status, { "content-type": "application/json" });
	response.end(JSON.stringify(body));
}

function sessionUser(api: FakeApi, request: IncomingMessage): string | null {
	const match = /(?:^|;\s*)session=([^;]+)/.exec(request.headers.cookie ?? "");
	return match ? (api.sessions.get(match[1]) ?? null) : null;
}

function handle(
	api: FakeApi,
	request: IncomingMessage,
	response: ServerResponse,
	body: Record<string, unknown>,
) {
	const url = new URL(request.url ?? "/", api.url);
	const path = url.pathname;
	const method = request.method ?? "GET";

	if (path === "/api/auth/sign-in/email" && method === "POST") {
		if (request.headers.origin !== api.url) {
			return send(response, 403, error("forbidden", "Invalid origin."));
		}
		const user = USERS.find((each) => each.email === body.email);
		if (!user || body.password !== PASSWORD) {
			return send(
				response,
				401,
				error("unauthenticated", "Invalid email or password."),
			);
		}
		const token = randomUUID();
		api.sessions.set(token, user.id);
		response.setHeader("set-cookie", [
			`session=${token}; Path=/; HttpOnly; SameSite=Lax`,
			"session_data=cached; Path=/; HttpOnly",
		]);
		return send(response, 200, { user, token: null });
	}
	if (path === "/api/auth/sign-out" && method === "POST") {
		const match = /(?:^|;\s*)session=([^;]+)/.exec(
			request.headers.cookie ?? "",
		);
		if (match) api.sessions.delete(match[1]);
		return send(response, 200, { success: true });
	}
	if (path === "/api/auth/get-session") {
		const id = sessionUser(api, request);
		const user = USERS.find((each) => each.id === id);
		return send(response, 200, user ? { user, session: {} } : null);
	}

	const user = sessionUser(api, request);
	api.seen.push({
		method,
		path,
		user,
		surface: request.headers["x-vias-surface"] as string | undefined,
		client: request.headers["x-vias-client"] as string | undefined,
	});
	if (!user) {
		return send(response, 401, error("unauthenticated", "No session."));
	}
	const mine = api.notes.filter((note) => note.author === user);

	if (path === "/api/notes" && method === "GET") {
		return send(response, 200, { notes: [...mine].reverse() });
	}
	if (path === "/api/notes" && method === "POST") {
		const title = body.title;
		if (typeof title !== "string" || title.length > 80) {
			return send(
				response,
				422,
				error("invalid", "A title is at most 80 characters.", "title"),
			);
		}
		if (body.color !== undefined && !COLORS.includes(String(body.color))) {
			return send(
				response,
				422,
				error("invalid", "A color is yellow, blue or green.", "color"),
			);
		}
		const note: Note = {
			id: api.notes.length + 1,
			title,
			body: (body.body as string | undefined) ?? null,
			color: (body.color as string | undefined) ?? null,
			pinned: false,
			author: user,
		};
		api.notes.push(note);
		return send(response, 201, note);
	}
	const one = /^\/api\/notes\/([^/]+)(\/pinned)?$/.exec(path);
	if (one) {
		const note = mine.find((each) => String(each.id) === one[1]);
		if (!note) {
			return send(
				response,
				404,
				error("not_found", `There is no note ${decodeURIComponent(one[1])}.`),
			);
		}
		if (!one[2] && method === "GET") return send(response, 200, note);
		if (one[2] && method === "PUT") {
			if (typeof body.pinned !== "boolean") {
				return send(
					response,
					422,
					error("invalid", "pinned is true or false.", "pinned"),
				);
			}
			note.pinned = body.pinned;
			return send(response, 200, note);
		}
	}
	return send(response, 404, error("not_found", "No such route."));
}

/** A fresh home for one test: where the session file goes. */
export function home(t: TestContext): string {
	const directory = mkdtempSync(join(tmpdir(), "vias-agent-"));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	return directory;
}

export interface Run {
	code: number | null;
	stdout: string;
	stderr: string;
	/** stdout as JSON, or null. */
	json: unknown;
	/** The `error` printed on stderr, or null. */
	error: { code: string; message: string; field?: string } | null;
}

const parse = (text: string) => {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
};

/** The environment the CLI runs with: no inherited NOTES_ settings. */
export function environment(
	sessionFile: string,
	extra: Record<string, string> = {},
): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (!key.startsWith("NOTES_") && value !== undefined) env[key] = value;
	}
	return { ...env, NOTES_SESSION_FILE: sessionFile, ...extra };
}

/** Runs the CLI as a program, with stdin a pipe and not a terminal. */
export function run(
	args: string[],
	env: Record<string, string>,
	input = "",
): Promise<Run> {
	return new Promise((done, failed) => {
		const child = spawn(notes, args, { env });
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => {
			stdout += chunk;
		});
		child.stderr.on("data", (chunk) => {
			stderr += chunk;
		});
		child.on("error", failed);
		// A command that refuses at once may exit before reading its input;
		// writing to it then fails with EPIPE, which is not the test's concern.
		child.stdin.on("error", () => {});
		child.on("close", (code) =>
			done({
				code,
				stdout,
				stderr,
				json: parse(stdout),
				error: parse(stderr)?.error ?? null,
			}),
		);
		child.stdin.end(input);
	});
}

/** Signs Rosa in, as a script would, with the password in the environment. */
export async function signIn(
	api: FakeApi,
	sessionFile: string,
	user = ROSA,
): Promise<void> {
	const result = await run(
		["login", "--url", api.url, "--email", user.email],
		environment(sessionFile, { NOTES_PASSWORD: PASSWORD }),
	);
	if (result.code !== 0) throw new Error(`login failed: ${result.stderr}`);
}

/** A real MCP client connected to `notes mcp`. */
export async function connect(
	t: TestContext,
	sessionFile: string,
): Promise<Client> {
	const client = new Client({ name: "golden-test", version: "1.0.0" });
	t.after(() => client.close());
	await client.connect(
		new StdioClientTransport({
			command: notes,
			args: ["mcp"],
			env: environment(sessionFile),
		}),
	);
	return client;
}
