// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import { BooleanRequest } from "@shared/proto/rimeforge/common"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { memo, useState } from "react"
import RimeForgeMark from "@/assets/RimeForgeMark"
import ApiOptions from "@/components/settings/ApiOptions"
import LocalModelsSection from "@/components/settings/sections/LocalModelsSection"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "@/services/grpc-client"
import { validateApiConfiguration } from "@/utils/validate"

const WelcomeView = memo(() => {
	const { apiConfiguration, mode } = useExtensionState()
	const error = validateApiConfiguration(mode, apiConfiguration)
	const [showLocalModels, setShowLocalModels] = useState(false)
	return (
		<div className="fixed inset-0 overflow-auto p-5 flex flex-col gap-3">
			<RimeForgeMark />
			<h2 className="text-lg font-semibold">RimeForge</h2>
			<p>Configure your own API endpoint, key, model and context window. No account required.</p>
			<VSCodeButton appearance="secondary" onClick={() => setShowLocalModels((visible) => !visible)}>
				{showLocalModels ? "Configure API manually" : "Run local model"}
			</VSCodeButton>
			{showLocalModels ? (
				<LocalModelsSection renderSectionHeader={() => null} />
			) : (
				<ApiOptions currentMode={mode} showModelOptions={true} />
			)}
			{error && <p role="alert">{error}</p>}
			<VSCodeButton
				disabled={!!error}
				onClick={() => {
					void StateServiceClient.setWelcomeViewCompleted(BooleanRequest.create({ value: true }))
				}}>
				Start coding
			</VSCodeButton>
		</div>
	)
})
export default WelcomeView
