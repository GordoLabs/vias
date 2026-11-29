import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
	AuthError,
	createBuiltinAuthenticator,
} from "../../typescript/index.ts";
import {
	Browser,
	createTestDatabase,
	newAuthenticator,
	type TestDatabase,
} from "../helpers.ts";

const PASSWORD = "correct horse battery";
let database: TestDatabase;
let auth: ReturnType<typeof newAuthenticator>;
let rosaId: string;

before(async () => {
	database = await createTestDatabase();
	auth = newAuthenticator(database);
	({ userId: rosaId } = await auth.createUser({
		email: "rosa@example.com",
		name: "Rosa",
		password: PASSWORD,
	}));
});
after(() => database.close());

const count = async (table: string) =>
	(await database.admin.query(`SELECT count(*)::int AS n FROM auth.${table}`))
		.rows[0].n as number;

const denied = (query: string) =>
	assert.rejects(database.reader.query(query), { code: "42501" }, query);

test("[AUTH-R001] a request with a live session resolves to its user", async () => {
	const browser = new Browser(auth);
	await browser.signIn("rosa@example.com", PASSWORD);
	assert.deepEqual(await browser.whoAmI(), {
		userId: rosaId,
		email: "rosa@example.com",
		name: "Rosa",
	});
});

test("[AUTH-R001] a request with no session resolves to nobody", async () => {
	assert.equal(await new Browser(auth).whoAmI(), null);
});

test("[AUTH-R001] a session with a forged signature resolves to nobody", async () => {
	const browser = new Browser(auth);
	await browser.signIn("rosa@example.com", PASSWORD);
	// The cookie is <token>.<signature>: keep the real token, forge the rest.
	browser.cookie = browser.cookie.replace(/\.[^.;]+(;|$)/, ".Zm9yZ2Vk$1");
	assert.equal(await browser.whoAmI(), null);
	browser.cookie = "better-auth.session_token=%00%ff.not-a-cookie";
	assert.equal(await browser.whoAmI(), null);
});

test("[AUTH-R001] a session past its expiry resolves to nobody", async () => {
	const browser = new Browser(auth);
	await browser.signIn("rosa@example.com", PASSWORD);
	assert.notEqual(await browser.whoAmI(), null);
	await database.admin.query(
		"UPDATE auth.sessions SET expires_at = now() - interval '1 second'",
	);
	assert.equal(await browser.whoAmI(), null);
});

test("[AUTH-R002] a user signs in with their email, in any case, and their password", async () => {
	const browser = new Browser(auth);
	const response = await browser.signIn("Rosa@Example.COM", PASSWORD);
	assert.equal(response.status, 200);
	assert.equal((await browser.whoAmI())?.userId, rosaId);
});

test("[AUTH-R003] a wrong password and an unknown email are refused alike", async () => {
	const sessions = await count("sessions");
	const wrong = new Browser(auth);
	const wrongPassword = await wrong.signIn("rosa@example.com", `${PASSWORD}!`);
	const unknown = new Browser(auth);
	const unknownEmail = await unknown.signIn("nobody@example.com", PASSWORD);

	assert.equal(wrongPassword.status, 401);
	assert.equal(unknownEmail.status, wrongPassword.status);
	assert.equal(await unknownEmail.text(), await wrongPassword.text());
	assert.equal(await wrong.whoAmI(), null);
	assert.equal(await unknown.whoAmI(), null);
	assert.equal(await count("sessions"), sessions);
});

test("[AUTH-R004] signing out ends the session", async () => {
	const browser = new Browser(auth);
	await browser.signIn("rosa@example.com", PASSWORD);
	const stolen = browser.cookie;
	assert.equal((await browser.post("/sign-out")).status, 200);
	assert.equal(await browser.whoAmI(), null);
	// The session is gone on the server, not just from this browser.
	browser.cookie = stolen;
	assert.equal(await browser.whoAmI(), null);
});

const SIGN_UP = { email: "new@example.com", name: "New", password: PASSWORD };

test("[AUTH-R005] sign-up is refused unless the app opens it", async () => {
	const users = await count("users");
	const response = await new Browser(auth).post("/sign-up/email", SIGN_UP);
	assert.equal(response.status, 404);
	assert.equal(await count("users"), users);
});

test("[AUTH-R005] sign-up creates the user when the app opens it", async () => {
	const open = new Browser(newAuthenticator(database, { signUp: "open" }));
	const response = await open.post("/sign-up/email", SIGN_UP);
	assert.equal(response.status, 200);
	assert.equal((await open.whoAmI())?.email, "new@example.com");
});

