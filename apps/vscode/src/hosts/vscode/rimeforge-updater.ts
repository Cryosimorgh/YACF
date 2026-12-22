// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { createHash } from "node:crypto"
import * as fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { inflateRawSync } from "node:zlib"
import * as vscode from "vscode"
import { notifyTaskCompletion } from "./rimeforge-desktop-notifications"

const REPO = "Cryosimorgh/YACF"
const EXTENSION_ID = "cryosimorgh.rimeforge"
const CHECK_FOR_UPDATES_COMMAND = "rimeforge.checkForUpdates"
const CHECK_INTERVAL = 30 * 60 * 1000
const MAX_BYTES = 256 * 1024 * 1024
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/
type ReleaseAsset = { name: string; size: number; digest?: string; browser_download_url: string }
type Release = { tag_name: string; draft: boolean; assets: ReleaseAsset[] }
type Update = { version: string; asset: ReleaseAsset }
type Pending = { version: string; directory: string; file: string; installed: boolean }

function compare(a: string, b: string): number {
	const x = VERSION_PATTERN.exec(a),
		y = VERSION_PATTERN.exec(b)
	if (!x || !y) throw new Error("Invalid release version")
	for (let i = 1; i <= 3; i++) {
		const delta = Number(x[i]) - Number(y[i])
		if (delta) return delta
	}
	return 0
}

function findUpdate(releases: Release[], installed: string): Update | undefined {
	return releases
		.flatMap((release) => {
			const version = /^rimeforge-v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1]
			if (release.draft || !version || compare(version, installed) <= 0) return []
			const name = "rimeforge-" + version + ".vsix"
			const url = "https://github.com/" + REPO + "/releases/download/" + release.tag_name + "/" + name
			const asset = release.assets.find(
				(a) =>
					a.name === name &&
					a.browser_download_url === url &&
					Number.isSafeInteger(a.size) &&
					a.size > 0 &&
					a.size <= MAX_BYTES &&
					/^sha256:[0-9a-f]{64}$/i.test(a.digest ?? ""),
			)
			return asset ? [{ version, asset }] : []
		})
		.sort((a, b) => compare(b.version, a.version))[0]
}

async function getDownload(url: string, signal: AbortSignal): Promise<Response> {
	// No credentials are sent. Follow only GitHub's release download hosts.
	const hosts = new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"])
	for (let i = 0; i < 5; i++) {
		const parsed = new URL(url)
		if (parsed.protocol !== "https:" || !hosts.has(parsed.hostname) || parsed.port || parsed.username || parsed.password) {
			throw new Error("Unexpected release download host")
		}
		const response = await fetch(parsed, { redirect: "manual", signal, headers: { "User-Agent": "RimeForge-Updater" } })
		if ([301, 302, 303, 307, 308].includes(response.status)) {
			const next = response.headers.get("location")
			await response.body?.cancel()
			if (!next) throw new Error("Missing release redirect")
			url = new URL(next, parsed).toString()
			continue
		}
		if (!response.ok || !response.body) throw new Error("Release download failed: HTTP " + response.status)
		return response
	}
	throw new Error("Too many release redirects")
}

