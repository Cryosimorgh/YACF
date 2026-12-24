import { describe, expect, it } from "vitest";
import { isSameRepoStatus, parseGitHubRepoFullName } from "./repo-status";

describe("isSameRepoStatus", () => {
	it("treats identical statuses as equal", () => {
		expect(
			isSameRepoStatus(
				{ branch: "main", diffStats: { files: 1, additions: 2, deletions: 3 } },
				{ branch: "main", diffStats: { files: 1, additions: 2, deletions: 3 } },
			),
		).toBe(true);
		expect(
			isSameRepoStatus(
				{ branch: null, diffStats: null },
				{ branch: null, diffStats: null },
			),
		).toBe(true);
	});

	it("detects branch and diff changes", () => {
		expect(
			isSameRepoStatus(
				{ branch: "main", diffStats: null },
				{ branch: "feature", diffStats: null },
			),
		).toBe(false);
		expect(
			isSameRepoStatus(
				{ branch: "main", diffStats: null },
				{ branch: "main", diffStats: { files: 1, additions: 0, deletions: 0 } },
			),
		).toBe(false);
		expect(
			isSameRepoStatus(
				{ branch: "main", diffStats: { files: 1, additions: 2, deletions: 3 } },
				{ branch: "main", diffStats: { files: 1, additions: 2, deletions: 4 } },
			),
		).toBe(false);
	});
});

describe("parseGitHubRepoFullName", () => {
	it.each([
		["https://github.com/rimeforge/rimeforge.git", "rimeforge/rimeforge"],
		["https://github.com/Rimeforge/Rimeforge", "rimeforge/rimeforge"],
		["git@github.com:rimeforge/rimeforge.git", "rimeforge/rimeforge"],
		["ssh://git@github.com/rimeforge/rimeforge-docs/", "rimeforge/rimeforge-docs"],
		["https://x-access-token:secret@github.com/rimeforge/rimeforge.git", "rimeforge/rimeforge"],
	])("reads %s", (remote, expected) => {
		expect(parseGitHubRepoFullName(remote)).toBe(expected);
	});

	it.each([
		undefined,
		"",
		"https://gitlab.com/rimeforge/rimeforge.git",
	])("ignores %s", (remote) => {
		expect(parseGitHubRepoFullName(remote)).toBeUndefined();
	});
});
