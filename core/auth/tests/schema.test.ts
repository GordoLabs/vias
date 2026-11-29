import assert from "node:assert/strict";
import { test } from "node:test";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";
import { libraryOptions } from "../typescript/internal/builtin.ts";
import { createTestDatabase } from "./helpers.ts";

test("the auth migration is the schema the library expects", async () => {
	const database = await createTestDatabase();
	// The library looks for its tables in the connection's current schema.
	const pool = new pg.Pool({
		...database.admin.options,
		options: "-c search_path=auth",
	});
	try {
		// It compares its models with the tables that exist. Anything it would
		// create or add is something the SQL migration is missing.
		const { toBeCreated, toBeAdded } = await getMigrations(
			libraryOptions({ ...database.options, pool }),
		);
		assert.deepEqual(
			toBeCreated.map((table) => table.table),
			[],
		);
		assert.deepEqual(
			toBeAdded.map((table) => table.table),
			[],
		);
	} finally {
		await pool.end();
		await database.close();
	}
});
