import { EmptyRequest } from "@shared/proto/rimeforge/common"
import { RimeforgeRecommendedModel, RimeforgeRecommendedModelsResponse } from "@shared/proto/rimeforge/models"
import type { Controller } from "../index"
import { refreshRimeforgeRecommendedModels } from "./refreshRimeforgeRecommendedModels"

export async function refreshRimeforgeRecommendedModelsRpc(
	_controller: Controller,
	_request: EmptyRequest,
): Promise<RimeforgeRecommendedModelsResponse> {
	const models = await refreshRimeforgeRecommendedModels()
	return RimeforgeRecommendedModelsResponse.create({
		recommended: models.recommended.map((model) =>
			RimeforgeRecommendedModel.create({
				id: model.id,
				name: model.name,
				description: model.description,
				tags: model.tags,
			}),
		),
		free: models.free.map((model) =>
			RimeforgeRecommendedModel.create({
				id: model.id,
				name: model.name,
				description: model.description,
				tags: model.tags,
			}),
		),
		rimeforgePass: (models.rimeforgePass ?? []).map((model) =>
			RimeforgeRecommendedModel.create({
				id: model.id,
				name: model.name,
				description: model.description,
				tags: model.tags,
			}),
		),
		rimeforgeCloud: (models.rimeforgeCloud ?? []).map((model) =>
			RimeforgeRecommendedModel.create({
				id: model.id,
				name: model.name,
				description: model.description,
				tags: model.tags,
			}),
		),
	})
}