test("[AUTH-R006] an added user can sign in", async () => {
	const { userId } = await auth.createUser({
		email: "Tariq@example.com",
		name: "Tariq",
		password: PASSWORD,
	});
	const browser = new Browser(auth);
	await browser.signIn("tariq@example.com", PASSWORD);
	assert.deepEqual(await browser.whoAmI(), {
		userId,
		email: "tariq@example.com",
		name: "Tariq",
	});
});

test("[AUTH-R006] adding a user with a taken email is refused and changes nothing", async () => {
	const before = [await count("users"), await count("accounts")];
	await assert.rejects(
		auth.createUser({
			email: "ROSA@example.com",
			name: "Impostor",
			password: "another long password",
		}),
		(error) => error instanceof AuthError && error.code === "email_taken",
	);
	assert.deepEqual([await count("users"), await count("accounts")], before);
	assert.equal(
		(await new Browser(auth).signIn("rosa@example.com", PASSWORD)).status,
		200,
	);
});

test("[AUTH-R007] a password shorter than 12 characters is refused", async () => {
	const users = await count("users");
	const short = "elevenchars";
	assert.equal(short.length, 11);
	await assert.rejects(
		auth.createUser({ email: "short@example.com", name: "S", password: short }),
		(error) => error instanceof AuthError && error.code === "invalid_user",
	);
	const open = new Browser(newAuthenticator(database, { signUp: "open" }));
	const response = await open.post("/sign-up/email", {
		email: "short@example.com",
		name: "S",
		password: short,
	});
	assert.equal(response.status, 400);
	assert.equal(await count("users"), users);
});

test("[AUTH-R008] a password is stored only as a salted hash", async () => {
	const password = "the same password twice";
	for (const name of ["twin-a", "twin-b"]) {
		await auth.createUser({ email: `${name}@example.com`, name, password });
	}
	await new Browser(auth).signIn("twin-a@example.com", password);

	const { rows: columns } = await database.admin.query(
		`SELECT table_name, column_name FROM information_schema.columns
		 WHERE table_schema = 'auth'`,
	);
	assert.ok(columns.length > 0);
	for (const { table_name, column_name } of columns) {
		const { rows } = await database.admin.query(
			`SELECT 1 FROM auth."${table_name}"
			 WHERE "${column_name}"::text LIKE '%' || $1 || '%'`,
			[password],
		);
		assert.equal(rows.length, 0, `${table_name}.${column_name}`);
	}

	const { rows: hashes } = await database.admin.query(
		`SELECT a.password FROM auth.accounts a JOIN auth.users u ON u.id = a.user_id
		 WHERE u.email LIKE 'twin-%'`,
	);
	assert.equal(hashes.length, 2);
	assert.ok(hashes[0].password.length >= 64);
	assert.notEqual(hashes[0].password, hashes[1].password);
});

test("[AUTH-R009] an app's role can read who the users are", async () => {
	const { rows } = await database.reader.query(
		"SELECT id, name, email FROM auth.users WHERE id = $1",
		[rosaId],
	);
	assert.deepEqual(rows, [
		{ id: rosaId, name: "Rosa", email: "rosa@example.com" },
	]);
});

test("[AUTH-R009] an app's role cannot read credentials or change anything", async () => {
	await new Browser(auth).signIn("rosa@example.com", PASSWORD);
	assert.ok((await count("sessions")) > 0);
	await denied("SELECT * FROM auth.accounts");
	await denied("SELECT password FROM auth.accounts");
	await denied("SELECT token FROM auth.sessions");
	await denied("SELECT * FROM auth.verifications");
	await denied("UPDATE auth.users SET name = 'x'");
	await denied("INSERT INTO auth.users (name, email) VALUES ('x', 'x@x')");
	await denied("DELETE FROM auth.users");
	await denied("DELETE FROM auth.sessions");
});

test("[AUTH-R010] the built-in authenticator refuses to start with a weak secret", () => {
	const weak = (secret: unknown) =>
		assert.throws(
			() =>
				createBuiltinAuthenticator({
					...database.options,
					secret: secret as string,
				}),
			(error) =>
				error instanceof AuthError &&
				error.code === "invalid_config" &&
				/secret/.test(error.message),
		);
	weak(undefined);
	weak("");
	weak("x".repeat(31));
	createBuiltinAuthenticator({ ...database.options, secret: "x".repeat(32) });
});
