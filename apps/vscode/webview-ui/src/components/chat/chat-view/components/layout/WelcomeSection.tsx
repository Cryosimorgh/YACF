// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type React from "react"
import HistoryPreview from "@/components/history/HistoryPreview"
import HomeHeader from "@/components/welcome/HomeHeader"
import { SuggestedTasks } from "@/components/welcome/SuggestedTasks"
import type { WelcomeSectionProps } from "../../types/chatTypes"

export const WelcomeSection: React.FC<WelcomeSectionProps> = ({ showHistoryView, taskHistory, shouldShowQuickWins }) => (
	<div className="flex flex-col flex-1 w-full min-h-0">
		<div className="overflow-y-auto flex flex-col pb-2.5">
			<HomeHeader shouldShowQuickWins={shouldShowQuickWins} />
			{taskHistory.length > 0 && <HistoryPreview showHistoryView={showHistoryView} />}
		</div>
		<SuggestedTasks shouldShowQuickWins={shouldShowQuickWins} />
	</div>
)
