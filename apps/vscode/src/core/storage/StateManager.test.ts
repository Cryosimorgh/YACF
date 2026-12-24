import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import chokidar from "chokidar"
import { RimeforgeFileStorage } from "@/shared/storage/RimeforgeFileStorage"
import { createStorageContext } from "@/shared/storage/storage-context"

// Keep host services out of this node-side storage test.
mock.module("@/services/logging/distinctId", () => ({ initializeDistinctId: async () => {} }))
mock.module("./disk", () => ({
	readTaskSettingsFromStorage: async () => ({}),
	writeTaskSettingsToStorage: async () => {},
}))
mock.module("./remote-config/utils", () => ({ filterAllowedRemoteConfigFields: () => ({}) }))

describe("StateManager initialization", () => {
	let temporaryDirectory: string | undefined

	afterEach(async () => {
		mock.restore()
		if (temporaryDirectory) {
			await fs.rm(temporaryDirectory, { recursive: true, force: true })
		}
	})

	it("loads and persists state without reading or watching legacy agent configs", async () => {
		temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-state-manager-"))
		const agentsDirectory = path.join(temporaryDirectory, "Documents", "Rimeforge", "Agents")
		await fs.mkdir(agentsDirectory, { recursive: true })
		const agentFile = path.join(agentsDirectory, "legacy.yaml")
		const legacyConfig = "---\nname: Legacy\ndescription: Old config\ntools: focus_chain\n---\nLegacy prompt\n"
		await fs.writeFile(agentFile, legacyConfig)

		spyOn(os, "homedir").mockReturnValue(temporaryDirectory)
		const readDirectory = spyOn(fs, "readdir")
		const watch = spyOn(chokidar, "watch").mockImplementation(() => {
			throw new Error("State initialization must not start an agent config watcher")
		})
		const storage = createStorageContext({ rimeforgeDir: path.join(temporaryDirectory, ".rimeforge") })
		storage.globalStateBackingStore.set("rimeforgeVersion", "saved-version")
		storage.secrets.set("apiKey", "test-api-key")
		storage.workspaceState.set("localRimeforgeRulesToggles", { "rule.md": true })

		const { StateManager } = await import("./StateManager")
		const stateManager = await StateManager.initialize(storage)
		expect(stateManager.getGlobalStateKey("rimeforgeVersion")).toBe("saved-version")
		expect(stateManager.getSecretKey("apiKey")).toBe("test-api-key")
		expect(stateManager.getWorkspaceStateKey("localRimeforgeRulesToggles")).toEqual({ "rule.md": true })

		stateManager.setGlobalState("rimeforgeVersion", "updated-version")
		await stateManager.flushPendingState()
		const savedState = new RimeforgeFileStorage<string>(path.join(storage.dataDir, "globalState.json"))
		const savedVersion = savedState.get("rimeforgeVersion")
		expect(savedVersion).toBe("updated-version")
		await stateManager.reInitialize()
		expect(stateManager.getGlobalStateKey("rimeforgeVersion")).toBe("updated-version")

		expect(readDirectory).not.toHaveBeenCalled()
		expect(watch).not.toHaveBeenCalled()
		expect(await fs.readFile(agentFile, "utf8")).toBe(legacyConfig)
	})
})
