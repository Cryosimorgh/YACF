// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import RimeForgeMark from "@/assets/RimeForgeMark"
interface HomeHeaderProps {
	shouldShowQuickWins?: boolean
}
const HomeHeader = (_props: HomeHeaderProps) => (
	<div className="flex flex-col items-center gap-3 my-7 px-4 text-center">
		<RimeForgeMark />
		<h1 className="m-0 text-xl font-bold">RimeForge</h1>
		<p className="text-description">Local coding agent · Custom API · Automatic context compression</p>
	</div>
)
export default HomeHeader
