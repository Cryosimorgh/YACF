import { createHash, randomBytes } from "node:crypto"
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"
import { pinnedRelayRequest } from "./rimeforge-relay-tls"
import { workstationId } from "./rimeforge-remote-projects"

const dir = path.join(homedir(), ".rimeforge", "remote")
type RelayConfig = {
	address: string
	token: string
	fingerprint: string
	certificate: string
	pairingVersion: number
	paused?: boolean
}
const configPath = path.join(dir, "relay.json")
let heartbeat: { address: string; fingerprint: string; at: number } | undefined
let failure: { address: string; fingerprint: string; message: string } | undefined

export function recordRemoteHeartbeat(address: string, fingerprint: string) {
	heartbeat = { address, fingerprint, at: Date.now() }
	failure = undefined
}

export function recordRemoteFailure(address: string, fingerprint: string, error: unknown) {
	const message = error instanceof Error ? error.message : "Relay connection failed"
	failure = { address, fingerprint, message: message.slice(0, 500) }
}

async function readConfig(): Promise<RelayConfig | undefined> {
	try {
		return JSON.parse(await readFile(configPath, "utf8")) as RelayConfig
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined
		throw e
	}
}

async function saveConfig(config: RelayConfig) {
	await mkdir(dir, { recursive: true })
	const temporary = configPath + "." + randomBytes(8).toString("hex") + ".tmp"
	try {
		await writeFile(temporary, JSON.stringify(config), { flag: "wx", mode: 0o600 })
		await rename(temporary, configPath)
	} finally {
		await rm(temporary, { force: true }).catch(() => {})
	}
}

async function configureRelay(address: string, fingerprint: string) {
	address = address.trim()
	const url = new URL(address.includes("://") ? address : "https://" + address)
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.pathname !== "/" ||
		url.search ||
		url.hash ||
		!url.hostname
	)
		throw new Error("Invalid relay address")
	if (!url.port && !address.includes("://") && !/:443\/?$/.test(address)) url.port = "8789"
	if (url.port === "0") throw new Error("Use the actual port printed by the running gateway, not port 0.")
	const actual = fingerprint.trim().toLowerCase()
	if (!/^[a-f0-9]{64}$/.test(actual)) throw new Error("Enter the relay's 64-character certificate fingerprint")
	const certificate = await relayCertificate(url, actual)
	const token = await localSecret(actual)
	const config = { address: url.href, token, fingerprint: actual, certificate, pairingVersion: 1, paused: false }
	// Verify real registration before saving a config or offering a pairing code.
	await registerPC(config)
	heartbeat = undefined
	failure = undefined
	await saveConfig(config)
}

async function remoteStatus() {
	const config = await readConfig()
	const configured = config?.pairingVersion === 1
	const currentError =
		configured && failure?.address === config?.address && failure?.fingerprint === config?.fingerprint ? failure.message : ""
	const lastSeen =
		configured && heartbeat && heartbeat.address === config?.address && heartbeat.fingerprint === config?.fingerprint
			? heartbeat.at
			: 0
	return {
		configured,
		address: config?.address ?? "",
		fingerprint: config?.fingerprint ?? "",
		paused: !!config?.paused,
		connected: !!configured && !config?.paused && !currentError && lastSeen > 0 && Date.now() - lastSeen < 15000,
		lastSeen,
		error: currentError,
	}
}

// Local settings only: never return the desktop secret or phone bearer token
// through the webview RPC. Copying a pairing code uses the desktop clipboard.
export async function manageRemoteSettings(action: string) {
	if (action === "get") return remoteStatus()
	if (action === "copy") {
		await copyPairing()
	} else if (action === "root") {
		await vscode.commands.executeCommand("rimeforge.remote.approveProjectRoot")
	} else if (action === "pause" || action === "resume") {
		const config = await readConfig()
		if (config?.pairingVersion !== 1) throw new Error("Configure the relay first")
		heartbeat = undefined
		await saveConfig({ ...config, paused: action === "pause" })
	} else if (action.startsWith("configure:")) {
		const request: unknown = JSON.parse(action.slice("configure:".length))
		if (
			!request ||
			typeof request !== "object" ||
			!("address" in request) ||
			!("fingerprint" in request) ||
			typeof request.address !== "string" ||
			typeof request.fingerprint !== "string"
		)
			throw new Error("Invalid relay settings")
		await configureRelay(request.address, request.fingerprint)
	} else throw new Error("Unknown remote settings action")
	return remoteStatus()
}

