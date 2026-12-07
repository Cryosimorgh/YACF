// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
// Node 22.16+; uses the exact prompt transform used by the extension.
import { applyYacfReasoningStyle, YACF_REASONING_STYLES } from "../apps/vscode/src/sdk/yacf-reasoning-style.ts"

const base = process.env.YACF_BASE_URL?.replace(/\/+$/, "")
const model = process.env.YACF_MODEL
if (!base || !model) throw new Error("Set YACF_BASE_URL and YACF_MODEL.")
const url = new URL(base)
if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("Invalid API base URL.")
const repeats = Number(process.env.YACF_REPEATS || 3)
const maxTokens = Number(process.env.YACF_MAX_TOKENS || 4096)
const effort = process.env.YACF_REASONING_EFFORT || ""
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 30 || !Number.isInteger(maxTokens) || maxTokens < 1) throw new Error("Invalid repeat count or token limit.")
if (effort && !["none", "low", "medium", "high", "xhigh"].includes(effort)) throw new Error("Invalid reasoning effort.")
const cases = [
	["loop", "What is the final value of x? let x=1; for(let i=0;i<5;i++){x=2*x+i}", "58"],
	["alias", "Python: a=[1,2]; b=a; b.append(3); a=a+[4]; print(len(b))", "3"],
	["boundary", "How many iterations? for(let i=1;i<100;i*=3) {}", "5"],
	["mask", "Evaluate (0b110101 & 0b101110) ^ 0b001011 in decimal.", "47"],
	["invariant", "Which single condition ensures binary search over inclusive bounds terminates when the key is absent: A low<=high, B low=mid or high=mid, C low=mid+1 or high=mid-1, D always set mid=low? Return the letter.", "C"],
	["debug", "For a FIFO queue with head=0 and tail=0, capacity 8, using one reserved slot, which expression detects full: A head===tail, B (tail+1)%8===head, C tail===7, D head===0? Return the letter.", "B"],
	["dependency", "A DAG has A→C, B→C, C→D, A→E, E→D. With unlimited workers and durations A=3,B=5,C=4,D=2,E=6, what is the earliest completion time?", "11"],
	["complexity", "How many times is the body called for n=64? for(let i=1;i<=64;i*=2) for(let j=0;j<i;j++) body();", "127"],
]
const stats = Object.fromEntries(YACF_REASONING_STYLES.map(style => [style, []]))
const system = "Solve the programming or logic question. Verify your result. Return only the exact final answer, no explanation."
for (let r=0; r<repeats; r++) {
	for (const [index, [id, question, expected]] of cases.entries()) {
		// Rotate order to reduce systematic warm-cache and thermal bias.
		const offset = (r + index) % YACF_REASONING_STYLES.length
		const ordered = [...YACF_REASONING_STYLES.slice(offset), ...YACF_REASONING_STYLES.slice(0,offset)]
		for (const style of ordered) {
			const start = performance.now()
			let row
			try {
				const response = await fetch(base + "/chat/completions", {
					method: "POST", redirect: "error", signal: AbortSignal.timeout(180000),
					headers: {"Content-Type":"application/json", ...(process.env.YACF_API_KEY ? {Authorization:"Bearer " + process.env.YACF_API_KEY} : {})},
					body: JSON.stringify({model, messages:[{role:"system",content:applyYacfReasoningStyle(system,style)},{role:"user",content:question}], max_tokens:maxTokens, temperature:0, ...(effort ? {reasoning_effort:effort} : {})})
				})
				if (!response.ok) throw new Error("HTTP " + response.status)
				const result = await response.json()
				const choice = result.choices?.[0]
				const answer = typeof choice?.message?.content === "string" ? choice.message.content.trim() : ""
				row = {id, repeat:r, correct:answer.toUpperCase() === expected.toUpperCase(), finish:choice?.finish_reason ?? null, input:result.usage?.prompt_tokens ?? null, output:result.usage?.completion_tokens ?? null, reasoning:result.usage?.completion_tokens_details?.reasoning_tokens ?? null, ms:Math.round(performance.now()-start)}
			} catch(error) {
				row = {id, repeat:r, correct:false, error:error instanceof Error ? error.message : "request failed", ms:Math.round(performance.now()-start)}
			}
			stats[style].push(row)
			console.error(JSON.stringify({style,...row}))
		}
	}
}
function mean(rows,key) {
	const values = rows.map(row=>row[key]).filter(v=>typeof v==="number" && Number.isFinite(v))
	return {mean:values.length ? values.reduce((a,b)=>a+b,0)/values.length : null, reported:values.length}
}
const summary = Object.fromEntries(Object.entries(stats).map(([style,rows])=>[style,{
	attempts:rows.length, errors:rows.filter(row=>row.error).length, accuracy:rows.filter(row=>row.correct).length/rows.length,
	inputTokens:mean(rows,"input"), outputTokens:mean(rows,"output"), reasoningTokens:mean(rows,"reasoning"), latencyMs:mean(rows,"ms"),
	correctOnlyOutputTokens:mean(rows.filter(row=>row.correct),"output")
}]))
console.log(JSON.stringify({model,repeats,maxTokens,effort:effort||"server default",summary,results:stats},null,2))
