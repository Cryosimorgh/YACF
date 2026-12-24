import { credentials } from "@grpc/grpc-js"
import { AccountServiceClient } from "@rimeforge-grpc/account"
import { BrowserServiceClient } from "@rimeforge-grpc/browser"
import { CheckpointsServiceClient } from "@rimeforge-grpc/checkpoints"
import { CommandsServiceClient } from "@rimeforge-grpc/commands"
import { FileServiceClient } from "@rimeforge-grpc/file"
import { McpServiceClient } from "@rimeforge-grpc/mcp"
import { ModelsServiceClient } from "@rimeforge-grpc/models"
import { SlashServiceClient } from "@rimeforge-grpc/slash"
import { StateServiceClient } from "@rimeforge-grpc/state"
import { TaskServiceClient } from "@rimeforge-grpc/task"
import { UiServiceClient } from "@rimeforge-grpc/ui"
import { WebServiceClient } from "@rimeforge-grpc/web"
import { promisify } from "util"

const serviceRegistry = {
	"rimeforge.AccountService": AccountServiceClient,
	"rimeforge.BrowserService": BrowserServiceClient,
	"rimeforge.CheckpointsService": CheckpointsServiceClient,
	"rimeforge.CommandsService": CommandsServiceClient,
	"rimeforge.FileService": FileServiceClient,
	"rimeforge.McpService": McpServiceClient,
	"rimeforge.ModelsService": ModelsServiceClient,
	"rimeforge.SlashService": SlashServiceClient,
	"rimeforge.StateService": StateServiceClient,
	"rimeforge.TaskService": TaskServiceClient,
	"rimeforge.UiService": UiServiceClient,
	"rimeforge.WebService": WebServiceClient,
} as const

export type ServiceClients = {
	-readonly [K in keyof typeof serviceRegistry]: InstanceType<(typeof serviceRegistry)[K]>
}

export class GrpcAdapter {
	private clients: Partial<ServiceClients> = {}

	constructor(address: string) {
		for (const [name, Client] of Object.entries(serviceRegistry)) {
			this.clients[name as keyof ServiceClients] = new (Client as any)(address, credentials.createInsecure())
		}
	}

	async call(service: keyof ServiceClients, method: string, request: any): Promise<any> {
		const client = this.clients[service]
		if (!client) {
			throw new Error(`No gRPC client registered for service: ${String(service)}`)
		}

		const fn = (client as any)[method]
		if (typeof fn !== "function") {
			throw new Error(`Method ${method} not found on service ${String(service)}`)
		}

		try {
			const fnAsync = promisify(fn).bind(client)
			const response = await fnAsync(request.message)
			return response?.toObject ? response.toObject() : response
		} catch (error) {
			console.error(`[GrpcAdapter] ${service}.${method} failed:`, error)
			throw error
		}
	}

	close(): void {
		for (const client of Object.values(this.clients)) {
			if (client && typeof (client as any).close === "function") {
				;(client as any).close()
			}
		}
	}
}