// Read only the VSIX package manifest using bounded ZIP central-directory offsets.
// Reject ZIP64, encrypted entries, duplicate manifests and unexpected archive layouts.
async function verifyManifest(file: string, version: string): Promise<void> {
	const handle = await fs.open(file, "r")
	try {
		const { size } = await handle.stat()
		const read = async (position: number, length: number) => {
			if (!Number.isSafeInteger(position) || position < 0 || length < 0 || position + length > size)
				throw new Error("Invalid VSIX ZIP offset")
			const buffer = Buffer.alloc(length)
			const { bytesRead } = await handle.read(buffer, 0, length, position)
			if (bytesRead !== length) throw new Error("Incomplete VSIX ZIP")
			return buffer
		}
		const tail = await read(Math.max(0, size - 65557), Math.min(size, 65557))
		let end = -1
		for (let i = tail.length - 22; i >= 0; i--) {
			if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) {
				end = i
				break
			}
		}
		if (end < 0 || tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6)) throw new Error("Invalid VSIX ZIP directory")
		const entries = tail.readUInt16LE(end + 10)
		const length = tail.readUInt32LE(end + 12),
			offset = tail.readUInt32LE(end + 16)
		if (length > 16 * 1024 * 1024 || entries === 65535) throw new Error("Unsupported VSIX ZIP directory")
		const central = await read(offset, length)
		let manifest: Buffer | undefined
		for (let pos = 0, i = 0; i < entries; i++) {
			if (pos + 46 > central.length || central.readUInt32LE(pos) !== 0x02014b50) throw new Error("Invalid VSIX ZIP entry")
			const flags = central.readUInt16LE(pos + 8),
				method = central.readUInt16LE(pos + 10)
			const compressed = central.readUInt32LE(pos + 20),
				uncompressed = central.readUInt32LE(pos + 24)
			const nameLength = central.readUInt16LE(pos + 28),
				extra = central.readUInt16LE(pos + 30),
				comment = central.readUInt16LE(pos + 32)
			const local = central.readUInt32LE(pos + 42)
			if (pos + 46 + nameLength + extra + comment > central.length) throw new Error("Truncated VSIX ZIP entry")
			const name = central.toString("utf8", pos + 46, pos + 46 + nameLength)
			pos += 46 + nameLength + extra + comment
			if (name !== "extension/package.json") continue
			if (manifest || flags & 1 || compressed > 1024 * 1024 || uncompressed > 1024 * 1024 || ![0, 8].includes(method))
				throw new Error("Unsupported VSIX manifest")
			const header = await read(local, 30)
			if (header.readUInt32LE(0) !== 0x04034b50) throw new Error("Invalid VSIX local header")
			const data = await read(local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28), compressed)
			manifest = method === 8 ? inflateRawSync(data, { maxOutputLength: 1024 * 1024 }) : data
			if (manifest.length !== uncompressed) throw new Error("Invalid VSIX manifest length")
		}
		if (!manifest) throw new Error("VSIX manifest missing")
		const pkg = JSON.parse(manifest.toString("utf8"))
		if (
			typeof pkg.publisher !== "string" ||
			typeof pkg.name !== "string" ||
			(pkg.publisher + "." + pkg.name).toLowerCase() !== EXTENSION_ID ||
			pkg.version !== version
		) {
			throw new Error("VSIX identity or version does not match RimeForge release")
		}
	} finally {
		await handle.close()
	}
}

async function download(update: Update, signal: AbortSignal): Promise<Pending> {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-update-"))
	const file = path.join(directory, update.asset.name)
	try {
		const response = await getDownload(update.asset.browser_download_url, signal)
		const reader = response.body!.getReader()
		const handle = await fs.open(file, "wx", 0o600)
		const hash = createHash("sha256")
		let received = 0
		try {
			while (true) {
				const { done, value } = await reader.read()
				if (done) break
				received += value.byteLength
				if (received > update.asset.size || received > MAX_BYTES) throw new Error("VSIX exceeds expected size")
				hash.update(value)
				await handle.writeFile(value)
			}
			await handle.sync()
		} finally {
			await reader.cancel().catch(() => undefined)
			await handle.close()
		}
		if (received !== update.asset.size || "sha256:" + hash.digest("hex") !== update.asset.digest?.toLowerCase())
			throw new Error("VSIX checksum or size mismatch")
		await verifyManifest(file, update.version)
		return { version: update.version, directory, file, installed: false }
	} catch (error) {
		await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined)
		throw error
	}
}

const configuration = () => vscode.workspace.getConfiguration("rimeforge")

export async function manageRimeForgeUpdateSettings(action: string) {
	const config = configuration()
	if (action === "check") {
		await vscode.commands.executeCommand(CHECK_FOR_UPDATES_COMMAND)
	} else if (action === "check:on" || action === "check:off") {
		await config.update("updates.checkAutomatically", action === "check:on", vscode.ConfigurationTarget.Global)
	} else if (action === "download:on" || action === "download:off") {
		await config.update("updates.autoDownload", action === "download:on", vscode.ConfigurationTarget.Global)
	} else if (action === "notifications:test") {
		await notifyTaskCompletion("test")
	} else if (action === "notifications:on" || action === "notifications:off") {
		await config.update("notifications.taskCompletion", action === "notifications:on", vscode.ConfigurationTarget.Global)
	} else if (action !== "get") {
		throw new Error("Unknown update action.")
	}
	return {
		checkAutomatically: config.get<boolean>("updates.checkAutomatically", true),
		autoDownload: config.get<boolean>("updates.autoDownload", false),
		taskCompletion: config.get<boolean>("notifications.taskCompletion", true),
		version: vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON.version ?? "",
	}
}

