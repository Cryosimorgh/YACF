// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { describe, expect, it } from "vitest"
import { relayDiscoveryDiagnostic } from "./relay-inference"
import {
	discoveryCredentials,
	normalizeYacfReasoningEffort,
	parseDiscoveredModels,
	redactYacfProfile,
	validateYacfProfile,
	yacfReasoningPatch,
} from "./yacf-profile-policy"

const fields = {
	id: "a",
	name: "Local A",
	baseUrl: "http://192.168.1.10:8000/v1",
	modelId: "qwen",
	contextWindow: 32768,
	maxTokens: 4096,
	supportsVision: false,
}
describe("YACF API profiles", () => {
	it("keeps same-server keys on edit and redacts all secrets", () => {
		const a = validateYacfProfile(fields, "secret-a")
		expect(validateYacfProfile({ ...fields, name: "renamed" }, undefined, a).apiKey).toBe("secret-a")
		expect(redactYacfProfile(a)).not.toHaveProperty("apiKey")
	})
	it("never carries a key to a different server, even for the same model", () => {
		const a = validateYacfProfile(fields, "secret-a")
		const b = { ...fields, id: "b", baseUrl: "http://192.168.1.11:8000/v1", contextWindow: 65536 }
		expect(() => validateYacfProfile(b, undefined, a)).toThrow()
		expect(validateYacfProfile(b, "secret-b").apiKey).toBe("secret-b")
		expect(a.contextWindow).toBe(32768)
	})
	it("rejects malformed URLs and conflicting token limits", () => {
		expect(() => validateYacfProfile({ ...fields, baseUrl: "https://u:p@host/v1" }, "key")).toThrow()
		expect(() => validateYacfProfile({ ...fields, maxTokens: 32768 }, "key")).toThrow()
	})
})

describe("model discovery", () => {
	it("accepts only unique valid model identifiers", () => {
		expect(parseDiscoveredModels({ data: [{ id: "z" }, { id: "a" }, { id: "z" }, {}, { id: 123 }, null] })).toEqual([
			"a",
			"z",
		])
		expect(() => parseDiscoveredModels({ models: [] })).toThrow()
	})
	it("only uses the saved key for the exact original endpoint", () => {
		const saved = validateYacfProfile(fields, "secret")
		expect(discoveryCredentials(fields.baseUrl + "/", undefined, saved).apiKey).toBe("secret")
		expect(discoveryCredentials("http://another-server:8000/v1", undefined, saved).apiKey).toBe("")
		expect(discoveryCredentials("http://another-server:8000/v1", "new-key", saved).apiKey).toBe("new-key")
		expect(() => discoveryCredentials("file:///tmp/models", "secret", saved)).toThrow()
	})
})

describe("profile reasoning effort", () => {
	it("migrates old profiles to server default and clears reasoning parameters", () => {
		expect(validateYacfProfile(fields, "key").reasoningEffort).toBe("default")
		expect(normalizeYacfReasoningEffort("")).toBe("default")
		expect(yacfReasoningPatch("default")).toBeNull()
	})
	it.each(["low", "medium", "high", "xhigh"])("stores and forwards %s per profile", (effort) => {
		const profile = validateYacfProfile({ ...fields, reasoningEffort: effort }, "key")
		expect(redactYacfProfile(profile).reasoningEffort).toBe(effort)
		expect(yacfReasoningPatch(profile.reasoningEffort)).toEqual({ enabled: true, effort })
	})
	it("disables reasoning explicitly and rejects invalid levels", () => {
		expect(yacfReasoningPatch("none")).toEqual({ enabled: false })
		expect(() => validateYacfProfile({ ...fields, reasoningEffort: "invalid" }, "key")).toThrow()
	})
})

describe("profile reasoning style", () => {
	it("keeps older profiles Native and styles independent of reasoning effort", () => {
		expect(validateYacfProfile(fields, "key").reasoningStyle).toBe("native")
		const a = validateYacfProfile({ ...fields, reasoningStyle: "adaptive", reasoningEffort: "high" }, "key")
		const b = validateYacfProfile({ ...fields, reasoningStyle: "symbolic", reasoningEffort: "low" }, "key")
		expect(redactYacfProfile(a)).toMatchObject({ reasoningStyle: "adaptive", reasoningEffort: "high" })
		expect(redactYacfProfile(b)).toMatchObject({ reasoningStyle: "symbolic", reasoningEffort: "low" })
		expect(() => validateYacfProfile({ ...fields, reasoningStyle: "raw-token-ids" }, "key")).toThrow()
	})
})

