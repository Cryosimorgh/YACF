// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { Mode } from "@shared/storage/types"
import styled from "styled-components"
import { YacfApiProfiles } from "./YacfApiProfiles"

interface ApiOptionsProps {
	showModelOptions: boolean
	apiErrorMessage?: string
	modelIdErrorMessage?: string
	isPopup?: boolean
	currentMode: Mode
	initialModelTab?: "recommended" | "free"
}

export const DROPDOWN_Z_INDEX = 100
export const DropdownContainer = styled.div<{ zIndex?: number }>`
	position: relative;
	z-index: ${(props) => props.zIndex || DROPDOWN_Z_INDEX};
	& vscode-dropdown::part(listbox) {
		position: absolute !important;
		top: 100% !important;
		bottom: auto !important;
	}
`

declare module "vscode" {
	interface LanguageModelChatSelector {
		vendor?: string
		family?: string
		version?: string
		id?: string
	}
}

const ApiOptions = ({ apiErrorMessage, modelIdErrorMessage }: ApiOptionsProps) => (
	<div>
		<p className="text-sm font-semibold">Custom OpenAI-compatible API</p>
		<YacfApiProfiles />
		{apiErrorMessage && <p role="alert">{apiErrorMessage}</p>}
		{modelIdErrorMessage && <p role="alert">{modelIdErrorMessage}</p>}
	</div>
)

export default ApiOptions
