import { Mode } from "@shared/storage/types"
import { RimeforgeAccountInfoCard } from "../RimeforgeAccountInfoCard"
import RimeforgeModelPicker from "../RimeforgeModelPicker"

/**
 * Props for the RimeforgeProvider component
 */
interface RimeforgeProviderProps {
	showModelOptions: boolean
	isPopup?: boolean
	currentMode: Mode
	initialModelTab?: "recommended" | "free"
}

/**
 * The Rimeforge provider configuration component
 */
export const RimeforgeProvider = ({ showModelOptions, isPopup, currentMode, initialModelTab }: RimeforgeProviderProps) => {
	return (
		<div>
			{/* Rimeforge Account Info Card */}
			<div style={{ marginBottom: 14, marginTop: 4 }}>
				<RimeforgeAccountInfoCard />
			</div>

			{showModelOptions && (
				<RimeforgeModelPicker
					currentMode={currentMode}
					initialTab={initialModelTab}
					isPopup={isPopup}
					showProviderRouting={true}
				/>
			)}
		</div>
	)
}
