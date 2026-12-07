/**
 * Keep LD_PRELOAD out of the processes Pi spawns.
 *
 * A wrapper that exports LD_PRELOAD to give Pi a faster allocator hands the same
 * variable to every child: bash, git, language servers, subagents. Those children
 * never asked for it, and for them it is worse than useless. A binary linked
 * against a differently prefixed jemalloc fails to resolve its own symbols
 * (`undefined symbol: _rjem_malloc` in difftastic), and a runtime that manages its
 * own heap can die outright. Deleting the variable at startup is enough: Pi was
 * already loaded with the preload, and everything it spawns afterwards starts with
 * a clean environment.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Variables that only mean something to the process that was started with them. */
export const SCRUBBED = ["LD_PRELOAD"] as const;

/** Delete `SCRUBBED` from `env`; returns the names that were present. */
export function scrub(env: NodeJS.ProcessEnv = process.env): string[] {
	const removed: string[] = [];
	for (const name of SCRUBBED) {
		if (env[name] === undefined) continue;
		delete env[name];
		removed.push(name);
	}
	return removed;
}

export default function (pi: ExtensionAPI) {
	const removed = scrub();
	if (removed.length === 0) return;

	// Once per process: later sessions (new, resume, fork) keep the same environment.
	let announced = false;
	pi.on("session_start", async (_event, ctx) => {
		if (announced) return;
		announced = true;
		ctx.ui.notify(
			`no-preload-leak: dropped ${removed.join(", ")} from the environment spawned tools inherit`,
			"info",
		);
	});
}