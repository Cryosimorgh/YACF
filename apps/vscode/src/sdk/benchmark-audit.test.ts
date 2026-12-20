// Offline audit only. No candidate code runs in the extension host.
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { FIXTURES, objective, readPatch, type Fixture } from "./clarify-benchmark"
import type { Report } from "@shared/ClarifyBenchmark"

function independent(f: Fixture, answer: string): boolean[] {
	const files = { ...f.files, ...readPatch(f, answer) }
	const r = spawnSync(
		process.execPath,
		[
			"--permission",
			"--allow-fs-read=scripts/benchmark-v8.mjs",
			"--max-old-space-size=64",
			"--experimental-vm-modules",
			"scripts/benchmark-v8.mjs",
		],
		{ input: JSON.stringify({ files, tests: f.tests }), timeout: 6000, encoding: "utf8", env: {} },
	)
	if (r.status !== 0) throw Error("V8 runner failed: " + r.stderr.slice(0, 300))
	return JSON.parse(r.stdout)
}
it("cross-checks starters and deliberate breakage against V8", async () => {
	for (const f of FIXTURES) {
		const original = JSON.stringify({ files: f.files })
		const expected = independent(f, original)
		expect(expected[0]).toBe(true)
		expect(expected.slice(1)).toContain(false)
		expect((await objective(f, original)).map((c) => c.pass)).toEqual(expected)
		const broken = JSON.stringify({
			files: Object.fromEntries(Object.keys(f.files).map((k) => [k, "throw Error('broken')"])),
		})
		expect(independent(f, broken)).toEqual(f.tests.map(() => false))
		expect((await objective(f, broken)).map((c) => c.pass)).toEqual(f.tests.map(() => false))
	}
}, 30000)

const path = process.env.RIMEFORGE_AUDIT_REPORT
it.skipIf(!path)(
	"replays reviewed saved responses across engines",
	async () => {
		const report: Report = JSON.parse(readFileSync(path!, "utf8"))
		if (report.schema === 3)
			expect(report.suiteHash).toBe(createHash("sha256").update(JSON.stringify(FIXTURES)).digest("hex"))
		let assertions = 0,
			missing = 0,
			changed = 0
		const totals: Record<string, number[]> = {}
		for (const t of report.trials) {
			const f = FIXTURES.find((x) => x.id === t.fixture)
			if (!f || !t.starter) throw Error("Unsupported fixture")
			expect(t.starter).toEqual(f.files)
			const first = t.initialAnswer ?? t.answer ?? ""
			const smoke = await objective({ ...f, tests: f.tests.filter((x) => x.smoke) }, first)
			const answer = smoke.every((x) => x.pass) ? first : (t.repairAnswer ?? t.answer ?? "")
			let patch = answer
			try {
				readPatch(f, patch)
			} catch {
				patch = first
				try {
					readPatch(f, patch)
				} catch {
					missing++
					continue
				}
			}
			if (report.schema === 3) expect(t.applied).toEqual(readPatch(f, patch))
			const checks = await objective(f, patch)
			const v8 = independent(f, patch)
			expect(v8, t.fixture + " " + t.arm + " " + t.repeat).toEqual(checks.map((c) => c.pass))
			assertions += checks.length
			if (JSON.stringify(v8) !== JSON.stringify(t.checks.map((c) => c.pass))) changed++
			const pair = (totals[t.arm] ??= [0, 0])
			pair[0] += v8.filter(Boolean).length
			pair[1] += v8.length
		}
		process.stdout.write(JSON.stringify({ assertions, missing, changed, totals }) + "\n")
		expect(assertions).toBeGreaterThan(0)
		if (report.schema === 3) {
			expect(changed).toBe(0)
			expect(missing).toBe(0)
		}
	},
	180000,
)

it("detects mutations of a working fix for the historical repair bug", async () => {
	const f = FIXTURES.find((x) => x.id === "rimeforge-repair")!
	const source = String.raw`function parse(text,allowed){
 try{
 const blocks=text.split(String.fromCharCode(96).repeat(3))
 if(blocks.length!==1&&blocks.length!==3)return null
 const obj=JSON.parse(blocks.length===1?text:blocks[1].replace(/^json/,""))
 const files=obj.files
 if(Object.keys(obj).length!==1 || !files || typeof files!=="object" || Array.isArray(files) || !Object.keys(files).length)return null
 return Object.entries(files).every(([key,value])=>allowed.includes(key)&&typeof value==="string")?files:null
 }catch{return null}
 }
 export function choose(first,repair,allowed){return parse(repair,allowed)||parse(first,allowed)}`
	for (const [before, after] of [
		["", ""],
		["||parse(first,allowed)", ""],
		["allowed.includes(key)", "true"],
		['typeof value==="string"', "true"],
		["Object.keys(obj).length!==1", "false"],
		["!Object.keys(files).length", "false"],
	]) {
		const answer = JSON.stringify({ files: { "src/select.js": source.replace(before, after) } })
		const outcome = await objective(f, answer)
		expect(independent(f, answer)).toEqual(outcome.map((c) => c.pass))
		expect(outcome.every((c) => c.pass)).toBe(!before)
	}
}, 15000)
