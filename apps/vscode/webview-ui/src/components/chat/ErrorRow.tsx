// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { RimeforgeMessage } from "@shared/ExtensionMessage"
import { memo } from "react"
import { RimeforgeAuthStatus } from "@/components/account/RimeforgeAuthStatus"
import CreditLimitError from "@/components/chat/CreditLimitError"
import EntitlementError from "@/components/chat/EntitlementError"
import OrgRimeforgePassRestrictionError from "@/components/chat/OrgRimeforgePassRestrictionError"
import RimeforgeFreeModelLimitError from "@/components/chat/RimeforgeFreeModelLimitError"
import RimeforgeFreePromotionEndedError from "@/components/chat/RimeforgeFreePromotionEndedError"
import RimeforgePassLimitError from "@/components/chat/RimeforgePassLimitError"
import SpendLimitError from "@/components/chat/SpendLimitError"
import { Button } from "@/components/ui/button"
import { useRimeforgeAuth, useRimeforgeSignIn } from "@/context/RimeforgeAuthContext"
import { MODEL_NOT_FOUND_GUIDANCE, RimeforgeError, RimeforgeErrorType } from "../../../../src/services/error/RimeforgeError"

const _errorColor = "var(--vscode-errorForeground)"

interface ErrorRowProps {
	message: RimeforgeMessage
	errorType: "error" | "mistake_limit_reached" | "diff_error" | "rimeforgeignore_error"
	apiRequestFailedMessage?: string
	apiReqStreamingFailedMessage?: string
	retryFailedRequest?: () => Promise<boolean>
}

