// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import {
	isMcpTimeoutConfigured,
	resolveMcpTimeoutSeconds,
} from "@rimeforge/shared";
import type {
	McpConnectionStatus,
	McpManager,
	McpManagerOptions,
	McpResourceReadRequest,
	McpResourceReadResult,
	McpServerClient,
	McpServerRegistration,
	McpServerSnapshot,
	McpToolCallRequest,
	McpToolCallResult,
	McpToolDescriptor,
} from "./types";

const DEFAULT_TOOLS_CACHE_TTL_MS = 5000;
const CLEANUP_DEADLINE_MS = 5000;

class McpWatchdogError extends Error {
	constructor(stage: string, timeoutMs: number) {
		super(stage + " timed out after " + timeoutMs / 1000 + "s; MCP client may be unresponsive.");
		this.name = "McpWatchdogError";
	}
}

// A client can ignore its own protocol timeout (e.g. during transport startup
// or shutdown). Observe its eventual rejection without keeping the lock held.
async function bounded<T>(stage: string, timeoutMs: number, work: () => T | Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			Promise.resolve().then(work),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new McpWatchdogError(stage, timeoutMs)), timeoutMs);
			}),
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

type ManagedServerState = {
	registration: McpServerRegistration;
	client?: McpServerClient;
	status: McpConnectionStatus;
	lastError?: string;
	updatedAt: number;
	toolCache?: readonly McpToolDescriptor[];
	toolCacheUpdatedAt?: number;
};

function nowMs(): number {
	return Date.now();
}

function cloneTools(
	tools: readonly McpToolDescriptor[],
): readonly McpToolDescriptor[] {
	return tools.map((tool) => ({
		name: tool.name,
		description: tool.description,
		inputSchema: tool.inputSchema,
		...(tool.annotations ? { annotations: tool.annotations } : {}),
		...(tool._meta ? { _meta: tool._meta } : {}),
	}));
}

export class InMemoryMcpManager implements McpManager {
	private readonly toolsCacheTtlMs: number;
	private readonly clientFactory: McpManagerOptions["clientFactory"];
	private readonly servers = new Map<string, ManagedServerState>();
	private readonly operationLocks = new Map<string, Promise<void>>();

	constructor(options: McpManagerOptions) {
		this.clientFactory = options.clientFactory;
		this.toolsCacheTtlMs =
			options.toolsCacheTtlMs ?? DEFAULT_TOOLS_CACHE_TTL_MS;
	}

	async registerServer(registration: McpServerRegistration): Promise<void> {
		await this.runExclusive(registration.name, async () => {
			const existing = this.servers.get(registration.name);
			if (!existing) {
				this.servers.set(registration.name, {
					registration: { ...registration },
					status: "disconnected",
					updatedAt: nowMs(),
				});
				return;
			}

			const didTransportChange =
				JSON.stringify(existing.registration.transport) !==
				JSON.stringify(registration.transport);
			// A client snapshots the timeout at construction. Preserve an
			// unconfigured or malformed value as distinct from an explicit default
			// because stdio initialize uses its default connect budget only when
			// the timeout is not explicitly configured.
			const didTimeoutChange =
				isMcpTimeoutConfigured(existing.registration.timeoutSeconds) !==
					isMcpTimeoutConfigured(registration.timeoutSeconds) ||
				resolveMcpTimeoutSeconds(existing.registration.timeoutSeconds) !==
					resolveMcpTimeoutSeconds(registration.timeoutSeconds);
			existing.registration = { ...registration };
			existing.updatedAt = nowMs();

			if (didTransportChange || didTimeoutChange) {
				await this.disconnectState(existing);
				existing.client = undefined;
				existing.toolCache = undefined;
				existing.toolCacheUpdatedAt = undefined;
			}
		});
	}

	async unregisterServer(serverName: string): Promise<void> {
		await this.runExclusive(serverName, async () => {
			const state = this.requireServer(serverName);
			await this.disconnectState(state);
			this.servers.delete(serverName);
		});
	}

	async connectServer(serverName: string): Promise<void> {
		await this.runExclusive(serverName, async () => {
			const state = this.requireServer(serverName);
			await this.connectState(state);
		});
	}

