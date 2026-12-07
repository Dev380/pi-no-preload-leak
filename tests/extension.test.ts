import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import noPreloadLeak, { SCRUBBED, scrub } from "../src/index.ts";

type SessionStart = (
	event: unknown,
	ctx: { ui: { notify: (message: string, level: string) => void } },
) => Promise<void>;

interface Harness {
	pi: ExtensionAPI;
	start: () => Promise<void>;
	notices: string[];
}

function harness(): Harness {
	const notices: string[] = [];
	let handler: SessionStart | undefined;

	const pi = {
		on(event: string, callback: unknown) {
			if (event === "session_start") handler = callback as SessionStart;
			return () => {};
		},
	} as unknown as ExtensionAPI;

	return {
		pi,
		notices,
		async start() {
			await handler?.({}, { ui: { notify: (message) => notices.push(message) } });
		},
	};
}

/** A preload path that exists nowhere, so an inheriting child only warns instead of loading. */
const FAKE_PRELOAD = "/nonexistent/libjemalloc.so.2";

test("scrub removes inherited LD_PRELOAD and reports it", () => {
	const env = { LD_PRELOAD: FAKE_PRELOAD, PATH: "/bin" };

	assert.deepEqual(scrub(env), ["LD_PRELOAD"]);
	assert.equal(env.LD_PRELOAD, undefined);
	assert.equal(env.PATH, "/bin", "unrelated variables are left alone");
});

test("scrub reports nothing when LD_PRELOAD is absent", () => {
	assert.deepEqual(scrub({ PATH: "/bin" }), []);
});

test("children spawned after load do not inherit LD_PRELOAD", () => {
	process.env.LD_PRELOAD = FAKE_PRELOAD;
	try {
		noPreloadLeak(harness().pi);

		const child = spawnSync(process.execPath, ["-p", "process.env.LD_PRELOAD ?? 'clean'"], {
			encoding: "utf8",
		});

		assert.equal(child.stdout.trim(), "clean");
		assert.equal(child.status, 0);
	} finally {
		delete process.env.LD_PRELOAD;
	}
});

test("every scrubbed name is the kind a child must not inherit", () => {
	assert.deepEqual([...SCRUBBED], ["LD_PRELOAD"]);
});

test("announces once per process when it removed something", async () => {
	process.env.LD_PRELOAD = FAKE_PRELOAD;
	try {
		const { pi, start, notices } = harness();
		noPreloadLeak(pi);

		await start();
		await start();

		assert.equal(notices.length, 1);
		assert.match(notices[0] ?? "", /LD_PRELOAD/);
	} finally {
		delete process.env.LD_PRELOAD;
	}
});

test("stays silent when there is nothing to scrub", async () => {
	delete process.env.LD_PRELOAD;

	const { pi, start, notices } = harness();
	noPreloadLeak(pi);
	await start();

	assert.deepEqual(notices, []);
});