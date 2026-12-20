// Offline verifier for reviewed fixtures. Run in a disposable environment for untrusted submissions.
// No model or network calls. Each assertion gets its own module graph and realm.
import { createContext, SourceTextModule, runInContext } from "node:vm"
import { isDeepStrictEqual } from "node:util"
import { posix } from "node:path"
let input = ""
for await (const chunk of process.stdin) input += chunk
const { files, tests } = JSON.parse(input)
const outcomes = []
for (const test of tests) {
	const context = createContext(Object.create(null), {
		codeGeneration: { strings: false, wasm: false },
		microtaskMode: "afterEvaluate",
	})
	const modules = new Map()
	const load = (name, body) => {
		if (!modules.has(name)) modules.set(name, new SourceTextModule(body, { identifier: name, context }))
		return modules.get(name)
	}
	try {
		const entry = load("__test.js", test.code)
		await entry.link((specifier, parent) => {
			const key = posix.join(posix.dirname(parent.identifier), specifier)
			if (!specifier.startsWith(".") || !Object.hasOwn(files, key)) throw Error("Unavailable import")
			return load(key, files[key])
		})
		await entry.evaluate({ timeout: 250 })
		const value = runInContext("JSON.stringify(globalThis.result)", context, { timeout: 250 })
		outcomes.push(isDeepStrictEqual(JSON.parse(value), test.expected))
	} catch {
		outcomes.push(false)
	}
}
process.stdout.write(JSON.stringify(outcomes))