export function registerRimeForgeUpdater(context: vscode.ExtensionContext, isIdle: () => boolean): void {
	const output = vscode.window.createOutputChannel("RimeForge Updates")
	context.subscriptions.push(output)
	const supported =
		context.extensionMode === vscode.ExtensionMode.Production &&
		process.platform === "win32" &&
		!vscode.env.remoteName &&
		context.extension.id.toLowerCase() === EXTENSION_ID
	let pending: Pending | undefined
	let checking = false,
		applying = false,
		disposed = false
	let availableNotified = ""
	const controller = new AbortController()
	const installedVersion = String(context.extension.packageJSON.version)
	const safe = () => isIdle() && !vscode.workspace.textDocuments.some((doc) => doc.isDirty)
	const logError = (error: unknown) => output.appendLine(error instanceof Error ? error.message : String(error))

	const apply = async () => {
		if (disposed || applying || !pending || !safe()) return
		applying = true
		const update = pending
		try {
			if (!update.installed) {
				// Numeric version is strictly newer; VS Code installs it over this exact ID.
				await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(update.file))
				update.installed = true
				await fs.rm(update.directory, { recursive: true, force: true }).catch(logError)
				output.appendLine("Installed RimeForge " + update.version)
			}
			if (!safe() || disposed) return
			// Reload after install so the running extension actually uses the new build.
			await vscode.commands.executeCommand("workbench.action.reloadWindow")
			pending = undefined
		} catch (error) {
			logError(error)
			pending = undefined
			await fs.rm(update.directory, { recursive: true, force: true }).catch(logError)
			void vscode.window.showErrorMessage(
				"RimeForge update could not finish. Check RimeForge Updates output; retry using Check for Updates.",
			)
		} finally {
			applying = false
		}
	}

	const check = async (manual = false) => {
		if (disposed || checking || pending || applying) return
		if (!supported) {
			if (manual)
				void vscode.window.showInformationMessage(
					"Automatic RimeForge updates are available for the installed Windows desktop VSIX.",
				)
			return
		}
		if (!manual && !configuration().get<boolean>("updates.checkAutomatically", true)) return
		checking = true
		try {
			const response = await fetch("https://api.github.com/repos/" + REPO + "/releases?per_page=30", {
				redirect: "error",
				signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
				headers: {
					Accept: "application/vnd.github+json",
					"User-Agent": "RimeForge-Updater",
					"X-GitHub-Api-Version": "2022-11-28",
				},
			})
			if (!response.ok) throw new Error("GitHub release check failed: HTTP " + response.status)
			const releases = (await response.json()) as Release[]
			if (!Array.isArray(releases)) throw new Error("Invalid release response")
			const update = findUpdate(releases, installedVersion)
			if (!update) {
				if (manual) void vscode.window.showInformationMessage("RimeForge " + installedVersion + " is up to date.")
				return
			}
			if (!configuration().get<boolean>("updates.autoDownload", false)) {
				if (!manual && availableNotified === update.version) return
				availableNotified = update.version
				const choice = await vscode.window.showInformationMessage(
					"RimeForge " + update.version + " is available. Installation and reload occur automatically when idle.",
					"Download and update",
					"Enable automatic updates",
					"Later",
				)
				if (choice === "Enable automatic updates") {
					await configuration().update("updates.autoDownload", true, vscode.ConfigurationTarget.Global)
				} else if (choice !== "Download and update") return
			}
			if (disposed) return
			pending = await vscode.window.withProgress(
				{ location: vscode.ProgressLocation.Notification, title: "Downloading RimeForge " + update.version },
				() => download(update, AbortSignal.any([controller.signal, AbortSignal.timeout(5 * 60 * 1000)])),
			)
			if (disposed) {
				await fs.rm(pending.directory, { recursive: true, force: true }).catch(logError)
				pending = undefined
				return
			}
			if (!safe())
				void vscode.window.showInformationMessage(
					"RimeForge " +
						update.version +
						" verified. Updating automatically after the current task and unsaved edits are safe.",
				)
			await apply()
		} catch (error) {
			if (!disposed) {
				logError(error)
				if (manual) void vscode.window.showErrorMessage("RimeForge update check failed. See RimeForge Updates output.")
			}
		} finally {
			checking = false
		}
	}
	context.subscriptions.push(vscode.commands.registerCommand(CHECK_FOR_UPDATES_COMMAND, () => check(true)))
	const start = setTimeout(() => void check(), 12000)
	const timer = setInterval(() => void check(), CHECK_INTERVAL)
	const applyTimer = setInterval(() => void apply(), 10000)
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration("rimeforge.updates")) void check()
		}),
	)
	context.subscriptions.push({
		dispose() {
			disposed = true
			controller.abort()
			clearTimeout(start)
			clearInterval(timer)
			clearInterval(applyTimer)
			if (pending && !applying) void fs.rm(pending.directory, { recursive: true, force: true }).catch(() => undefined)
		},
	})
}
