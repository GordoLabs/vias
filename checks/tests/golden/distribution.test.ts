import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { makeGitRoot, makeRoot, requirement } from "../helpers.ts";
import { build, crate, vias } from "../vias.ts";

const scripts = join(crate, "bin");
const windows = process.platform === "win32";
const target = `${process.arch === "arm64" ? "aarch64" : "x86_64"}-${
	windows
		? "pc-windows-msvc"
		: process.platform === "darwin"
			? "apple-darwin"
			: "unknown-linux-musl"
}`;

function sha256(file: string): string {
	return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** A release laid out as agent-release.yml publishes one: an archive per build and SHA256SUMS. */
function makeRelease(tag: string): string {
	build();
	const releases = makeRoot({});
	const name = `vias-${tag}-${target}`;
	const staging = join(releases, "staging", name);
	mkdirSync(staging, { recursive: true });
	copyFileSync(vias, join(staging, `vias${windows ? ".exe" : ""}`));
	mkdirSync(join(releases, tag));
	const archive = join(releases, tag, `${name}.${windows ? "zip" : "tar.gz"}`);
	if (windows) {
		execFileSync("powershell.exe", [
			"-NoProfile",
			"-Command",
			`Compress-Archive -Path '${staging}' -DestinationPath '${archive}'`,
		]);
	} else {
		execFileSync("tar", [
			"-czf",
			archive,
			"-C",
			join(releases, "staging"),
			name,
		]);
	}
	const other = `vias-${tag}-riscv64-unknown-linux-musl.tar.gz`;
	writeFileSync(
		join(releases, tag, "SHA256SUMS"),
		`${sha256(archive)}  ${name}.${windows ? "zip" : "tar.gz"}\n${"0".repeat(64)}  ${other}\n`,
	);
	return pathToFileURL(releases).href;
}

function sh(
	script: string,
	args: string[],
	cwd: string,
	env: Record<string, string>,
) {
	const result = spawnSync("sh", [join(scripts, script), ...args], {
		cwd,
		encoding: "utf8",
		env: { ...process.env, VIAS_BIN: "", ...env },
	});
	return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

test("[CHECKS-R023] an app runs the checks from the released binary it pins, and nothing else", () => {
	const releases = makeRelease("v9.9.9");
	const app = makeGitRoot({
		"SPEC.md": `---\nmodule: tracker\nprefix: TRACK\n---\n# Spec\n\n## Issues\n\n${requirement("TRACK-R001", { Status: "proposed" })}`,
	});
	const env = {
		VIAS_RELEASES: releases,
		VIAS_CACHE: resolve(makeRoot({}), "cache"),
	};

	const pinned = sh("pin-vias", ["v9.9.9"], app, env);
	assert.equal(pinned.code, 0, pinned.stderr);
	const lock = readFileSync(join(app, "vias.lock"), "utf8");
	assert.match(lock, /^tag v9\.9\.9$/m);
	assert.match(lock, new RegExp(`^sha256 ${target} [0-9a-f]{64}$`, "m"));
	assert.match(
		lock,
		/^sha256 riscv64-unknown-linux-musl 0{64}$/m,
		"every build in the release is pinned",
	);

	const ran = sh("vias", ["check", "spec"], app, env);
	assert.equal(ran.code, 0, `${ran.stdout}${ran.stderr}`);
	assert.match(ran.stdout, /^pass: 0 error\(s\)/m);
	assert.match(ran.stderr, /downloading vias-v9\.9\.9/);
	const cached = sh("vias", ["check", "spec"], app, env);
	assert.equal(cached.code, 0, cached.stderr);
	assert.doesNotMatch(
		cached.stderr,
		/downloading/,
		"the checked download is kept and reused",
	);

	// A download that does not match the pinned checksum is never run.
	const tampered = lock.replace(
		new RegExp(`(sha256 ${target} )[0-9a-f]{64}`),
		`$1${"f".repeat(64)}`,
	);
	writeFileSync(join(app, "vias.lock"), tampered);
	const refused = sh("vias", ["check", "spec"], app, env);
	assert.equal(refused.code, 2);
	assert.equal(refused.stdout, "");
	assert.match(refused.stderr, /Nothing was run/);

	writeFileSync(
		join(app, "vias.lock"),
		lock.replace(new RegExp(`sha256 ${target} .*\\n`), ""),
	);
	const unpinned = sh("vias", ["check", "spec"], app, env);
	assert.equal(unpinned.code, 2);
	assert.match(unpinned.stderr, new RegExp(`pins no build for ${target}`));
});

test("[CHECKS-R023] without a pin the checks are built from source, and VIAS_BIN wins over both", () => {
	const root = makeGitRoot({ "personas/USER.md": "" });
	const fromSource = sh(
		"vias",
		["check", "spec", "--format", "json"],
		root,
		{},
	);
	assert.equal(fromSource.code, 1, fromSource.stderr);
	assert.deepEqual(
		JSON.parse(fromSource.stdout).findings.map(
			(finding: { rule: string }) => finding.rule,
		),
		["U1"],
	);
	build();
	const given = sh("vias", ["version"], root, { VIAS_BIN: vias });
	assert.match(given.stdout, /^vias /);
});
