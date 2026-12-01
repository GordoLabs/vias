// Lists every requirement in an app that overrides a Core or pack requirement, and says
// whether the target reads differently at the platform tag being upgraded to.
// Usage, from the app's repository root, before changing the tag in platform.json:
//   node skills/upgrade-core/scripts/overrides.ts <new-tag>
// The pinned platform is read from .platform/, and <new-tag> is fetched into it.
// Exit code 0: nothing to review. 1: at least one override needs review. 2: usage mistake.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { allRequirements, loadRepo } from "../../../checks/lib/load.ts";
import { isDir, PLATFORM_DIR } from "../../../checks/lib/repo.ts";
import { fingerprint, parseSpec, splitList } from "../../../checks/lib/spec.ts";

const ref = process.argv[2];
const fail = (message: string): never => {
	console.error(message);
	process.exit(2);
};
if (!ref) fail("usage: overrides.ts <new-tag>");

const root = process.cwd();
const app = loadRepo(root).specs.find((spec) => spec.module.tier === "app");
if (!app) fail("run this from an app's repository root (one with a SPEC.md)");
const platformRoot = join(root, PLATFORM_DIR);
if (!isDir(platformRoot)) {
	fail(`${PLATFORM_DIR}/ is missing: run scripts/sync-platform.sh first`);
}

const git = (args: string[]): string | undefined => {
	try {
		return execFileSync("git", ["-C", platformRoot, ...args], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return undefined;
	}
};
const known = () =>
	git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]) !== undefined;
if (!known()) {
	git([
		"fetch",
		"--quiet",
		"--depth",
		"1",
		"origin",
		`refs/tags/${ref}:refs/tags/${ref}`,
	]);
}
if (!known()) fail(`${ref} is not a tag of the platform repository`);

const pinned = allRequirements(loadRepo(platformRoot));
let review = 0;
let count = 0;
for (const req of app?.parsed?.requirements ?? []) {
	for (const id of splitList(req.fields.Overrides)) {
		count++;
		const target = pinned.find((located) => located.req.id === id);
		let verdict = `unchanged at ${ref}`;
		if (!target) {
			verdict = "target does not exist in the pinned platform";
		} else if (target.req.fields.Overridable !== "yes") {
			verdict = `target in ${target.spec.file} is not marked Overridable: yes`;
		} else {
			const text = git(["show", `${ref}:${target.spec.file}`]);
			const there = text
				? parseSpec(text, target.spec.file).requirements.find(
						(r) => r.id === id,
					)
				: undefined;
			if (!there) verdict = `target removed at ${ref}`;
			else if (fingerprint(there) !== fingerprint(target.req)) {
				verdict = `target changed at ${ref}: review ${target.spec.file}`;
			}
		}
		if (!verdict.startsWith("unchanged")) review++;
		console.log(`${req.id} overrides ${id}: ${verdict}`);
	}
}
if (count === 0) console.log("this app overrides no requirement");
process.exit(review > 0 ? 1 : 0);
