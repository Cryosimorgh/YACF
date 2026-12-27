// Private inference transport: no local proxy, no direct model endpoint.
import { createHash, timingSafeEqual } from "node:crypto"
import { ClientRequest } from "node:http"
import { isIP } from "node:net"
import { Readable } from "node:stream"
import { connect, type TLSSocket } from "node:tls"
import { createGzip } from "node:zlib"

const marker = "https://rimeforge-relay.invalid/"
const prefix = "rf-tunnel:"
const accessPrefix = "rf-access1."
const forwardPrefix = "rf-forward1."
const forwardPattern = /^rf-forward1\.([a-f0-9]{64})\.[a-f0-9]{16}\.[a-f0-9]{64}$/
const hostPrefix = "rf-host1."
const hex64 = /^[a-f0-9]{64}$/i
const limit = 64 * 1024 * 1024

export function isRelayInferenceUrl(url?: string): boolean {
	return !!url?.startsWith(marker)
}

export function relayOrigin(baseUrl: string): URL {
	if (!isRelayInferenceUrl(baseUrl) || !baseUrl.endsWith("/v1")) throw new Error("Invalid relay profile URL.")
	const raw = decodeURIComponent(baseUrl.slice(marker.length, -3)).trim()
	const url = new URL(raw.includes("://") ? raw : "https://" + raw)
	if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
		throw new Error("Relay must be an HTTPS origin.")
	}
	return url
}

interface Pairing {
	Account: string
	Token: string
	RelayFingerprint: string
	HostFingerprint: string
	EndToEndKey: string
}

export function parseRelayPairing(baseUrl: string, key: string): Pairing {
	const relay = relayOrigin(baseUrl)
	let p: Pairing & { Relay?: string }
	try {
		key = key.trim()
		if (key.startsWith(hostPrefix)) throw new Error("Use the client access key, not the model host invitation.")
		if (key.startsWith(accessPrefix)) {
			const encoded = key.slice(accessPrefix.length)
			if (!/^[A-Za-z0-9_-]{1,4096}$/.test(encoded)) throw new Error("Invalid access key.")
			p = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"))
		} else p = JSON.parse(key.startsWith(prefix) ? key.slice(prefix.length) : key)
	} catch {
		throw new Error("Paste the client access key from the model host window (not the relay host invitation).")
	}
	if (
		!p ||
		typeof p.Account !== "string" ||
		!/^[a-f0-9]{16}$/i.test(p.Account) ||
		![p.Token, p.RelayFingerprint, p.HostFingerprint, p.EndToEndKey].every((s) => typeof s === "string" && hex64.test(s)) ||
		(p.Relay !== undefined && (typeof p.Relay !== "string" || normalizePairingOrigin(p.Relay) !== relay.origin))
	) {
		throw new Error("Invalid relay pairing credentials or relay address.")
	}
	return {
		Account: p.Account,
		Token: p.Token,
		RelayFingerprint: p.RelayFingerprint,
		HostFingerprint: p.HostFingerprint,
		EndToEndKey: p.EndToEndKey,
	}
}

function normalizePairingOrigin(raw: string): string {
	try {
		const url = new URL(raw)
		if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return ""
		return url.origin
	} catch {
		return ""
	}
}

export function normalizeRelayKey(baseUrl: string, key: string): string {
	if (isRelayInferenceUrl(baseUrl)) {
        if (key.trim().startsWith(forwardPrefix)) {
            relayOrigin(baseUrl)
            if (!forwardPattern.test(key.trim())) throw new Error("Invalid relay API access key.")
            return key.trim()
        }
        return prefix + JSON.stringify(parseRelayPairing(baseUrl, key))
    }
	if ([prefix, accessPrefix, hostPrefix, forwardPrefix].some((p) => key.trim().startsWith(p)))
		throw new Error("Relay credentials cannot be used with a direct API.")
	if (key.startsWith("{")) {
		let candidate: unknown
		try {
			candidate = JSON.parse(key)
		} catch {
			/* ordinary API key */
		}
		if (candidate && typeof candidate === "object" && "EndToEndKey" in candidate && "RelayFingerprint" in candidate) {
			throw new Error("Relay credentials cannot be used with a direct API.")
		}
	}
	return key
}

function verifyPin(socket: TLSSocket, pin: string) {
	const cert = socket.getPeerCertificate()
	const now = Date.now()
	if (
		!cert.raw ||
		!(now >= Date.parse(cert.valid_from) && now <= Date.parse(cert.valid_to)) ||
		!timingSafeEqual(createHash("sha256").update(cert.raw).digest(), Buffer.from(pin, "hex"))
	) {
		throw new Error("Relay or model host certificate fingerprint mismatch.")
	}
}