const ErrorRow = memo((props: ErrorRowProps) => {
	const { message, errorType, apiRequestFailedMessage, apiReqStreamingFailedMessage, retryFailedRequest } = props
	const { rimeforgeUser } = useRimeforgeAuth()
	const rawApiError = apiRequestFailedMessage || apiReqStreamingFailedMessage

	const { isLoginLoading, authStatusMessage, handleSignIn } = useRimeforgeSignIn()

	const renderErrorContent = () => {
		switch (errorType) {
			case "error":
			case "mistake_limit_reached":
				// Handle API request errors with special error parsing
				if (rawApiError) {
					// FIXME: RimeforgeError parsing should not be applied to non-Rimeforge providers, but it seems we're using rimeforgeErrorMessage below in the default error display
					const rimeforgeError = RimeforgeError.parse(rawApiError)
					const errorMessage = rimeforgeError?._error?.message || rimeforgeError?.message || rawApiError
					const requestId = rimeforgeError?._error?.request_id
					const providerId = rimeforgeError?.providerId || rimeforgeError?._error?.providerId
					// Deliberately narrower than the shared isRimeforgeManagedProvider (which
					// also matches rimeforge-pass): only usage-billing errors get the credit
					// and login prompts below.
					const isRimeforgeUsageBillingProvider = providerId === "rimeforge"
					const errorCode = rimeforgeError?._error?.code

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.Balance)) {
						const errorDetails = rimeforgeError._error?.details
						if (isRimeforgeUsageBillingProvider || errorDetails?.buy_credits_url) {
							return (
								<CreditLimitError
									buyCreditsUrl={errorDetails?.buy_credits_url}
									currentBalance={errorDetails?.current_balance}
									message={errorDetails?.message}
									retryFailedRequest={retryFailedRequest}
									totalPromotions={errorDetails?.total_promotions}
									totalSpent={errorDetails?.total_spent}
								/>
							)
						}
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.SpendLimit)) {
						const d = rimeforgeError._error?.details
						return (
							<SpendLimitError
								budgetPeriod={d?.budget_period}
								limitUsd={d?.limit_usd}
								message={d?.message || errorMessage}
								resetsAt={d?.resets_at}
								spentUsd={d?.spent_usd}
							/>
						)
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.Entitlement)) {
						const detailMessage = rimeforgeError?._error?.details?.message || errorMessage
						return <EntitlementError message={detailMessage} retryFailedRequest={retryFailedRequest} />
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.OrgRimeforgePassRestriction)) {
						return <OrgRimeforgePassRestrictionError />
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.RimeforgePassLimit)) {
						const detailMessage = rimeforgeError?._error?.details?.message || errorMessage
						return <RimeforgePassLimitError message={detailMessage} />
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.RimeforgeFreeModelLimit)) {
						const detailMessage = rimeforgeError?._error?.details?.message || errorMessage
						return <RimeforgeFreeModelLimitError message={detailMessage} />
					}

					// A retired free model answers model-not-found once its promotion
					// ends — dedicated copy plus a route into the model picker,
					// since retrying the deleted model can never succeed.
					if (rimeforgeError?.isErrorType(RimeforgeErrorType.RimeforgeFreePromotionEnded)) {
						return <RimeforgeFreePromotionEndedError />
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.RateLimit)) {
						return (
							<p className="m-0 whitespace-pre-wrap text-error wrap-anywhere">
								{errorMessage}
								{requestId && <div>Request ID: {requestId}</div>}
							</p>
						)
					}

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.QuotaExceeded)) {
						const detailMessage = rimeforgeError?._error?.details?.message || errorMessage
						return <p className="m-0 whitespace-pre-wrap text-error wrap-anywhere">{detailMessage}</p>
					}

					// A 404/405/410 is the server saying the model id or endpoint
					// path does not exist. The host already appends this guidance
					// when it can recognise the message text; add it here only
					// when the status alone carried the verdict.
					const notFoundGuidance =
						rimeforgeError?.isErrorType(RimeforgeErrorType.NotFound) &&
						!errorMessage.includes(MODEL_NOT_FOUND_GUIDANCE)
							? `The model or endpoint was not found. ${MODEL_NOT_FOUND_GUIDANCE}`
							: undefined

					if (rimeforgeError?.isErrorType(RimeforgeErrorType.Auth) && isRimeforgeUsageBillingProvider) {
						return !rimeforgeUser ? (
							// User is using Rimeforge provider and is not logged in
							<div className="flex flex-col gap-3">
								<div className="flex items-center justify-center rounded border border-neutral-500/30 bg-vscode-editor-background p-6 text-center text-vscode-foreground">
									Whoops looks like you're logged out – click below to sign in
								</div>
								<Button className="w-full" disabled={isLoginLoading} onClick={handleSignIn}>
									Sign in to provider
									{isLoginLoading && (
										<span className="ml-1 animate-spin">
											<span className="codicon codicon-refresh" />
										</span>
									)}
								</Button>
								<RimeforgeAuthStatus message={authStatusMessage} />
							</div>
						) : (
							// Don't show sign in button after the user has logged in, just ask them to retry
							<div className="mt-4">
								<span className="text-description">(Click "Retry" below)</span>
							</div>
						)
					}

					return (
						<p className="m-0 whitespace-pre-wrap text-error wrap-anywhere flex flex-col gap-3">
							{/* Display the well-formatted error extracted from the RimeforgeError instance */}

							<header>
								{providerId && <span className="uppercase">[{providerId}] </span>}
								{errorCode && <span>{errorCode}</span>}
								{errorMessage}
								{requestId && <div>Request ID: {requestId}</div>}
							</header>

							{notFoundGuidance && <div>{notFoundGuidance}</div>}

							{/* Windows Powershell Issue */}
							{errorMessage?.toLowerCase()?.includes("powershell") && (
								<div>
									It seems like you're having Windows PowerShell issues, please see this{" "}
									<a
										className="underline text-inherit"
										href="https://github.com/rimeforge/rimeforge/wiki/TroubleShooting-%E2%80%90-%22PowerShell-is-not-recognized-as-an-internal-or-external-command%22">
										troubleshooting guide
									</a>
									.
								</div>
							)}

							{/* Display raw API error if different from parsed error message */}
							{errorMessage !== rawApiError && <div>{rawApiError}</div>}
						</p>
					)
				}

				// Regular error message
				return (
					<p className="m-0 mt-0 whitespace-pre-wrap text-error wrap-anywhere">
						{message.text
							?.replace(/^Rimeforge ran into (?=\d+ errors in a row and stopped the task\.)/, "RimeForge ran into ")
							.replace(
								/Send a message to give Rimeforge guidance and continue the task\.$/,
								"Send a message to give RimeForge guidance and continue the task.",
							)}
					</p>
				)

			case "diff_error":
				return (
					<div className="flex flex-col p-2 rounded text-xs opacity-80 bg-quote text-foreground">
						<div>The model used search patterns that don't match anything in the file. Retrying...</div>
					</div>
				)

			case "rimeforgeignore_error":
				return (
					<div className="flex flex-col p-2 rounded text-xs opacity-80 bg-quote text-foreground">
						<div>
							RimeForge tried to access <code>{message.text}</code> which is blocked by the workspace ignore file.
						</div>
					</div>
				)

			default:
				return null
		}
	}

	// For diff_error and rimeforgeignore_error, we don't show the header separately
	if (errorType === "diff_error" || errorType === "rimeforgeignore_error") {
		return renderErrorContent()
	}

	// For other error types, show header + content
	return renderErrorContent()
})

export default ErrorRow
