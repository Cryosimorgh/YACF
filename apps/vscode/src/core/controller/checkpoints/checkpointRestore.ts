import { CheckpointRestoreRequest } from "@shared/proto/rimeforge/checkpoints"
import { Empty } from "@shared/proto/rimeforge/common"
import { RimeforgeCheckpointRestore } from "../../../shared/WebviewMessage"
import { Controller } from ".."

export async function checkpointRestore(controller: Controller, request: CheckpointRestoreRequest): Promise<Empty> {
	const sdkRestoreCheckpoint = (
		controller as Controller & {
			restoreCheckpoint?: (input: { checkpointRunCount: number; restoreType: RimeforgeCheckpointRestore }) => Promise<void>
		}
	).restoreCheckpoint
	if (sdkRestoreCheckpoint) {
		if (request.number) {
			await sdkRestoreCheckpoint.call(controller, {
				checkpointRunCount: Number(request.number),
				restoreType: request.restoreType as RimeforgeCheckpointRestore,
			})
		}
		return Empty.create({})
	}

	return Empty.create({})
}
