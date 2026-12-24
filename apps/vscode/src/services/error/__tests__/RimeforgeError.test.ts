import { describe, it } from "bun:test"
import "should"
import { RimeforgeError, RimeforgeErrorType } from "../RimeforgeError"

describe("RimeforgeError", () => {
	describe("getErrorType", () => {
		it("should return QuotaExceeded when code is INFERENCE_CAP_ERROR", () => {
			const err = new RimeforgeError({ message: "Inference cap reached", code: "INFERENCE_CAP_ERROR" })
			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.QuotaExceeded)
		})

		it("should return Entitlement for the SDK RimeforgePass subscription message", () => {
			const err = new RimeforgeError(
				"No access to RimeforgePass subscription models yet. Subscribe to RimeforgePass, the low cost open weights model coding plan:",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.Entitlement)
		})

		it("should return Entitlement for the SDK RimeforgePass subscription message with a different app URL", () => {
			const err = new RimeforgeError(
				"No access to RimeforgePass subscription models yet. Subscribe to RimeforgePass, the low cost open weights model coding plan:",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.Entitlement)
		})

		it("should return Entitlement for the raw required-plan message", () => {
			const err = new RimeforgeError("403 Error 403: the user is not subscribed to required model plan")

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.Entitlement)
		})

		it("should classify the SDK org individual subscription message separately", () => {
			const err = new RimeforgeError(
				"Organization accounts cannot use RimeforgePass subscriptions. Go to /account -> change account to switch to your personal account for RimeforgePass",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.OrgRimeforgePassRestriction)
		})

		it("should classify the raw organization individual subscription message separately", () => {
			const err = new RimeforgeError(
				"403 Error 403: organization accounts cannot use individual model inference subscriptions",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.OrgRimeforgePassRestriction)
		})

		it("should classify RimeforgePass period limit messages separately", () => {
			const err = new RimeforgeError(
				"You have reached your weekly Rimeforgepass limit. The limit resets in 7d, please try again later.",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.RimeforgePassLimit)
		})

		it("should classify nested RimeforgePass period limit messages separately", () => {
			const err = new RimeforgeError({
				message: "403 Error 403",
				error: {
					message:
						"You have reached your monthly RimeforgePass limit. The limit resets in 12h, please try again later.",
				},
			})

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.RimeforgePassLimit)
		})

		it("should classify daily Rimeforge free model limits separately", () => {
			const err = new RimeforgeError(
				"Error: Error 429: Daily free limit reached on model deepseek/deepseek-v4-flash. Try again in 23h 59m",
			)

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.RimeforgeFreeModelLimit)
		})

		it("should classify the host-stamped promotion-ended code as RimeforgeFreePromotionEnded", () => {
			// reshapeErrorForWebview stamps this code when the active model is a
			// retired rimeforge-free/ id (see message-translator).
			const err = new RimeforgeError({
				message: "Model not found",
				code: "rimeforge_free_promotion_ended",
			})

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.RimeforgeFreePromotionEnded)
		})

		it("should classify model-not-found for a rimeforge-free model as RimeforgeFreePromotionEnded", () => {
			const err = new RimeforgeError({ message: "Error 404: Model not found" }, "rimeforge-free/glm-5")

			RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.RimeforgeFreePromotionEnded)
		})

		it("should prefer RimeforgeFreePromotionEnded over Auth for a 404 with a rimeforge-free model", () => {
			// A 404 falls inside the generic 401-428 auth-status range; the
			// promotion-ended classification must win.
			const err = new RimeforgeError({ message: "Error 404: Model not found", status: 404 }, "rimeforge-free/glm-5")

			const result = RimeforgeError.getErrorType(err)
			result!.should.equal(RimeforgeErrorType.RimeforgeFreePromotionEnded)
		})

		it("should keep model-not-found for a non-free model on the generic path", () => {
			const err = new RimeforgeError({ message: "Error 404: Model not found", status: 404 }, "deepseek/deepseek-v4-flash")

			const result = RimeforgeError.getErrorType(err)
			;(result !== RimeforgeErrorType.RimeforgeFreePromotionEnded).should.be.true()
		})

		it("should not classify unrelated rimeforge-free errors as RimeforgeFreePromotionEnded", () => {
			const err = new RimeforgeError({ message: "Network error: socket hang up" }, "rimeforge-free/glm-5")

			const result = RimeforgeError.getErrorType(err)
			;(result !== RimeforgeErrorType.RimeforgeFreePromotionEnded).should.be.true()
		})

		describe("HTTP status", () => {
			// A BYOK provider answering with a bare status: the message carries
			// no auth / rate-limit wording, so the status alone decides.
			const withStatus = (status: number, message = `Request failed with status code ${status}`) =>
				new RimeforgeError({ message, status }, "qwen3-coder", "openai-compatible")

			it("classifies 401 and 403 as Auth", () => {
				for (const status of [401, 403]) {
					RimeforgeError.getErrorType(withStatus(status))!.should.equal(RimeforgeErrorType.Auth)
				}
			})

			it("leaves 407 on the generic row: the proxy rejected credentials, not the provider", () => {
				;(RimeforgeError.getErrorType(withStatus(407)) === undefined).should.be.true()
			})

			it("classifies 402 as Balance, not Auth", () => {
				RimeforgeError.getErrorType(withStatus(402))!.should.equal(RimeforgeErrorType.Balance)
			})

			it("classifies 404, 405 and 410 as NotFound, not Auth", () => {
				for (const status of [404, 405, 410]) {
					RimeforgeError.getErrorType(withStatus(status))!.should.equal(RimeforgeErrorType.NotFound)
				}
			})

			it("leaves 400, 413 and 422 unclassified so the generic row shows the real status", () => {
				for (const status of [400, 413, 422]) {
					;(RimeforgeError.getErrorType(withStatus(status)) === undefined).should.be.true()
				}
			})

			it("still classifies 429 by its rate-limit wording", () => {
				RimeforgeError.getErrorType(withStatus(429, "Error 429: Too many requests"))!.should.equal(
					RimeforgeErrorType.RateLimit,
				)
			})

			it("lets the HTTP status override axios' ERR_BAD_REQUEST code", () => {
				// axios stamps ERR_BAD_REQUEST on every 4xx; a 404 carrying it is
				// still a not-found answer.
				const err = new RimeforgeError({
					message: "Request failed with status code 404",
					status: 404,
					code: "ERR_BAD_REQUEST",
				})

				RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.NotFound)
			})

			it("keeps ERR_BAD_REQUEST without a status as Auth", () => {
				const err = new RimeforgeError({ message: "Request failed", code: "ERR_BAD_REQUEST" })

				RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.Auth)
			})

			it("keeps message-based auth detection for status-less errors", () => {
				RimeforgeError.getErrorType(new RimeforgeError("Invalid API key"))!.should.equal(RimeforgeErrorType.Auth)
			})

			it("keeps message-based auth detection for statuses outside the dedicated sets", () => {
				// Gemini answers an invalid key with HTTP 400, not 401; only the
				// wording identifies it as a credential problem.
				const err = new RimeforgeError(
					{ message: "API key not valid. Please pass a valid API key.", status: 400 },
					"gemini-2.5-pro",
					"gemini",
				)

				RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.Auth)
			})

			it("classifies a serialized 404 payload parsed by the webview as NotFound", () => {
				// llama-swap answers 404 for a model id it no longer serves.
				const payload = JSON.stringify({
					message: 'model "qwen3-coder" not found',
					status: 404,
					providerId: "openai-compatible",
				})

				const err = RimeforgeError.parse(payload)!
				RimeforgeError.getErrorType(err)!.should.equal(RimeforgeErrorType.NotFound)
				err.isErrorType(RimeforgeErrorType.Auth).should.be.false()
			})
		})
	})
})
