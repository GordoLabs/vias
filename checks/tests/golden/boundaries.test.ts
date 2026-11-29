import assert from "node:assert/strict";
import { test } from "node:test";
import { checkBoundaries } from "../../src/rules/boundaries.ts";
import { type Files, makeRepo, rules, spec } from "../helpers.ts";

const layout: Files = {
	"core/auth/SPEC.md": spec("AUTH"),
	"core/auth/package.json": '{ "name": "@acme/core-auth" }',
	"core/data/SPEC.md": spec("DATA"),
	"packs/ops/SPEC.md": spec("OPS"),
	"packs/ops/package.json": '{ "name": "@acme/pack-ops" }',
	"tenants/acme/SPEC.md": spec("ACME"),
	"tenants/zeta/SPEC.md": spec("ZETA"),
};

const lint = (files: Files) =>
	rules(checkBoundaries(makeRepo({ ...layout, ...files })));

test("[CHECKS-R012] a lower tier never imports a higher tier, in any language", () => {
	assert.deepEqual(
		lint({
			"core/auth/src/a.ts": 'import { x } from "../../../packs/ops/index.ts";',
		}),
		["B1"],
	);
	assert.deepEqual(
		lint({ "core/auth/src/a.ts": 'import { x } from "@acme/pack-ops";' }),
		["B1"],
	);
	assert.deepEqual(
		lint({
			"core/auth/src/a.ts": 'const x = await import("@acme/pack-ops/hooks");',
		}),
		["B1"],
	);
	assert.deepEqual(
		lint({ "core/auth/a.py": "from packs.ops.hooks import before_send\n" }),
		["B1"],
	);
	assert.deepEqual(
		lint({ "core/auth/a.py": "import os, tenants.acme.theme as theme\n" }),
		["B1"],
	);
	assert.deepEqual(
		lint({
			"core/auth/a.go":
				'package auth\n\nimport (\n\t"fmt"\n\tops "example.com/stack/packs/ops"\n)\n',
		}),
		["B1"],
	);
	assert.deepEqual(
		lint({
			"core/auth/A.java":
				"package com.acme.core.auth;\n\nimport com.acme.packs.ops.Hooks;\n",
		}),
		["B1"],
	);
	assert.deepEqual(
		lint({
			"packs/ops/src/a.ts":
				'import { t } from "../../../tenants/acme/theme.ts";',
		}),
		["B1"],
	);

	const allowed = {
		"packs/ops/src/a.ts":
			'import { signIn } from "@acme/core-auth";\nimport { z } from "zod";\n',
		"tenants/acme/a.py":
			"from packs.ops.hooks import before_send\nfrom core.auth import sign_in\n",
		"tenants/acme/A.java":
			"import com.acme.core.auth.Session;\nimport org.springframework.core.io.Resource;\n",
		"core/auth/src/b.ts":
			'import { rows } from "../../data/index.ts";\nimport { helper } from "./internal/helper.ts";\n',
	};
	assert.deepEqual(
		lint(allowed),
		[],
		"imports that point down or sideways within a tier pass",
	);
});

test("[CHECKS-R013] tenants never import each other", () => {
	assert.deepEqual(
		lint({
			"tenants/acme/src/a.ts": 'import { x } from "../../zeta/src/x.ts";',
		}),
		["B2"],
	);
	assert.deepEqual(
		lint({
			"tenants/acme/a.go":
				'package acme\n\nimport "example.com/stack/tenants/zeta/x"\n',
		}),
		["B2"],
	);
	assert.deepEqual(
		lint({ "tenants/acme/src/a.ts": 'import { x } from "./x.ts";' }),
		[],
	);
});

test("[CHECKS-R014] a module never imports another module's internal code", () => {
	assert.deepEqual(
		lint({
			"tenants/acme/src/a.ts":
				'import { k } from "@acme/core-auth/internal/keys";',
		}),
		["B3"],
	);
	assert.deepEqual(
		lint({ "packs/ops/a.py": "from core.auth.internal.keys import load\n" }),
		["B3"],
	);
	assert.deepEqual(
		lint({
			"tenants/acme/a.go":
				'package acme\n\nimport "example.com/stack/core/auth/internal/keys"\n',
		}),
		["B3"],
	);
	assert.deepEqual(
		lint({
			"tenants/acme/A.java": "import com.acme.core.auth.internal.Keys;\n",
		}),
		["B3"],
	);
	assert.deepEqual(
		lint({
			"core/data/src/a.ts":
				'import { k } from "../../auth/src/internal/keys.ts";',
		}),
		["B3"],
	);
	assert.deepEqual(
		lint({
			"core/auth/src/a.ts":
				'import { t } from "../../../tenants/acme/internal/t.ts";',
		}),
		["B1", "B3"],
		"each broken rule is reported",
	);
});