async function localSecret(fingerprint: string) {
	await mkdir(dir, { recursive: true })
	const file = path.join(dir, "relay-secret-" + fingerprint)
	try {
		await writeFile(file, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 })
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
	}
	const value = (await readFile(file, "utf8")).trim()
	if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid local pairing secret")
	return value
}
async function relayCertificate(url: URL, expected: string): Promise<string> {
	const response = await pinnedRelayRequest(new URL("/health", url), expected, "GET")
	if (response.status !== 200) throw new Error("Relay is outdated or not in shared mode. Update the relay executable.")
	const info = JSON.parse(response.body)
	if (info.service !== "rimeforge-relay" || info.pairingVersion !== 1 || info.registration !== true)
		throw new Error("Relay protocol mismatch. Update the relay executable.")
	return response.certificate
}

function mobileToken(config: RelayConfig) {
	return createHash("sha256")
		.update("rimeforge-mobile-v1:" + config.token)
		.digest("hex")
}
async function registerPC(config: RelayConfig) {
	const machine = await workstationId()
	const result = await relayJsonRequest(config, "/desktop/register", { workstationId: machine }, "rf1d_" + config.token)
	if (!result || typeof result !== "object" || !("registered" in result) || result.registered !== true)
		throw new Error("Relay did not confirm workstation registration")
	// Confirm the exact derived phone credential against the same relay.
	const projects = await relayJsonRequest(config, "/projects", undefined, mobileToken(config))
	if (!Array.isArray(projects)) throw new Error("Relay did not confirm the phone pairing credential")
}
export async function relayJsonRequest(
	config: { address: string; certificate: string; fingerprint: string },
	route: string,
	data: unknown,
	credential: string,
): Promise<unknown> {
	const url = new URL(config.address)
	if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
		throw new Error("Invalid relay endpoint")
	const payload = data === undefined ? undefined : JSON.stringify(data)
	const response = await pinnedRelayRequest(
		new URL(route, url),
		config.fingerprint,
		payload === undefined ? "GET" : "POST",
		payload,
		credential,
	)
	if (response.status < 200 || response.status >= 300) {
		let detail = ""
		try {
			const parsed = JSON.parse(response.body)
			if (typeof parsed.error === "string") detail = ": " + parsed.error.slice(0, 300)
		} catch {}
		throw new Error("Relay HTTP " + response.status + detail)
	}
	return JSON.parse(response.body)
}

// Query the pinned relay at copy time so a changed external port never
// forces the local extension to be reconfigured. Old shared relays work unchanged.
async function resolvePhoneEndpoint(config: RelayConfig): Promise<string> {
	const endpoint = new URL(config.address)
	const response = await pinnedRelayRequest(new URL("/health", endpoint), config.fingerprint, "GET")
	if (response.status !== 200) throw new Error("Relay health check failed")
	const info = JSON.parse(response.body)
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
	if (info.localExtension !== true && !local) return config.address
	if (typeof info.mobileEndpoint !== "string" || !info.mobileEndpoint)
		throw new Error(
			"The relay has no phone-facing endpoint. Set Advertised address in the gateway TUI or select LAN/Tailscale mode.",
		)
	const phone = new URL(info.mobileEndpoint)
	if (
		phone.protocol !== "https:" ||
		phone.username ||
		phone.password ||
		phone.pathname !== "/" ||
		phone.search ||
		phone.hash ||
		!phone.hostname ||
		phone.port === "0" ||
		["localhost", "127.0.0.1", "[::1]", "0.0.0.0", "[::]"].includes(phone.hostname)
	)
		throw new Error("Relay returned an invalid phone endpoint")
	return phone.href
}