	async disconnectServer(serverName: string): Promise<void> {
		await this.runExclusive(serverName, async () => {
			const state = this.requireServer(serverName);
			await this.disconnectState(state);
		});
	}

	async setServerDisabled(
		serverName: string,
		disabled: boolean,
	): Promise<void> {
		await this.runExclusive(serverName, async () => {
			const state = this.requireServer(serverName);
			state.registration = {
				...state.registration,
				disabled,
			};
			state.updatedAt = nowMs();
			if (disabled) {
				await this.disconnectState(state);
			}
		});
	}

	listServers(): readonly McpServerSnapshot[] {
		return [...this.servers.values()]
			.map((state) => ({
				name: state.registration.name,
				status: state.status,
				disabled: state.registration.disabled === true,
				lastError: state.lastError,
				toolCount: state.toolCache?.length ?? 0,
				updatedAt: state.updatedAt,
				metadata: state.registration.metadata,
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	async listTools(serverName: string): Promise<readonly McpToolDescriptor[]> {
		const state = this.requireServer(serverName);
		const fetchedAt = state.toolCacheUpdatedAt ?? 0;
		if (state.toolCache && nowMs() - fetchedAt <= this.toolsCacheTtlMs) {
			return state.toolCache;
		}
		return this.refreshTools(serverName);
	}

	async refreshTools(
		serverName: string,
	): Promise<readonly McpToolDescriptor[]> {
		return this.runExclusive(serverName, async () => {
			const state = this.requireServer(serverName);
			const client = await this.ensureConnectedClient(state);
			const tools = await this.guardClient(state, "tools/list", () => client.listTools());
			const cloned = cloneTools(tools);
			state.toolCache = cloned;
			state.toolCacheUpdatedAt = nowMs();
			state.updatedAt = nowMs();
			return cloned;
		});
	}

	async callTool(request: McpToolCallRequest): Promise<McpToolCallResult> {
		return this.runExclusive(request.serverName, async () => {
			request.context?.signal?.throwIfAborted();
			const state = this.requireServer(request.serverName);
			const client = await this.ensureConnectedClient(state);
			state.updatedAt = nowMs();
			request.context?.signal?.throwIfAborted();
			return this.guardClient(state, "tools/call", () => client.callTool({
				name: request.toolName,
				arguments: request.arguments,
				context: request.context,
			}));
		});
	}

	async readResource(
		request: McpResourceReadRequest,
	): Promise<McpResourceReadResult> {
		const current = this.requireServer(request.serverName);
		const client =
			current.status === "connected" &&
			current.client &&
			!current.registration.disabled
				? current.client
				: await this.runExclusive(request.serverName, async () =>
						this.ensureConnectedClient(this.requireServer(request.serverName)),
					);
		this.requireServer(request.serverName).updatedAt = nowMs();
		if (!client.readResource) {
			throw new Error(
				`MCP server "${request.serverName}" client does not support reading resources.`,
			);
		}
		request.context?.signal?.throwIfAborted();
		const read = client.readResource.bind(client);
		return this.guardClient(current, "resources/read", () => read({
			uri: request.uri,
			context: request.context,
		}), client);
	}

	async dispose(): Promise<void> {
		const names = [...this.servers.keys()];
		// One wedged server (e.g. a stdio child that never exits) must not stop
		// the remaining servers from being disconnected.
		const errors: unknown[] = [];
		for (const name of names) {
			try {
				await this.unregisterServer(name);
			} catch (error) {
				errors.push(error);
			}
		}
		if (errors.length > 0) {
			throw new AggregateError(errors, "MCP manager dispose failed");
		}
	}

	private async ensureConnectedClient(
		state: ManagedServerState,
	): Promise<McpServerClient> {
		await this.connectState(state);
		if (!state.client) {
			throw new Error(
				`MCP server "${state.registration.name}" does not have an initialized client.`,
			);
		}
		return state.client;
	}

	private async connectState(state: ManagedServerState): Promise<void> {
		if (state.registration.disabled) {
			throw new Error(
				`MCP server "${state.registration.name}" is disabled and cannot be connected.`,
			);
		}
		if (state.status === "connected" && state.client) {
			return;
		}
		state.status = "connecting";
		state.updatedAt = nowMs();
		let client = state.client;
		try {
			if (!client) {
				const creating = Promise.resolve().then(() => this.clientFactory(state.registration));
				try {
					client = await bounded("MCP " + state.registration.name + " client creation", 30_000, () => creating);
				} catch (error) {
					// If a factory returns after its deadline, dispose that abandoned client.
					if (error instanceof McpWatchdogError) {
						void creating.then(late => bounded("MCP late client cleanup", CLEANUP_DEADLINE_MS, () => late.disconnect())).catch(() => {});
					}
					throw error;
				}
			}
			// Ownership transfers before connect: a failed initialize must still
			// be reachable for cleanup, retry, and manager disposal.
			const connectingClient = client;
			state.client = connectingClient;
			await bounded("MCP " + state.registration.name + " connect", this.operationDeadline(state), () => connectingClient.connect());
			state.status = "connected";
			state.lastError = undefined;
			state.updatedAt = nowMs();
		} catch (error) {
			if (client) {
				const failedClient = client;
				try {
					await bounded("MCP " + state.registration.name + " cleanup", CLEANUP_DEADLINE_MS, () => failedClient.disconnect());
				} catch {
					state.client = undefined;
				}
			}
			if (error instanceof McpWatchdogError) state.client = undefined;
			state.status = "disconnected";
			state.lastError = error instanceof Error ? error.message : String(error);
			state.updatedAt = nowMs();
			throw error;
		}
	}

	private async disconnectState(state: ManagedServerState): Promise<void> {
		if (!state.client) {
			state.status = "disconnected";
			state.updatedAt = nowMs();
			return;
		}

		try {
			const client = state.client;
			await bounded("MCP " + state.registration.name + " disconnect", CLEANUP_DEADLINE_MS, () => client.disconnect());
		} catch (error) {
			state.client = undefined;
			state.toolCache = undefined;
			state.toolCacheUpdatedAt = undefined;
			state.lastError = error instanceof Error ? error.message : String(error);
			throw error;
		} finally {
			state.status = "disconnected";
			state.updatedAt = nowMs();
		}
	}

	private operationDeadline(state: ManagedServerState): number {
		// Honour the configured protocol budget plus a little time for transport cleanup.
		return Math.max(65_000, resolveMcpTimeoutSeconds(state.registration.timeoutSeconds) * 1000 + 5000);
	}

	private async guardClient<T>(state: ManagedServerState, stage: string, work: () => Promise<T>, client = state.client): Promise<T> {
		try {
			return await bounded("MCP " + state.registration.name + " " + stage, this.operationDeadline(state), work);
		} catch (error) {
			if (error instanceof McpWatchdogError && state.client === client) {
				state.client = undefined;
				state.status = "disconnected";
				state.toolCache = undefined;
				state.toolCacheUpdatedAt = undefined;
				state.lastError = error.message;
				state.updatedAt = nowMs();
				if (client) await bounded("MCP timed-out client cleanup", CLEANUP_DEADLINE_MS, () => client.disconnect()).catch(() => {});
			}
			throw error;
		}
	}

	private requireServer(serverName: string): ManagedServerState {
		const state = this.servers.get(serverName);
		if (!state) {
			throw new Error(`Unknown MCP server: ${serverName}`);
		}
		return state;
	}

	private async runExclusive<T>(
		serverName: string,
		operation: () => Promise<T>,
	): Promise<T> {
		const previous = this.operationLocks.get(serverName) ?? Promise.resolve();
		let releaseCurrent: (() => void) | undefined;
		const current = new Promise<void>((resolve) => {
			releaseCurrent = resolve;
		});
		const queued = previous.catch(() => undefined).then(() => current);
		this.operationLocks.set(serverName, queued);

		await previous.catch(() => undefined);
		try {
			return await operation();
		} finally {
			releaseCurrent?.();
			const lock = this.operationLocks.get(serverName);
			if (lock === queued) {
				this.operationLocks.delete(serverName);
			}
		}
	}
}
