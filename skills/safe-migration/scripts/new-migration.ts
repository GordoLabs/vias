// Creates an empty, timestamped SQL migration with the up and down sections dbmate reads.
// Usage, from the repository root: node skills/safe-migration/scripts/new-migration.ts <name>
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const name = process.argv[2];
if (!name || !/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(name)) {
	console.error("usage: new-migration.ts <name>, such as create_issues");
	process.exit(2);
}

const dir = join(process.cwd(), "migrations");
if (!existsSync(dir)) {
	console.error("no migrations/ directory here: run from the repository root");
	process.exit(1);
}

// The version is the UTC time to the second. dbmate applies files in version order.
const version = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
let latest = "";
for (const file of readdirSync(dir)) {
	const match = /^(\d+)_(.+)\.sql$/.exec(file);
	if (!match) continue;
	if (match[2] === name) {
		console.error(`migrations/${file} already uses the name ${name}`);
		process.exit(1);
	}
	if (match[1] > latest) latest = match[1];
}
if (version <= latest) {
	console.error(
		`a migration with version ${latest} exists, which is not before ${version}: wait a second and retry`,
	);
	process.exit(1);
}

const file = `${version}_${name}.sql`;
writeFileSync(join(dir, file), "-- migrate:up\n\n\n-- migrate:down\n\n", {
	flag: "wx",
});
console.log(`migrations/${file}`);
