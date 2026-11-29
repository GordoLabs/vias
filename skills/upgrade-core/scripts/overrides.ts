// Lists every requirement in a tenant that overrides a Core or pack requirement,
// and says whether the target reads differently on the ref being upgraded to.
// Usage, from the repository root, before taking the upgrade in:
//   node skills/upgrade-core/scripts/overrides.ts <tenant-dir> [ref]     (ref defaults to origin/main)
// Exit code 0: nothing to review. 1: at least one override needs review. 2: usage mistake.
import { execFileSync } from "node:child_process";
import { allRequirements, loadRepo } from "../../../checks/src/load.ts";
import { fingerprint, parseSpec, splitList } from "../../../checks/src/spec.ts";

const dir = process.argv[2]?.replace(/\/+$/, "");
const ref = process.argv[3] ?? "origin/main";
const fail = (message: string): never => {
	console.error(message);
	process.exit(2);
};
if (!dir) fail("usage: overrides.ts <tenant-dir> [ref]");

const root = process.cwd();
const repo = loadRepo(root);
const tenant = repo.specs.find((s) => s.module.dir === dir);
if (tenant?.module.tier !== "tenant") fail(`${dir} is not a tenant`);

const git = (args: string[]): string | undefined => {
	try {
		return execFileSync("git", args, {
			cwd: root,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return undefined;
	}
};
if (
	git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]) === undefined
) {
	fail(`${ref} is not a commit in this repository`);
}

const here = allRequirements(repo);
let review = 0;
let count = 0;
for (const req of tenant?.parsed?.requirements ?? []) {
	for (const id of splitList(req.fields.Overrides)) {
		count++;
		const target = here.find((located) => located.req.id === id);
		let verdict = `unchanged on ${ref}`;
		if (!target) {
			verdict = "target does not exist";
		} else if (target.req.fields.Overridable !== "yes") {
			verdict = `target in ${target.spec.file} is not marked Overridable: yes`;
		} else {
			const text = git(["show", `${ref}:${target.spec.file}`]);
			const there = text
				? parseSpec(text, target.spec.file).requirements.find(
						(r) => r.id === id,
					)
				: undefined;
			if (!there) verdict = `target removed on ${ref}`;
			else if (fingerprint(there) !== fingerprint(target.req)) {
				verdict = `target changed on ${ref}: review ${target.spec.file}`;
			}
		}
		if (!verdict.startsWith("unchanged")) review++;
		console.log(`${req.id} overrides ${id}: ${verdict}`);
	}
}
if (count === 0) console.log(`${dir} overrides no requirement`);
process.exit(review > 0 ? 1 : 0);