function handshake(socket: TLSSocket, pin: string, signal: AbortSignal): Promise<TLSSocket> {
	return new Promise((resolve, reject) => {
		const abort = () => socket.destroy(new Error("Inference request cancelled."))
		const timer = setTimeout(() => socket.destroy(new Error("Tunnel TLS handshake timed out.")), 10000)
		const cleanup = () => {
			clearTimeout(timer)
			signal.removeEventListener("abort", abort)
			socket.off("error", fail)
			socket.off("close", closed)
		}
		const fail = (err: Error) => {
			cleanup()
			reject(err)
		}
		const closed = () => fail(new Error("Tunnel TLS connection closed."))
		socket.once("error", fail)
		socket.once("close", closed)
		socket.once("secureConnect", () => {
			try {
				verifyPin(socket, pin)
				cleanup()
				resolve(socket)
			} catch (err) {
				cleanup()
				socket.destroy()
				reject(err)
			}
		})
		signal.addEventListener("abort", abort, { once: true })
		if (signal.aborted) abort()
	})
}

async function openTunnel(relay: URL, p: Pairing, signal: AbortSignal): Promise<TLSSocket> {
	const host = relay.hostname.replace(/^\[|\]$/g, "")
	const outer = connect({
		host,
		port: Number(relay.port || 443),
		servername: isIP(host) ? undefined : host,
		ca: [],
		rejectUnauthorized: false,
		minVersion: "TLSv1.2",
		ALPNProtocols: ["http/1.1"],
	})
	try {
		await handshake(outer, p.RelayFingerprint, signal)
		await new Promise<void>((resolve, reject) => {
			let bytes = Buffer.alloc(0)
			const timeout = setTimeout(() => outer.destroy(new Error("Relay connection timed out.")), 10000)
			const abort = () => outer.destroy(new Error("Inference request cancelled."))
			const cleanup = () => {
				clearTimeout(timeout)
				signal.removeEventListener("abort", abort)
				outer.off("data", data)
				outer.off("error", fail)
				outer.off("end", end)
			}
			const fail = (e: Error) => {
				cleanup()
				reject(e)
			}
			const end = () => fail(new Error("Relay closed the connection."))
			const data = (chunk: Buffer) => {
				bytes = Buffer.concat([bytes, chunk])
				const boundary = bytes.indexOf("\r\n\r\n")
				if (boundary < 0 && bytes.length <= 16384) return
				cleanup()
				const code = /^HTTP\/1\.[01] (\d{3}) /.exec(bytes.toString("ascii", 0, boundary))
				if (!code || code[1] !== "200") {
					reject(
						new Error(
							code
								? `Relay tunnel HTTP ${code[1]} (check account or model host availability).`
								: "Invalid relay response.",
						),
					)
					return
				}
				outer.pause()
				if (bytes.length > boundary + 4) outer.unshift(bytes.subarray(boundary + 4))
				resolve()
			}
			outer.on("data", data)
			outer.once("error", fail)
			outer.once("end", end)
			signal.addEventListener("abort", abort, { once: true })
			if (signal.aborted) {
				abort()
				return
			}
			outer.write(
				`CONNECT /tunnel/client/${p.Account} HTTP/1.1\r\nHost: ${relay.host}\r\nAuthorization: Bearer ${p.Token}\r\n\r\n`,
			)
		})
		const inner = connect({ socket: outer, ca: [], rejectUnauthorized: false, minVersion: "TLSv1.2" })
		outer.resume()
		return await handshake(inner, p.HostFingerprint, signal)
	} catch (error) {
		outer.destroy()
		throw error
	}
}

/** Resolve the selected profile's transport, including pinned relay TLS. */
export function createProfileInferenceFetch(baseUrl: string, apiKey: string, directFetch: typeof fetch): typeof fetch {
	if (isRelayInferenceUrl(baseUrl)) return createRelayInferenceFetch(baseUrl, apiKey)
	normalizeRelayKey(baseUrl, apiKey)
	return directFetch
}

