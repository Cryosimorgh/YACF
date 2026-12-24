// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { VSCodeButton, VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { RimeforgeAuthStatus } from "@/components/account/RimeforgeAuthStatus"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useRimeforgeSignIn } from "@/context/RimeforgeAuthContext"
import RimeForgeLogo from "../../assets/RimeForgeLogo"
import { RimeforgePassWelcomeCallout } from "./RimeforgePassCard"

// export const AccountWelcomeView = () => (
// 	<div className="flex flex-col items-center pr-3 gap-2.5">
// 		<RimeForgeLogo className="size-16 mb-4" />
export const AccountWelcomeView = () => {
	const { environment } = useExtensionState()
	const { isLoginLoading, authStatusMessage, handleSignIn } = useRimeforgeSignIn()

	return (
		<div className="flex flex-col items-center gap-2.5">
			<RimeForgeLogo className="size-16 mb-4" environment={environment} />

			<p>
				Sign up for an account to get access to the latest models, billing dashboard to view usage and credits, and more
				upcoming features.
			</p>

			<RimeforgePassWelcomeCallout />

			<VSCodeButton className="w-full mb-4" disabled={isLoginLoading} onClick={handleSignIn}>
				Sign up with Rimeforge
				{isLoginLoading && (
					<span className="ml-1 animate-spin">
						<span className="codicon codicon-refresh" />
					</span>
				)}
			</VSCodeButton>

			<RimeforgeAuthStatus message={authStatusMessage} />

			<p className="text-(--vscode-descriptionForeground) text-xs text-center m-0">
				By continuing, you agree to the <VSCodeLink href="https://rimeforge.bot/tos">Terms of Service</VSCodeLink> and{" "}
				<VSCodeLink href="https://rimeforge.bot/privacy">Privacy Policy.</VSCodeLink>
			</p>
		</div>
	)
}
