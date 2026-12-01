import assert from "node:assert/strict";
import { test } from "node:test";
import {
	makeRepo,
	minimal,
	persona,
	requirement,
	rules,
	spec,
} from "../helpers.ts";
import { checkSpec } from "../vias.ts";

test("[CHECKS-R001] a well-formed spec passes and a malformed one is rejected", () => {
	assert.deepEqual(checkSpec(makeRepo(minimal)), []);

	const missingSpec = makeRepo({
		...minimal,
		"core/data/AGENTS.md": "# Data\n",
	});
	assert.deepEqual(rules(checkSpec(missingSpec)), ["S1"]);

	const noPrefix = makeRepo({ ...minimal, "core/auth/SPEC.md": "# Spec\n" });
	assert.deepEqual(rules(checkSpec(noPrefix)), ["S1"]);

	for (const field of ["Persona", "Outcome", "Kind", "Status"]) {
		const broken = makeRepo({
			...minimal,
			"core/auth/SPEC.md": spec(
				"AUTH",
				requirement("AUTH-R001", { [field]: "" }),
			),
		});
		assert.deepEqual(rules(checkSpec(broken)), ["S1"], `missing ${field}`);
	}

	const noStatement = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec("AUTH", requirement("AUTH-R001", {}, "")),
	});
	assert.deepEqual(rules(checkSpec(noStatement)), ["S1"]);

	const badHeading = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001"),
			"### Not a requirement\n",
		),
	});
	assert.deepEqual(rules(checkSpec(badHeading)), ["S1"]);

	const typoField = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Personas: "USER" }),
		),
	});
	assert.deepEqual(rules(checkSpec(typoField)), ["S1"]);
});

test("[CHECKS-R002] requirement IDs are unique, use the module prefix and are never reused", () => {
	const duplicate = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001"),
			requirement("AUTH-R001"),
		),
	});
	assert.deepEqual(rules(checkSpec(duplicate)), ["S2"]);

	const wrongPrefix = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec("AUTH", requirement("DATA-R001")),
	});
	assert.deepEqual(rules(checkSpec(wrongPrefix)), ["S2"]);

	const sharedPrefix = makeRepo({
		...minimal,
		"core/data/SPEC.md": spec("AUTH", requirement("AUTH-R002")),
	});
	assert.deepEqual(rules(checkSpec(sharedPrefix)), ["S2"]);

	const retired = makeRepo({
		...minimal,
		"spec/retired-ids.txt": "# retired\nAUTH-R001\n",
	});
	assert.deepEqual(rules(checkSpec(retired)), ["S2"]);
});

test("[CHECKS-R003] a decision link must point at a decision record that exists", () => {
	const files = {
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Why: "ADR-0007" }),
		),
	};
	assert.deepEqual(rules(checkSpec(makeRepo(files))), ["S3"]);

	const withRecord = makeRepo({
		...files,
		"docs/adr/0007-one-assignee.md": "# ADR-0007\n",
	});
	assert.deepEqual(checkSpec(withRecord), []);

	const notAnId = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Why: "because" }),
		),
	});
	assert.deepEqual(rules(checkSpec(notAnId)), ["S3"]);
});

test("[CHECKS-R004] a performance requirement must state a budget that parses", () => {
	const performance = (budget: string) =>
		makeRepo({
			...minimal,
			"core/auth/SPEC.md": spec(
				"AUTH",
				requirement("AUTH-R001", { Kind: "performance", Budget: budget }, ""),
			),
		});
	assert.deepEqual(
		checkSpec(
			performance(
				"p95 response under 300 ms, 50 concurrent users, reference dataset",
			),
		),
		[],
	);
	assert.deepEqual(rules(checkSpec(performance(""))), ["P5"]);
	assert.deepEqual(rules(checkSpec(performance("fast"))), ["P5"]);
	assert.deepEqual(rules(checkSpec(performance("p95 response under 300 ms"))), [
		"P5",
	]);
});

