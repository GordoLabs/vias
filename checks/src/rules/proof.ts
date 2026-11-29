import { parseJUnit, type TestCase } from "../junit.ts";
import { allRequirements, type Repo } from "../load.ts";
import { type Finding, read, walk } from "../repo.ts";

function isGolden(test: TestCase): boolean {
	const classPath = (test.classname ?? "").replaceAll(".", "/");
	const filePath = (test.file ?? "").replaceAll("\\", "/");
	return (
		filePath.includes("tests/golden") || classPath.includes("tests/golden")
	);
}

/**
 * Rules P1 to P3: every active requirement is proven by a test that ran and
 * passed, and every requirement tag and golden test points at a requirement.
 * Reads JUnit XML reports, so it only counts tests that actually ran.
 */
export function checkProof(repo: Repo, reportsDir: string): Finding[] {
	const findings: Finding[] = [];
	const reports = walk(repo.root, reportsDir).filter((file) =>
		file.endsWith(".xml"),
	);
	const requirements = allRequirements(repo);

	if (reports.length === 0) {
		if (requirements.some(({ req }) => req.fields.Status === "active")) {
			findings.push({
				rule: "P1",
				level: "error",
				message: `no JUnit reports found under ${reportsDir}; run the tests first`,
			});
		}
		return findings;
	}

	const tests = reports.flatMap((report) =>
		parseJUnit(read(repo.root, report) ?? "", report),
	);
	const known = new Set(requirements.map(({ req }) => req.id));

	for (const { req, spec } of requirements) {
		if (req.fields.Status !== "active") continue;
		const tagged = tests.filter((test) => test.tags.includes(req.id));
		if (tagged.some((test) => test.status === "passed")) continue;
		findings.push({
			rule: "P1",
			level: "error",
			message:
				tagged.length === 0
					? `no test is tagged [${req.id}]`
					: `${tagged.length} test(s) tagged [${req.id}], but none ran and passed`,
			file: spec.file,
			line: req.line,
			requirement: req.id,
		});
	}

	for (const test of tests) {
		for (const tag of test.tags) {
			if (known.has(tag)) continue;
			findings.push({
				rule: "P2",
				level: "error",
				message: `test "${test.name}" is tagged with a requirement that does not exist`,
				file: test.file ?? test.report,
				requirement: tag,
			});
		}
		if (isGolden(test) && test.tags.length === 0) {
			findings.push({
				rule: "P3",
				level: "error",
				message: `golden test "${test.name}" carries no requirement tag`,
				file: test.file ?? test.report,
			});
		}
	}
	return findings;
}
