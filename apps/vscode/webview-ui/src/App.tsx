// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import ChatView from "./components/chat/ChatView"
import HistoryView from "./components/history/HistoryView"
import McpView from "./components/mcp/configuration/McpConfigurationView"
import SettingsView from "./components/settings/SettingsView"
import WelcomeView from "./components/welcome/WelcomeView"
import WorkspaceTrustView from "./components/welcome/WorkspaceTrustView"
import WorktreesView from "./components/worktrees/WorktreesView"
import { useExtensionState } from "./context/ExtensionStateContext"
import { Providers } from "./Providers"

const AppContent = () => {
	const {
		didHydrateState,
		showWelcome,
		untrustedWorkspacePath,
		showMcp,
		mcpTab,
		showSettings,
		settingsNavigationRequest,
		showHistory,
		showWorktrees,
		closeMcpView,
		navigateToHistory,
		hideSettings,
		hideHistory,
		hideWorktrees,
		hideAnnouncement,
	} = useExtensionState()
	if (!didHydrateState) return <div role="status" className="p-3 text-sm">Connecting to RimeForge…</div>
	if (showWelcome) return <WelcomeView />
	if (untrustedWorkspacePath) return <WorkspaceTrustView path={untrustedWorkspacePath} />
	return (
		<div className="flex h-screen w-full flex-col">
			{showSettings && <SettingsView navigationRequest={settingsNavigationRequest} onDone={hideSettings} />}
			{showHistory && <HistoryView onDone={hideHistory} />}
			{showMcp && <McpView initialTab={mcpTab} onDone={closeMcpView} />}
			{showWorktrees && <WorktreesView onDone={hideWorktrees} />}
			<ChatView
				hideAnnouncement={hideAnnouncement}
				isHidden={showSettings || showHistory || showMcp || showWorktrees}
				showAnnouncement={false}
				showHistoryView={navigateToHistory}
			/>
		</div>
	)
}
const App = () => (
	<Providers>
		<AppContent />
	</Providers>
)
export default App
