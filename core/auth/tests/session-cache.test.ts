import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	AuthError,
	createBuiltinAuthenticator,
	MAX_SESSION_CACHE_SECONDS,
} from "../typescript/index.ts";
import {
	Browser,
	createTestDatabase,
	newAuthenticator,
	type TestDatabase,
} from "./helpers.ts";

// The session cache, `sessionCacheSeconds`: the requirements still hold with
// it on, and its one trade-off is visible here rather than discovered.

const PASSWORD = "correct horse battery";
let database: TestDatabase;

before(async () => {
	database = await createTestDatabase();
	await newAuthenticator(database).createUser({
		email: "rosa@example.com",
		name: "Rosa",
		password: PASSWORD,
	});
});
after(() => database.close());

/** A signed-in browser whose session the authenticator already remembers. */
async function remembered(sessionCacheSeconds: number) {
	const browser = new Browser(
		newAuthenticator(database, { sessionCacheSeconds }),
	);
	await browser.signIn("rosa@example.com", PASSWORD);
	assert.equal((await browser.whoAmI())?.email, "rosa@example.com");
	return browser;
}

test("[AUTH-R004] signing out ends a session the authenticator remembers", async () => {
	const browser = await remembered(60);
	const stolen = browser.cookie;
	assert.equal((await browser.post("/sign-out")).status, 200);
	assert.equal(await browser.whoAmI(), null);
	browser.cookie = stolen;
	assert.equal(await browser.whoAmI(), null);
});

test("[AUTH-R001] a forged signature resolves to nobody while the real session is remembered", async () => {
	const browser = await remembered(60);
	browser.cookie = browser.cookie.replace(/\.[^.;]+(;|$)/, ".Zm9yZ2Vk$1");
	assert.equal(await browser.whoAmI(), null);
});

test("a remembered session outlives its row only until its entry expires", async () => {
	const browser = await remembered(1);
	await database.admin.query("DELETE FROM auth.sessions");
	// The trade-off: a session ended outside `handler` is still good...
	assert.equal((await browser.whoAmI())?.email, "rosa@example.com");
	await sleep(1100);
	// ...until the entry expires, and then it is checked again.
	assert.equal(await browser.whoAmI(), null);
});

test("each authenticator has its own cache", async () => {
	const browser = await remembered(60);
	const other = new Browser(newAuthenticator(database));
	other.cookie = browser.cookie;
	await database.admin.query("DELETE FROM auth.sessions");
	assert.equal(await other.whoAmI(), null);
});

test("sessionCacheSeconds must be a whole number from 0 to the maximum", () => {
	const refused = (seconds: unknown) =>
		assert.throws(
			() =>
				createBuiltinAuthenticator({
					...database.options,
					sessionCacheSeconds: seconds as number,
				}),
			(error) =>
				error instanceof AuthError &&
				error.code === "invalid_config" &&
				/sessionCacheSeconds/.test(error.message),
		);
	refused(-1);
	refused(1.5);
	refused(MAX_SESSION_CACHE_SECONDS + 1);
	refused(Number.NaN);
	createBuiltinAuthenticator({ ...database.options, sessionCacheSeconds: 0 });
	createBuiltinAuthenticator({
		...database.options,
		sessionCacheSeconds: MAX_SESSION_CACHE_SECONDS,
	});
});