test("[CHECKS-R005] a persona file that does not parse is rejected", () => {
	const noConfidence = makeRepo({
		...minimal,
		"personas/USER.md":
			"---\nid: USER\nname: User\n---\n**Who:** x\n**Wants:** y\n",
	});
	assert.deepEqual(rules(checkSpec(noConfidence)), ["U1"]);

	const noWants = makeRepo({
		...minimal,
		"personas/USER.md":
			"---\nid: USER\nname: User\nconfidence: observed\n---\n**Who:** x\n",
	});
	assert.deepEqual(rules(checkSpec(noWants)), ["U1"]);

	const duplicate = makeRepo({
		...minimal,
		"packs/ops/SPEC.md": spec("OPS"),
		"packs/ops/personas/USER.md": persona("USER"),
	});
	assert.deepEqual(rules(checkSpec(duplicate)), ["U1"]);
});

test("[CHECKS-R006] an active requirement must name a persona from its own tier or below", () => {
	const unknown = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Persona: "USER, GHOST" }),
		),
	});
	assert.deepEqual(rules(checkSpec(unknown)), ["U2"]);

	const proposed = makeRepo({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Persona: "GHOST", Status: "proposed" }),
		),
	});
	assert.deepEqual(checkSpec(proposed), []);

	const tiers = {
		...minimal,
		"packs/ops/SPEC.md": spec(
			"OPS",
			requirement("OPS-R001", { Persona: "DISPATCHER" }),
		),
		"packs/ops/personas/DISPATCHER.md": persona("DISPATCHER"),
		"tenants/acme/SPEC.md": spec(
			"ACME",
			requirement("ACME-R001", { Persona: "DISPATCHER, BUYER" }),
		),
		"tenants/acme/personas/BUYER.md": persona("BUYER"),
	};
	assert.deepEqual(checkSpec(makeRepo(tiers)), []);

	const coreUsesPack = makeRepo({
		...tiers,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Persona: "DISPATCHER" }),
		),
	});
	assert.deepEqual(rules(checkSpec(coreUsesPack)), ["U2"]);

	const otherTenant = makeRepo({
		...tiers,
		"tenants/zeta/SPEC.md": spec(
			"ZETA",
			requirement("ZETA-R001", { Persona: "BUYER" }),
		),
	});
	assert.deepEqual(rules(checkSpec(otherTenant)), ["U2"]);
});

test("[CHECKS-R022] an app's own repository is checked as one module", () => {
	const app = {
		"SPEC.md": `---\nmodule: tracker\nprefix: TRACKER\n---\n# Spec\n\n## Section\n\n${requirement("TRACKER-R001", { Persona: "USER, DISPATCHER, REPORTER", Why: "ADR-0001, ADR-0007" })}`,
		"personas/REPORTER.md": persona("REPORTER"),
		"docs/adr/0001-own-decision.md": "# ADR-0001\n",
		".platform/personas/USER.md": persona("USER"),
		".platform/packs/ops/personas/DISPATCHER.md": persona("DISPATCHER"),
		".platform/docs/adr/0007-platform-decision.md": "# ADR-0007\n",
		".platform/core/auth/SPEC.md": "not a spec, and not checked",
	};
	// The pinned checkout's broken SPEC.md is not reported: the root is the one module.
	assert.deepEqual(checkSpec(makeRepo(app)), []);
	const broken = makeRepo({
		...app,
		"SPEC.md": app["SPEC.md"].replace("behavior", "behaviour"),
	});
	assert.deepEqual(
		checkSpec(broken).map((finding) => [finding.rule, finding.file]),
		[["S1", "SPEC.md"]],
	);

	const noPlatform = makeRepo({
		"SPEC.md": app["SPEC.md"],
		"personas/REPORTER.md": app["personas/REPORTER.md"],
		"docs/adr/0001-own-decision.md": "# ADR-0001\n",
	});
	assert.deepEqual(
		rules(checkSpec(noPlatform)),
		["S3", "U2", "U2"],
		"without the platform checkout its personas and records are unknown",
	);
});