describe("relay profiles", () => {
	const relay = "https://relay.example:8789"
	const baseUrl = "https://rimeforge-relay.invalid/" + encodeURIComponent(relay) + "/v1"
	const bundle = JSON.stringify({
		Relay: relay,
		Account: "a".repeat(16),
		Token: "b".repeat(64),
		RelayFingerprint: "c".repeat(64),
		HostFingerprint: "d".repeat(64),
		EndToEndKey: "e".repeat(64),
	})
	it("stores pairing credentials and never exposes them in the profile response", () => {
		const saved = validateYacfProfile({ ...fields, baseUrl }, bundle)
		expect(saved.apiKey).toMatch(/^rf-tunnel:/)
		expect(redactYacfProfile(saved)).not.toHaveProperty("apiKey")
		expect(discoveryCredentials(baseUrl, undefined, saved).apiKey).toBe(saved.apiKey)
		expect(() => discoveryCredentials(fields.baseUrl, saved.apiKey)).toThrow()
		expect(() => discoveryCredentials(fields.baseUrl, bundle)).toThrow()
	})
	it("rejects incomplete pairing and changing the relay origin", () => {
		expect(() => validateYacfProfile({ ...fields, baseUrl }, "{}")).toThrow()
		expect(() =>
			validateYacfProfile({ ...fields, baseUrl: baseUrl.replace("relay.example", "other.example") }, bundle),
		).toThrow()
	})
})

describe("single relay access key", () => {
	const relay = "https://relay.example:8789"
	const baseUrl = "https://rimeforge-relay.invalid/" + encodeURIComponent("relay.example:8789") + "/v1"
	const access =
		"rf-access1." +
		Buffer.from(
			JSON.stringify({
				Relay: relay,
				Account: "a".repeat(16),
				Token: "b".repeat(64),
				RelayFingerprint: "c".repeat(64),
				HostFingerprint: "d".repeat(64),
				EndToEndKey: "e".repeat(64),
			}),
		).toString("base64url")
	it("accepts address plus port and a single copied key", () => {
		const saved = validateYacfProfile({ ...fields, baseUrl }, access)
		expect(saved.apiKey).toMatch(/^rf-tunnel:/)
		expect(discoveryCredentials(baseUrl, undefined, saved).apiKey).toBe(saved.apiKey)
	})
	it("rejects cross-relay keys, host invitations, and direct API leakage", () => {
		expect(() =>
			validateYacfProfile({ ...fields, baseUrl: baseUrl.replace("relay.example", "wrong.example") }, access),
		).toThrow()
		expect(() => validateYacfProfile({ ...fields, baseUrl }, "rf-host1.fixture")).toThrow()
		expect(() => validateYacfProfile(fields, access)).toThrow()
		expect(() => discoveryCredentials(fields.baseUrl, "rf-host1.fixture")).toThrow()
	})
})

describe("direct relay forwarding", () => {
 const baseUrl = "https://rimeforge-relay.invalid/relay.example%3A8791/v1"
 const key = "rf-forward1." + "a".repeat(64) + "." + "b".repeat(16) + "." + "c".repeat(64)
 it("stores one API key, supports discovery, and redacts credentials", () => {
  const saved = validateYacfProfile({...fields, baseUrl}, key)
  expect(saved.apiKey).toBe(key)
  expect(discoveryCredentials(baseUrl, undefined, saved).apiKey).toBe(key)
  expect(redactYacfProfile(saved)).not.toHaveProperty("apiKey")
 })
 it("rejects invalid forward keys and avoids leaking them to direct profiles", () => {
  expect(() => validateYacfProfile({...fields, baseUrl}, "rf-forward1.invalid")).toThrow()
  expect(() => validateYacfProfile(fields, key)).toThrow()
 })
})


describe("relay discovery diagnostics", () => {
 it("distinguishes authorization, routing, upstream and TLS failures without leaking raw errors", () => {
  expect(relayDiscoveryDiagnostic(undefined,403)).toContain("HTTP 403")
  expect(relayDiscoveryDiagnostic(undefined,502)).toContain("Test model")
  expect(relayDiscoveryDiagnostic(undefined,404)).toContain("base URL")
  expect(relayDiscoveryDiagnostic(new Error("Relay tunnel HTTP 503 (check account or model host availability)."))).toContain("HTTP 503")
  expect(relayDiscoveryDiagnostic(new Error("Relay or model host certificate fingerprint mismatch."))).toContain("fingerprint mismatch")
  expect(relayDiscoveryDiagnostic(Object.assign(new Error("secret-key"),{code:"ECONNREFUSED"}))).toContain("connection refused")
  expect(relayDiscoveryDiagnostic(new Error("Bearer secret-key"))).not.toContain("secret-key")
  expect(relayDiscoveryDiagnostic(new SyntaxError("private upstream response"))).not.toContain("private upstream response")
 })
})