async function copyPairing() {
	const config = JSON.parse(await readFile(configPath, "utf8")) as RelayConfig
	if (config.pairingVersion !== 1 || !/^[a-f0-9]{64}$/.test(config.token) || !/^[a-f0-9]{64}$/.test(config.fingerprint))
		throw new Error("Connect to the relay first to generate a PC-owned pairing code")
	if (config.paused) throw new Error("Resume remote access before pairing")
	await registerPC(config)
	const mobile = mobileToken(config)
	const address = await resolvePhoneEndpoint(config)
	await vscode.env.clipboard.writeText(["RF1", address, config.fingerprint, mobile].join("|"))
	void vscode.window.showInformationMessage(
		"This PC's pairing code copied. Paste it into RimeForge Remote on your phone. Keep it private.",
	)
}
export function registerRemoteSetup(): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand("rimeforge.remote.connect", async () => {
			try {
				const address = await vscode.window.showInputBox({
					title: "Relay IP or hostname",
					prompt: "IP or hostname:port (8789 by default), or an explicit https:// endpoint (443). On the relay PC use the fixed local HTTPS extension endpoint (127.0.0.1:8791 by default); other PCs use the reachable relay endpoint.",
				})
				if (!address) return
				const fingerprint = await vscode.window.showInputBox({
					title: "Relay certificate SHA-256",
					prompt: "The one common fingerprint printed by the relay server.",
					ignoreFocusOut: true,
					validateInput: (v) => (/^[a-fA-F0-9]{64}$/.test(v.trim()) ? undefined : "Enter the relay fingerprint"),
				})
				if (!fingerprint) return
				await configureRelay(address, fingerprint)
				if (
					(await vscode.window.showInformationMessage(
						"This PC is configured. All local VS Code windows will register automatically.",
						"Copy pairing code",
					)) === "Copy pairing code"
				)
					await copyPairing()
			} catch (error) {
				void vscode.window.showErrorMessage(
					"RimeForge Remote: " + (error instanceof Error ? error.message : "Configuration failed"),
				)
			}
		}),
		vscode.commands.registerCommand("rimeforge.remote.copyPairingCode", async () => {
			try {
				await copyPairing()
			} catch (error) {
				void vscode.window.showErrorMessage(
					"RimeForge Remote: " + (error instanceof Error ? error.message : "Pairing failed"),
				)
			}
		}),
		vscode.commands.registerCommand("rimeforge.remote.approveProjectRoot", async () => {
			try {
				const files = await vscode.window.showOpenDialog({
					title: "Choose a parent folder for remote project creation",
					canSelectFiles: false,
					canSelectFolders: true,
					canSelectMany: false,
				})
				if (!files?.[0]) return
				const root = await realpath(files[0].fsPath)
				if (
					(await vscode.window.showWarningMessage(
						"Allow this remote account to open and create projects under " + root + "?",
						{ modal: true },
						"Allow",
					)) !== "Allow"
				)
					return
				await mkdir(dir, { recursive: true })
				const file = path.join(dir, "project-roots.json")
				let roots: string[] = []
				try {
					const value: unknown = JSON.parse(await readFile(file, "utf8"))
					if (!Array.isArray(value) || !value.every((v) => typeof v === "string"))
						throw new Error("Invalid project root configuration")
					roots = value
				} catch (e) {
					if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e
				}
				await writeFile(file, JSON.stringify([...new Set([...roots, root])]), { mode: 0o600 })
				void vscode.window.showInformationMessage("Remote project root approved.")
			} catch (error) {
				void vscode.window.showErrorMessage(
					"RimeForge Remote: " + (error instanceof Error ? error.message : "Configuration failed"),
				)
			}
		}),
	]
}
