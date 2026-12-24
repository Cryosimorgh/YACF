import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	getRimeforgeCliMigrationNotice,
	markRimeforgeCliMigrationNoticeShown,
	resolveCliNoticeStatePath,
	shouldSuppressRimeforgeCliMigrationNoticeForActiveProvider,
} from "./notice";

const tempDirs: string[] = [];

function createTempDataDir(): string {
	const dir = mkdtempSync(join(tmpdir(), "rimeforge-cli-notice-"));
	tempDirs.push(dir);
	return dir;
}

describe("migration notice", () => {
	afterEach(() => {
		for (const dir of tempDirs.splice(0)) {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("returns the notice for a fresh data dir", () => {
		const dataDir = createTempDataDir();

		expect(getRimeforgeCliMigrationNotice(dataDir)?.title).toBe("Try RimeforgePass");
	});

	it("shows when only the old Kanban notice was marked as shown", () => {
		const dataDir = createTempDataDir();
		const noticePath = resolveCliNoticeStatePath(dataDir);
		mkdirSync(dirname(noticePath), { recursive: true, mode: 0o700 });
		writeFileSync(
			noticePath,
			`${JSON.stringify(
				{ shown: { "rimeforge-cli-tui-default": true } },
				null,
				2,
			)}\n`,
			"utf8",
		);

		expect(getRimeforgeCliMigrationNotice(dataDir)?.id).toBe(
			"rimeforge-cli-rimeforge-pass-intro",
		);
	});

	it("does not show after every notice is marked as shown", () => {
		const dataDir = createTempDataDir();

		markRimeforgeCliMigrationNoticeShown(dataDir);
		markRimeforgeCliMigrationNoticeShown(dataDir, "rimeforge-cli-desktop-launch");

		expect(getRimeforgeCliMigrationNotice(dataDir)).toBeUndefined();
	});

	it("shows the desktop launch notice once the RimeforgePass intro was shown", () => {
		const dataDir = createTempDataDir();

		markRimeforgeCliMigrationNoticeShown(dataDir);

		const notice = getRimeforgeCliMigrationNotice(dataDir);
		expect(notice?.id).toBe("rimeforge-cli-desktop-launch");
		expect(notice?.url).toBe("https://rimeforge.bot/desktop");
	});

	it("shows only one notice per launch", () => {
		const dataDir = createTempDataDir();

		expect(getRimeforgeCliMigrationNotice(dataDir)?.id).toBe(
			"rimeforge-cli-rimeforge-pass-intro",
		);
	});

	it("marks the desktop launch notice as shown by id", () => {
		const dataDir = createTempDataDir();

		markRimeforgeCliMigrationNoticeShown(dataDir);
		markRimeforgeCliMigrationNoticeShown(dataDir, "rimeforge-cli-desktop-launch");

		const rawState = readFileSync(resolveCliNoticeStatePath(dataDir), "utf8");
		expect(rawState).toContain('"rimeforge-cli-rimeforge-pass-intro": true');
		expect(rawState).toContain('"rimeforge-cli-desktop-launch": true');
		expect(getRimeforgeCliMigrationNotice(dataDir)).toBeUndefined();
	});

	it("shows after the notice is marked as shown when forced", () => {
		const dataDir = createTempDataDir();

		markRimeforgeCliMigrationNoticeShown(dataDir);

		expect(
			getRimeforgeCliMigrationNotice(dataDir, {
				RIMEFORGE_FORCE_RIMEFORGE_PASS_NOTICE: "1",
			}),
		).toBeDefined();
	});

	it("does not show when disabled through the environment", () => {
		const dataDir = createTempDataDir();

		expect(
			getRimeforgeCliMigrationNotice(dataDir, {
				RIMEFORGE_DISABLE_RIMEFORGE_PASS_NOTICE: "1",
			}),
		).toBeUndefined();
	});

	it("does not show the RimeforgePass intro when RimeforgePass is already the active provider", () => {
		const dataDir = createTempDataDir();

		expect(
			getRimeforgeCliMigrationNotice(
				dataDir,
				{},
				{ activeProviderId: "rimeforge-pass" },
			)?.id,
		).toBe("rimeforge-cli-desktop-launch");
	});

	it("suppresses the active RimeforgePass provider even when the provider id has surrounding whitespace", () => {
		expect(
			shouldSuppressRimeforgeCliMigrationNoticeForActiveProvider(" rimeforge-pass "),
		).toBe(true);
	});

	it("does not suppress the active RimeforgePass provider when forced", () => {
		expect(
			shouldSuppressRimeforgeCliMigrationNoticeForActiveProvider("rimeforge-pass", {
				RIMEFORGE_FORCE_RIMEFORGE_PASS_NOTICE: "1",
			}),
		).toBe(false);
	});

	it("shows for the active RimeforgePass provider when forced", () => {
		const dataDir = createTempDataDir();

		expect(
			getRimeforgeCliMigrationNotice(
				dataDir,
				{ RIMEFORGE_FORCE_RIMEFORGE_PASS_NOTICE: "1" },
				{ activeProviderId: "rimeforge-pass" },
			),
		).toBeDefined();
	});

	it("shows when forced even if disabled through the environment", () => {
		const dataDir = createTempDataDir();

		expect(
			getRimeforgeCliMigrationNotice(dataDir, {
				RIMEFORGE_DISABLE_RIMEFORGE_PASS_NOTICE: "1",
				RIMEFORGE_FORCE_RIMEFORGE_PASS_NOTICE: "1",
			}),
		).toBeDefined();
	});

	it("marks the notice as shown", () => {
		const dataDir = createTempDataDir();

		markRimeforgeCliMigrationNoticeShown(dataDir);

		const rawState = readFileSync(resolveCliNoticeStatePath(dataDir), "utf8");
		expect(rawState).toContain("rimeforge-cli-rimeforge-pass-intro");
		expect(getRimeforgeCliMigrationNotice(dataDir)?.id).not.toBe(
			"rimeforge-cli-rimeforge-pass-intro",
		);
	});
});
