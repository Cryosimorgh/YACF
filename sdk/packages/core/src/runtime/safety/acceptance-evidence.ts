// Runtime evidence gate for explicitly approved, per-draft acceptance criteria.
// This checks provenance, freshness and report coverage, not semantic test adequacy.
const marker = /^\[RimeForge AC v1: (basic|thorough|adversarial)\]\s*\n([\s\S]*?)^\[End RimeForge AC\]\s*$/m
const criterion = /^AC-(\d{2}):/gm
const editTool = /^(?:edit_file|apply_patch|write_file|write_to_file|replace_in_file|delete_file|create_file|move_file|rename_file)$/
const shellTool = /^(?:run_commands|execute_command|bash|shell)$/
const detached = /partial output|still (?:starting|running)|no exit code|completion (?:was )?not observed|unobserved completion|command (?:was )?detached|no tests (?:found|collected|to run)|\b0 tests? (?:run|passed|collected)\b|\ball tests (?:were )?skipped\b/i
// Only an actual test/verification invocation counts; builds and echo do not.
const check = /^(?:go\s+test\b|cargo\s+test\b|(?:bun|npm|pnpm|yarn)\s+(?:run\s+)?(?:test|e2e)(?::[\w:-]+)?\b|(?:npx|bunx|pnpm\s+exec)\s+(?:vitest|jest|playwright\s+test)\b|(?:vitest|jest|pytest|ctest)(?:\s|$)|python(?:3)?\s+-m\s+(?:pytest|unittest)\b|node\s+--test\b|dotnet\s+test\b|(?:\.\/)?gradlew?(?:\.bat)?\s+(?:[^\n]*\s)?(?:test|check|connected\w+|:\S+:test\S*)\b|mvn\s+(?:test|verify)\b|make\s+(?:test|check)\b)/i
const readOnly = /^(?:git\s+(?:status|diff|log|show|rev-parse)\b|(?:rg|grep|cat|head|tail|ls|pwd|find|wc|sed\s+-n)\b)/i
const simpleCommand = (query: string) => !/[;&|>\n\r]|(?:\$\(|`)/.test(query)
const normalized = (query: string) => query.trim().replace(/\s+/g, " ")
const validCheck = (query: string) => simpleCommand(query) && check.test(query.trim())

export class AcceptanceEvidence {
	private readonly ids: string[]
	private readonly observed = new Set<string>()
	private generation = 0
	private readonly commandGeneration = new Map<string, number>()

	private constructor(ids: string[]) { this.ids = ids }

	/** Public accessor for the acceptance criterion IDs (e.g. ["AC-01", "AC-02"]). */
	getCriterionIds(): readonly string[] {
		return this.ids;
	}

	static fromDraft(draft: string | undefined): AcceptanceEvidence | undefined {
		const body = draft && marker.exec(draft)?.[2]
		if (!body) return undefined
		const ids = [...new Set(Array.from(body.matchAll(criterion), match => "AC-" + match[1]))]
		return ids.length && ids.length <= 12 ? new AcceptanceEvidence(ids) : undefined
	}

	private invalidate() {
		this.generation++
		this.observed.clear()
	}

	beforeTool(name: string, callId: string) {
		if (editTool.test(name)) this.invalidate()
		if (shellTool.test(name)) this.commandGeneration.set(callId, this.generation)
	}

	afterTool(name: string, callId: string, result: { output: unknown; isError?: boolean }) {
		if (editTool.test(name)) this.invalidate()
		if (!shellTool.test(name)) return
		const start = this.commandGeneration.get(callId)
		this.commandGeneration.delete(callId)
		const rows = Array.isArray(result.output) ? result.output : []
		const queries = rows.flatMap(row => row && typeof row === "object" && typeof row.query === "string" ? [row.query] : [])
		// Unknown shell operations may change implementation or test files.
		// A mixed batch cannot establish ordering between writes and tests.
		if (!queries.length || queries.some(query => !validCheck(query) && !(simpleCommand(query) && readOnly.test(query.trim())))) {
			this.invalidate()
			return
		}
		if (result.isError || start !== this.generation) return
		for (const row of rows) {
			if (!row || typeof row !== "object" || typeof row.query !== "string" || !validCheck(row.query)) continue
			const query = normalized(row.query)
			if (row.success === true && !row.error && typeof row.result === "string" && !detached.test(row.result)) this.observed.add(query)
			else this.observed.delete(query)
		}
	}

	guard(report: string): string | undefined {
		const rows = new Map<string, { verdict: string; evidence: string }>()
		for (const line of report.split(/\r?\n/)) {
			const m = /^\s*(?:[-*]\s+)?(AC-\d{2}):\s*(PASS|FAIL|UNVERIFIED)\b\s*[-—:]\s*(.+)$/i.exec(line)
			if (m) rows.set(m[1].toUpperCase(), { verdict: m[2].toUpperCase(), evidence: m[3].trim() })
		}
		const missing = this.ids.filter(id => !rows.get(id)?.evidence)
		const unsupported = this.ids.filter(id => {
			const row = rows.get(id)
			return row?.verdict === "PASS" && ![...this.observed].some(query => normalized(row.evidence).includes(query))
		})
		if (!missing.length && !unsupported.length) return undefined
		const evidence = [...this.observed].slice(-10).map(query => "- " + query).join("\n")
		return "[SYSTEM] Acceptance verification is not complete. " +
			(missing.length ? "Missing verdict/evidence: " + missing.join(", ") + ". " : "") +
			(unsupported.length ? "Unsupported PASS (no matching successful, fresh test command): " + unsupported.join(", ") + ". " : "") +
			"Run real relevant checks after the final edit, or report FAIL/UNVERIFIED with the actual failure or blocker. " +
			"Provide each criterion on its own line exactly as AC-01: PASS — exact observed command and result, AC-01: FAIL — reason, or AC-01: UNVERIFIED — reason. " +
			"Successful test commands observed since the last edit:\n" + (evidence || "(none)")
	}
}