/** A fresh slot for each request; never retry a possibly executed generation. */
export function createRelayInferenceFetch(baseUrl: string, key: string): typeof fetch {
	const relay = relayOrigin(baseUrl)
	const normalized = normalizeRelayKey(baseUrl, key)
    const forward = forwardPattern.exec(normalized)
    const pairing = forward ? undefined : parseRelayPairing(baseUrl, normalized)
    return (async (input, init) => {
		const request = new Request(input, init)
		const route = request.url.slice(baseUrl.length)
		if (
			!request.url.startsWith(baseUrl + "/") ||
			!(
				(request.method === "GET" && route === "/models") ||
				(request.method === "POST" && ["/chat/completions", "/responses", "/embeddings"].includes(route))
			)
		) {
			throw new Error("Inference tunnel route not permitted.")
		}
		const signal = request.signal
		let socket: TLSSocket
        if (forward) {
            const host = relay.hostname.replace(/^\[|\]$/g, "")
            const outer = connect({host, port: Number(relay.port || 443), servername: isIP(host) ? undefined : host,
                ca: [], rejectUnauthorized: false, minVersion: "TLSv1.2", ALPNProtocols: ["http/1.1"]})
            try { socket = await handshake(outer, forward[1], signal) } catch (e) { outer.destroy(); throw e }
        } else {
            socket = await openTunnel(relay, pairing!, signal)
        }
		if (signal.aborted) {
            socket.destroy()
            throw new Error("Inference request cancelled.")
        }
        // VS Code patches http(s).request and can replace custom agents, sending
        // the request to DNS/proxy instead of the authenticated TLS socket.
        // Use the core HTTP parser directly, as the workstation relay does.
        // Pass host and port separately; only the Host header includes the port.
		return new Promise<Response>((resolve, reject) => {
			const req = new ClientRequest(
				{
					host: forward ? relay.hostname.replace(/^\[|\]$/g, "") : "private-model",
                    port: forward ? Number(relay.port || 443) : 80,
					path: "/v1" + route,
					method: request.method,
					createConnection: () => socket,
					signal,
					headers: {
						Host: forward ? relay.host : "private-model",
                        Connection: "close",
                        Authorization: "Bearer " + (forward ? normalized : pairing!.EndToEndKey),
						Accept: request.headers.get("accept") || "*/*",
						...(request.method === "POST" ? { "Content-Type": "application/json", "Content-Encoding": "gzip" } : {}),
					},
				},
				(res) => {
					const headers = new Headers()
					for (const [name, val] of Object.entries(res.headers))
						if (val != null) headers.set(name, Array.isArray(val) ? val.join(", ") : val)
					const body = [204, 205, 304].includes(res.statusCode || 502)
						? null
						: (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>)
					if (!body) res.resume()
					res.once("close", () => socket.destroy())
					resolve(new Response(body, { status: res.statusCode || 502, headers }))
				},
			)
			req.once("error", (e) => {
				socket.destroy()
				reject(e)
			})
			if (request.method === "POST" && request.body) {
				let size = 0
				const source = Readable.fromWeb(request.body as unknown as import("node:stream/web").ReadableStream)
				const gzip = createGzip()
				source.on("data", (chunk) => {
					size += chunk.length
					if (size > limit) source.destroy(new Error("Inference request exceeds 64 MiB."))
				})
				source.once("error", (e) => req.destroy(e))
				gzip.once("error", (e) => req.destroy(e))
				req.once("close", () => {
					source.destroy()
					gzip.destroy()
				})
				source.pipe(gzip).pipe(req)
			} else req.end()
		})
	}) as typeof fetch
}


// Translate only known failure categories. Never include raw request errors,
// credentials, arbitrary response bodies or upstream URLs in UI notifications.
export function relayDiscoveryDiagnostic(error: unknown, status?: number): string {
 if (status !== undefined) {
  if (status === 401 || status === 403) return `Relay model discovery HTTP ${status}: check account access, blacklist and upstream API key.`
  if (status === 404) return "Relay model discovery HTTP 404: check relay version and the configured model API base URL."
  if (status === 429) return "Relay model discovery HTTP 429: account or upstream is busy. Try again."
  if (status === 502) return "Relay model discovery HTTP 502: relay could not reach the model API. Use Test model on the relay."
  if (status === 503) return "Relay model discovery HTTP 503: model target or tunnel host is unavailable."
  return `Relay model discovery failed (HTTP ${status}). Check Test model on the relay.`
 }
 const message = error instanceof Error ? error.message : ""
 const code = error && typeof error === "object" && "code" in error ? error.code : undefined
 if (message === "Relay or model host certificate fingerprint mismatch.") return "Relay certificate fingerprint mismatch or expired certificate. Rotate the API key on the correct relay."
 if (/^Relay tunnel HTTP [0-9]{3} /.test(message)) return relayDiscoveryDiagnostic(undefined, Number(/^Relay tunnel HTTP ([0-9]{3}) /.exec(message)?.[1]))
 if (code === "ECONNREFUSED") return "Relay connection refused. Check the public address, port and relay listener."
 if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "Relay hostname could not be resolved. Check the relay address."
 if (code === "ETIMEDOUT" || message.includes("timed out") || message === "Inference request cancelled." || (error instanceof Error && ["AbortError","TimeoutError"].includes(error.name))) return "Relay discovery timed out. Check firewall, public port and model reachability."
 if (code === "ECONNRESET" || message === "Tunnel TLS connection closed." || message === "Relay closed the connection.") return "Relay closed the connection. Check HTTPS port and relay availability."
 if (code === "EHOSTUNREACH" || code === "ENETUNREACH") return "Relay network unreachable. Check routing and public network access."
 if (error instanceof SyntaxError || message === "Server did not return an OpenAI-compatible model list.") return "Model discovery returned an invalid OpenAI-compatible model list. Check the upstream base URL with Test model."
 return "Relay model discovery failed. Check the relay URL, key and Test model in relay administration."
}
