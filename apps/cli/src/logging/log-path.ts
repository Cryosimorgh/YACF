// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { join } from "node:path";
import { resolveRimeforgeDataDir } from "@rimeforge/core";
import { getCliBuildInfo } from "../utils/common";

/**
 * The CLI log file: `RIMEFORGE_LOG_PATH` when set, otherwise
 * `<data dir>/logs/<cli name>.log`. The CLI logger writes here by default and
 * `rimeforge doctor` reads here, so both resolve the path through this function.
 */
export function resolveCliLogPath(): string {
	return (
		process.env.RIMEFORGE_LOG_PATH?.trim() ||
		join(resolveRimeforgeDataDir(), "logs", `${getCliBuildInfo().name}.log`)
	);
}
