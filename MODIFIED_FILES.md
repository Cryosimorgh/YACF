# RimeForge modification record

This fork changes the upstream work identified by revision `fa6a3452b84b64cf6b04c59aebdb42f1386c540a` ([upstream source](https://github.com/rimeforge/rimeforge/tree/fa6a3452b84b64cf6b04c59aebdb42f1386c540a)). The original copyright and Apache-2.0 license are retained. The following repository-relative paths were reported as changed by GitHub's comparison against the fork point at `80efc483f6e6474675f07dd624e10e97d64ed30e`. The inventory describes changes, not ownership of upstream code; Git history records the actual modifications. Deleted files are listed for provenance only.

| Path | Change |
| --- | --- |
| `.github/workflows/cryosimorgh-release-retention.yml` | added |
| `.github/workflows/desktop-test.yml` | modified |
| `.github/workflows/ext-vscode-test-e2e.yml` | modified |
| `.github/workflows/ext-vscode-test.yml` | modified |
| `.github/workflows/sdk-test.yml` | modified |
| `.github/workflows/yacf-format-once.yml` | added |
| `.github/workflows/yacf-vsix.yml` | added |
| `README.md` | modified |
| `apps/vscode/README.marketplace.md` | modified |
| `apps/vscode/README.md` | modified |
| `apps/vscode/assets/icons/rimeforge-bot.svg` | modified |
| `apps/vscode/assets/icons/icon.png` | modified |
| `apps/vscode/assets/icons/icon.svg` | modified |
| `apps/vscode/assets/icons/rimeforge-activity.svg` | added |
| `apps/vscode/assets/icons/rimeforge-color.svg` | added |
| `apps/vscode/package.json` | modified |
| `apps/vscode/proto/rimeforge/file.proto` | modified |
| `apps/vscode/proto/rimeforge/models.proto` | modified |
| `apps/vscode/proto/rimeforge/task.proto` | modified |
| `apps/vscode/proto/rimeforge/ui.proto` | modified |
| `apps/vscode/scripts/audit-rimeforge-branding.mjs` | added |
| `apps/vscode/scripts/check-rimeforge-assets.mjs` | added |
| `apps/vscode/src/common.ts` | modified |
| `apps/vscode/src/core/controller/file/attachDroppedFile.test.ts` | added |
| `apps/vscode/src/core/controller/file/attachDroppedFile.ts` | added |
| `apps/vscode/src/core/controller/file/installYacfSkill.ts` | added |
| `apps/vscode/src/core/controller/models/manageYacfProfiles.ts` | added |
| `apps/vscode/src/core/controller/models/providerCatalogShared.ts` | modified |
| `apps/vscode/src/core/controller/models/refreshOpenAiModels.ts` | modified |
| `apps/vscode/src/core/controller/state/getStateToPostToWebview.ts` | modified |
| `apps/vscode/src/core/controller/task/askResponse.ts` | modified |
| `apps/vscode/src/core/controller/ui/manageYacfUpdates.ts` | added |
| `apps/vscode/src/core/storage/StateManager.ts` | modified |
| `apps/vscode/src/core/storage/disk.ts` | modified |
| `apps/vscode/src/core/storage/skill-directories.ts` | modified |
| `apps/vscode/src/core/webview/WebviewProvider.ts` | modified |
| `apps/vscode/src/dev/commands/tasks.ts` | modified |
| `apps/vscode/src/extension.ts` | modified |
| `apps/vscode/src/hosts/vscode/VscodeDiffContentProvider.ts` | modified |
| `apps/vscode/src/hosts/vscode/VscodeEditPreview.ts` | modified |
| `apps/vscode/src/hosts/vscode/commit-message-generator.ts` | modified |
| `apps/vscode/src/hosts/vscode/hostbridge/env/debugLog.ts` | modified |
| `apps/vscode/src/hosts/vscode/hostbridge/env/getIdeRedirectUri.ts` | modified |
| `apps/vscode/src/hosts/vscode/hostbridge/window/showMessage.ts` | modified |
| `apps/vscode/src/hosts/vscode/review/VscodeCommentReviewController.ts` | modified |
| `apps/vscode/src/hosts/vscode/rimeforge-desktop-notifications.test.ts` | added |
| `apps/vscode/src/hosts/vscode/rimeforge-desktop-notifications.ts` | added |
| `apps/vscode/src/hosts/vscode/rimeforge-updater.ts` | added |
| `apps/vscode/src/hosts/vscode/terminal/VscodeTerminalRegistry.ts` | modified |
| `apps/vscode/src/integrations/misc/process-files.ts` | modified |
| `apps/vscode/src/registry.ts` | modified |
| `apps/vscode/src/sdk/SdkController.ts` | modified |
| `apps/vscode/src/sdk/builtin-slash-commands.ts` | modified |
| `apps/vscode/src/sdk/rimeforge-session-factory.ts` | modified |
| `apps/vscode/src/sdk/model-catalog/catalog.ts` | modified |
| `apps/vscode/src/sdk/sdk-followup-coordinator.test.ts` | modified |
| `apps/vscode/src/sdk/sdk-followup-coordinator.ts` | modified |
| `apps/vscode/src/sdk/sdk-interaction-coordinator.test.ts` | modified |
| `apps/vscode/src/sdk/sdk-interaction-coordinator.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-config-change-coordinator.test.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-config-change-coordinator.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-event-coordinator.test.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-event-coordinator.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-lifecycle.ts` | modified |
| `apps/vscode/src/sdk/sdk-session-rebuild-scheduler.ts` | modified |
| `apps/vscode/src/sdk/sdk-telemetry.ts` | modified |
| `apps/vscode/src/sdk/telemetry-settings-sync.ts` | modified |
| `apps/vscode/src/sdk/vscode-session-host.ts` | modified |
| `apps/vscode/src/sdk/yacf-profile-policy.test.ts` | added |
| `apps/vscode/src/sdk/yacf-profile-policy.ts` | added |
| `apps/vscode/src/sdk/yacf-reasoning-style.test.ts` | added |
| `apps/vscode/src/sdk/yacf-reasoning-style.ts` | added |
| `apps/vscode/src/sdk/yacf-skill-install.test.ts` | added |
| `apps/vscode/src/sdk/yacf-skill-install.ts` | added |
| `apps/vscode/src/services/cloud/cloudSessionsFeature.ts` | modified |
| `apps/vscode/src/services/feature-flags/index.ts` | modified |
| `apps/vscode/src/services/telemetry/index.ts` | modified |
| `apps/vscode/src/shared/ExtensionMessage.ts` | modified |
| `apps/vscode/src/shared/api.ts` | modified |
| `apps/vscode/src/shared/attachment-types.ts` | added |
| `apps/vscode/src/shared/slashCommands.ts` | modified |
| `apps/vscode/src/shared/storage/state-keys.ts` | modified |
| `apps/vscode/src/shared/storage/storage-context.ts` | modified |
| `apps/vscode/vitest.config.ts` | modified |
| `apps/vscode/webview-ui/src/App.tsx` | modified |
| `apps/vscode/webview-ui/src/CustomPostHogProvider.tsx` | modified |
| `apps/vscode/webview-ui/src/assets/RimeforgeLogoSanta.tsx` | removed |
| `apps/vscode/webview-ui/src/assets/RimeforgeLogoVariable.tsx` | removed |
| `apps/vscode/webview-ui/src/assets/RimeforgeLogoWhite.tsx` | removed |
| `apps/vscode/webview-ui/src/assets/CryosimorghMark.tsx` | added |
| `apps/vscode/webview-ui/src/assets/RimeForgeLogo.tsx` | added |
| `apps/vscode/webview-ui/src/assets/RimeForgeMark.tsx` | added |
| `apps/vscode/webview-ui/src/components/account/AccountWelcomeView.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ChatRow.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ChatTextArea.test.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ChatTextArea.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ChatView.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/CompletionOutputRow.test.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/CompletionOutputRow.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ComposerIconMenu.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/ErrorRow.test.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/ErrorRow.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/FeatureTip.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/GitCompletionControls.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/QuotedMessagePreview.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/SelectionQuote.test.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/SelectionQuote.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/YacfComposerControls.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/auto-approve-menu/AutoApproveModal.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/auto-approve-menu/CompactAutoApprove.tsx` | added |
| `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/InputSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/MessagesArea.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/QueuedPrompts.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/WelcomeSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/components/messages/MessageRenderer.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useChatState.ts` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useMessageHandlers.test.tsx` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useMessageHandlers.ts` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/types/chatTypes.ts` | modified |
| `apps/vscode/webview-ui/src/components/chat/chat-view/utils/dropAttachments.ts` | added |
| `apps/vscode/webview-ui/src/components/chat/chat-view/utils/promptSections.ts` | added |
| `apps/vscode/webview-ui/src/components/chat/chat-view/utils/quoteDraft.ts` | added |
| `apps/vscode/webview-ui/src/components/chat/task-header/TaskHeader.tsx` | modified |
| `apps/vscode/webview-ui/src/components/rimeforge-rules/RimeforgeRulesToggleModal.tsx` | modified |
| `apps/vscode/webview-ui/src/components/common/WhatsNewModal.tsx` | modified |
| `apps/vscode/webview-ui/src/components/onboarding/OnboardingView.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/ApiOptions.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/SettingsView.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/YacfApiProfiles.tsx` | added |
| `apps/vscode/webview-ui/src/components/settings/sections/AboutSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/sections/ApiConfigurationSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/sections/GeneralSettingsSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/settings/sections/TerminalSettingsSection.tsx` | modified |
| `apps/vscode/webview-ui/src/components/ui/alert.stories.tsx` | modified |
| `apps/vscode/webview-ui/src/components/ui/dialog.stories.tsx` | modified |
| `apps/vscode/webview-ui/src/components/ui/select.stories.tsx` | modified |
| `apps/vscode/webview-ui/src/components/welcome/HomeHeader.tsx` | modified |
| `apps/vscode/webview-ui/src/components/welcome/WelcomeView.tsx` | modified |
| `apps/vscode/webview-ui/src/context/RimeforgeAuthContext.tsx` | modified |
| `apps/vscode/webview-ui/src/hooks/useRimeforgePassPromo.ts` | modified |
| `apps/vscode/webview-ui/src/utils/validate.ts` | modified |
| `bun.lock` | modified |
| `docs/rimeforge/composer-git.png` | added |
| `docs/rimeforge/profile-switch.svg` | added |
| `scripts/yacf-reasoning-benchmark.mjs` | added |
| `sdk/packages/agents/src/agent-runtime.test.ts` | modified |
| `sdk/packages/agents/src/agent-runtime.ts` | modified |
| `sdk/packages/core/src/extensions/context/agentic-compaction.ts` | modified |
| `sdk/packages/core/src/extensions/context/compaction-shared.ts` | modified |
| `sdk/packages/core/src/extensions/context/compaction.ts` | modified |
| `sdk/packages/core/src/extensions/context/project-graph-index.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-compaction-policy.test.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-compaction-policy.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-input-projection.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-memory-tools.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-memory.test.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-memory.ts` | added |
| `sdk/packages/core/src/extensions/context/yacf-standing-instructions.ts` | added |
| `sdk/packages/core/src/extensions/tools/definitions.test.ts` | modified |
| `sdk/packages/core/src/extensions/tools/definitions.ts` | modified |
| `sdk/packages/core/src/extensions/tools/presets.test.ts` | modified |
| `sdk/packages/core/src/runtime/capabilities/normalize-runtime-capabilities.ts` | modified |
| `sdk/packages/core/src/runtime/capabilities/runtime-capabilities.ts` | modified |
| `sdk/packages/core/src/runtime/host/local-runtime-host.ts` | modified |
| `sdk/packages/core/src/runtime/host/runtime-host.ts` | modified |
| `sdk/packages/core/src/runtime/orchestration/session-runtime-orchestrator.test.ts` | modified |
| `sdk/packages/core/src/runtime/orchestration/session-runtime-orchestrator.ts` | modified |
| `sdk/packages/core/src/runtime/turn-queue/pending-prompt-service.test.ts` | modified |
| `sdk/packages/core/src/runtime/turn-queue/pending-prompt-service.ts` | modified |
| `sdk/packages/core/src/session/services/tool-result-cache.ts` | modified |
| `sdk/packages/core/src/types/events.ts` | modified |
| `sdk/packages/core/src/types/session.ts` | modified |
| `sdk/packages/shared/src/agents/types.ts` | modified |
| `sdk/packages/shared/src/prompt/rimeforge.test.ts` | modified |
| `sdk/packages/shared/src/prompt/system/act.ts` | modified |
| `sdk/packages/shared/src/prompt/system/yolo.ts` | modified |
| `sdk/packages/shared/src/storage/paths.ts` | modified |

This compliance update also adds NOTICE and MODIFIED_FILES.md, updates both extension READMEs and the root README, and adds package-level notice verification. Further changes must retain existing notices and identify modifications in the affected files where the format permits, with an accompanying record for formats that cannot safely contain comments.

## Internal namespace migration

First-party workspace packages and selected internal paths/symbols were renamed. Commentable modified source files carry a modification notice; the following paths are the accompanying inventory for all affected formats. Existing upstream legal notices remain unchanged. Runtime protocol identifiers and third-party integration names are not mechanically rewritten.

- `.agents/skills/rimeforge-sdk/SKILL.md`
- `.agents/skills/rimeforge-sdk/references/agent/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/agent/api.md`
- `.agents/skills/rimeforge-sdk/references/agent/gotchas.md`
- `.agents/skills/rimeforge-sdk/references/agent/patterns.md`
- `.agents/skills/rimeforge-sdk/references/rimeforgecore/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/rimeforgecore/api.md`
- `.agents/skills/rimeforge-sdk/references/rimeforgecore/gotchas.md`
- `.agents/skills/rimeforge-sdk/references/rimeforgecore/patterns.md`
- `.agents/skills/rimeforge-sdk/references/plugins/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/production/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/providers/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/scheduling/REFERENCE.md`
- `.agents/skills/rimeforge-sdk/references/tools/REFERENCE.md`
- `.rimeforge/skills/publish-cli/SKILL.md`
- `.rimeforge/skills/publish-desktop/SKILL.md`
- `.rimeforge/skills/tuistory/SKILL.md`
- `.rimeforgerules/general.md`
- `.rimeforgerules/sdk-migration.md`
- `.github/dependabot.yml`
- `.github/workflows/cryosimorgh-release-retention.yml`
- `.github/workflows/desktop-publish.yml`
- `.github/workflows/desktop-test.yml`
- `.github/workflows/ext-vscode-test-e2e.yml`
- `.github/workflows/ext-vscode-test.yml`
- `.github/workflows/rimeforge-internal-migration.yml`
- `.github/workflows/sdk-publish.yml`
- `.github/workflows/sdk-test.yml`
- `.github/workflows/yacf-format-once.yml`
- `.github/workflows/yacf-vsix.yml`
- `.greptile/files.json`
- `.greptile/rules.md`
- `.kanban/config.json`
- `AGENTS.md`
- `MODIFIED_FILES.md`
- `NOTICE`
- `README.md`
- `apps/cli/CHANGELOG.md`
- `apps/cli/DEVELOPMENT.md`
- `apps/cli/DISTRIBUTION.md`
- `apps/cli/README.md`
- `apps/cli/bun.mts`
- `apps/cli/package.json`
- `apps/cli/script/build.ts`
- `apps/cli/script/dashboard-runtime.ts`
- `apps/cli/script/publish-npm.ts`
- `apps/cli/script/third-party-notices.ts`
- `apps/cli/src/acp/acpAgent.ts`
- `apps/cli/src/acp/auth.ts`
- `apps/cli/src/acp/organizations.ts`
- `apps/cli/src/acp/permissions.ts`
- `apps/cli/src/acp/session-load.ts`
- `apps/cli/src/acp/session-updates.test.ts`
- `apps/cli/src/acp/session-updates.ts`
- `apps/cli/src/commands/auth.test.ts`
- `apps/cli/src/commands/auth.ts`
- `apps/cli/src/commands/config.ts`
- `apps/cli/src/commands/connect-via-hub.test.ts`
- `apps/cli/src/commands/connect-via-hub.ts`
- `apps/cli/src/commands/connect.test.ts`
- `apps/cli/src/commands/connect.ts`
- `apps/cli/src/commands/dashboard.ts`
- `apps/cli/src/commands/doctor.test.ts`
- `apps/cli/src/commands/doctor.ts`
- `apps/cli/src/commands/history.test.ts`
- `apps/cli/src/commands/hook.ts`
- `apps/cli/src/commands/hub.test.ts`
- `apps/cli/src/commands/hub.ts`
- `apps/cli/src/commands/mcp.test.ts`
- `apps/cli/src/commands/mcp.ts`
- `apps/cli/src/commands/plugin.test.ts`
- `apps/cli/src/commands/plugin.ts`
- `apps/cli/src/commands/program.test.ts`
- `apps/cli/src/commands/rpc-runtime/provider-registry.test.ts`
- `apps/cli/src/commands/schedule.test.ts`
- `apps/cli/src/commands/schedule/client.ts`
- `apps/cli/src/commands/schedule/model-selection.ts`
- `apps/cli/src/commands/skill.test.ts`
- `apps/cli/src/commands/skill.ts`
- `apps/cli/src/commands/update.test.ts`
- `apps/cli/src/commands/update.ts`
- `apps/cli/src/connectors/adapters/discord.test.ts`
- `apps/cli/src/connectors/adapters/discord.ts`
- `apps/cli/src/connectors/adapters/gchat.ts`
- `apps/cli/src/connectors/adapters/linear.ts`
- `apps/cli/src/connectors/adapters/slack.test.ts`
- `apps/cli/src/connectors/adapters/slack.ts`
- `apps/cli/src/connectors/adapters/telegram.test.ts`
- `apps/cli/src/connectors/adapters/telegram.ts`
- `apps/cli/src/connectors/adapters/whatsapp.ts`
- `apps/cli/src/connectors/base.ts`
- `apps/cli/src/connectors/catalog.ts`
- `apps/cli/src/connectors/common.ts`
- `apps/cli/src/connectors/connector-host.ts`
- `apps/cli/src/connectors/hooks.ts`
- `apps/cli/src/connectors/runtime-turn.ts`
- `apps/cli/src/connectors/session-runtime.test.ts`
- `apps/cli/src/connectors/session-runtime.ts`
- `apps/cli/src/connectors/stores/file-state.ts`
- `apps/cli/src/connectors/task-updates.test.ts`
- `apps/cli/src/connectors/task-updates.ts`
- `apps/cli/src/index.ts`
- `apps/cli/src/logging/adapter.ts`
- `apps/cli/src/logging/errors.ts`
- `apps/cli/src/logging/log-path.ts`
- `apps/cli/src/main.test.ts`
- `apps/cli/src/main.ts`
- `apps/cli/src/runtime/interactive/approvals.test.ts`
- `apps/cli/src/runtime/interactive/approvals.ts`
- `apps/cli/src/runtime/interactive/chat-command-runner.ts`
- `apps/cli/src/runtime/interactive/cloud-sessions.ts`
- `apps/cli/src/runtime/interactive/compaction.test.ts`
- `apps/cli/src/runtime/interactive/compaction.ts`
- `apps/cli/src/runtime/interactive/config-data.test.ts`
- `apps/cli/src/runtime/interactive/config-data.ts`
- `apps/cli/src/runtime/interactive/exit-summary.test.ts`
- `apps/cli/src/runtime/interactive/exit-summary.ts`
- `apps/cli/src/runtime/interactive/fork/metadata.test.ts`
- `apps/cli/src/runtime/interactive/fork/metadata.ts`
- `apps/cli/src/runtime/interactive/fork/title.test.ts`
- `apps/cli/src/runtime/interactive/fork/title.ts`
- `apps/cli/src/runtime/interactive/mode.test.ts`
- `apps/cli/src/runtime/interactive/mode.ts`
- `apps/cli/src/runtime/interactive/session-config.ts`
- `apps/cli/src/runtime/interactive/session-runtime.test.ts`
- `apps/cli/src/runtime/interactive/session-runtime.ts`
- `apps/cli/src/runtime/prompt.ts`
- `apps/cli/src/runtime/run-agent.test.ts`
- `apps/cli/src/runtime/run-agent.ts`
- `apps/cli/src/runtime/run-interactive.ts`
- `apps/cli/src/runtime/run-zen.test.ts`
- `apps/cli/src/runtime/run-zen.ts`
- `apps/cli/src/runtime/session-events.test.ts`
- `apps/cli/src/runtime/session-events.ts`
- `apps/cli/src/runtime/tool-policies.ts`
- `apps/cli/src/runtime/tools.ts`
- `apps/cli/src/session/export.ts`
- `apps/cli/src/session/session.test.ts`
- `apps/cli/src/session/session.ts`
- `apps/cli/src/tests/helpers/constants.ts`
- `apps/cli/src/tui/checkpoint-picker-items.test.ts`
- `apps/cli/src/tui/checkpoint-picker-items.ts`
- `apps/cli/src/tui/rimeforge-account.test.ts`
- `apps/cli/src/tui/rimeforge-account.ts`
- `apps/cli/src/tui/commands/slash-command-registry.ts`
- `apps/cli/src/tui/components/chat-entry.tsx`
- `apps/cli/src/tui/components/chat-message-list.tsx`
- `apps/cli/src/tui/components/dialogs/account-dialog.tsx`
- `apps/cli/src/tui/components/dialogs/cloud-dialogs.tsx`
- `apps/cli/src/tui/components/dialogs/hub-update-required.tsx`
- `apps/cli/src/tui/components/dialogs/mcp-manager-dialog.test.ts`
- `apps/cli/src/tui/components/dialogs/mcp-manager-dialog.tsx`
- `apps/cli/src/tui/components/dialogs/provider-picker-helpers.ts`
- `apps/cli/src/tui/components/dialogs/provider-picker.test.ts`
- `apps/cli/src/tui/components/dialogs/provider-picker.tsx`
- `apps/cli/src/tui/components/dialogs/tool-approval.tsx`
- `apps/cli/src/tui/components/model-selector/rimeforge-model-entries.ts`
- `apps/cli/src/tui/components/model-selector/rimeforge-model-picker.tsx`
- `apps/cli/src/tui/components/model-selector/model-selector.tsx`
- `apps/cli/src/tui/components/status-bar.tsx`
- `apps/cli/src/tui/contexts/event-bridge-context.tsx`
- `apps/cli/src/tui/contexts/session-context.tsx`
- `apps/cli/src/tui/hooks/theme-provider.tsx`
- `apps/cli/src/tui/hooks/use-agent-events.ts`
- `apps/cli/src/tui/hooks/use-cloud-sessions.tsx`
- `apps/cli/src/tui/hooks/use-config-panel.tsx`
- `apps/cli/src/tui/hooks/use-model-selector.tsx`
- `apps/cli/src/tui/hooks/use-runtime-dialog-bridge.tsx`
- `apps/cli/src/tui/interactive-config.ts`
- `apps/cli/src/tui/interactive-welcome.ts`
- `apps/cli/src/tui/root.tsx`
- `apps/cli/src/tui/types.ts`
- `apps/cli/src/tui/utils/hydrate-messages.test.ts`
- `apps/cli/src/tui/utils/hydrate-messages.ts`
- `apps/cli/src/tui/utils/provider-config-values.ts`
- `apps/cli/src/tui/utils/provider-configured.ts`
- `apps/cli/src/tui/utils/terminal-title.ts`
- `apps/cli/src/tui/views/config-view.tsx`
- `apps/cli/src/tui/views/history-view.tsx`
- `apps/cli/src/tui/views/onboarding/auth.test.ts`
- `apps/cli/src/tui/views/onboarding/auth.ts`
- `apps/cli/src/tui/views/onboarding/controller.ts`
- `apps/cli/src/tui/views/onboarding/fields.ts`
- `apps/cli/src/tui/views/onboarding/keyboard.ts`
- `apps/cli/src/tui/views/onboarding/model.ts`
- `apps/cli/src/tui/views/onboarding/screens.tsx`
- `apps/cli/src/tui/views/onboarding/view.tsx`
- `apps/cli/src/utils/approval.ts`
- `apps/cli/src/utils/chat-models.ts`
- `apps/cli/src/utils/rimeforge-client-identity.ts`
- `apps/cli/src/utils/rimeforge-pass-errors.ts`
- `apps/cli/src/utils/common.ts`
- `apps/cli/src/utils/enterprise.ts`
- `apps/cli/src/utils/events.test.ts`
- `apps/cli/src/utils/events.ts`
- `apps/cli/src/utils/feature-flags.ts`
- `apps/cli/src/utils/free-model-cost.test.ts`
- `apps/cli/src/utils/free-model-cost.ts`
- `apps/cli/src/utils/generated-media.ts`
- `apps/cli/src/utils/helpers.ts`
- `apps/cli/src/utils/history-format.ts`
- `apps/cli/src/utils/hooks.ts`
- `apps/cli/src/utils/hub-runtime.ts`
- `apps/cli/src/utils/image-attachments.ts`
- `apps/cli/src/utils/input-history.ts`
- `apps/cli/src/utils/internal-launch.ts`
- `apps/cli/src/utils/local-cli.test.ts`
- `apps/cli/src/utils/local-cli.ts`
- `apps/cli/src/utils/output.ts`
- `apps/cli/src/utils/plugin-chat-commands.test.ts`
- `apps/cli/src/utils/plugin-chat-commands.ts`
- `apps/cli/src/utils/plugin-issues.ts`
- `apps/cli/src/utils/provider-auth.test.ts`
- `apps/cli/src/utils/provider-auth.ts`
- `apps/cli/src/utils/provider-catalog.test.ts`
- `apps/cli/src/utils/provider-catalog.ts`
- `apps/cli/src/utils/reasoning.ts`
- `apps/cli/src/utils/resume.ts`
- `apps/cli/src/utils/startup-settings.test.ts`
- `apps/cli/src/utils/startup-settings.ts`
- `apps/cli/src/utils/team-command.ts`
- `apps/cli/src/utils/telemetry.activation.test.ts`
- `apps/cli/src/utils/telemetry.ts`
- `apps/cli/src/utils/types.ts`
- `apps/cli/src/utils/usage-cost-display.ts`
- `apps/cli/src/utils/worktree.test.ts`
- `apps/cli/src/utils/worktree.ts`
- `apps/cli/src/wizards/connect/platforms.ts`
- `apps/cli/src/wizards/mcp/index.ts`
- `apps/cli/src/wizards/mcp/oauth.ts`
- `apps/cli/src/wizards/mcp/settings.ts`
- `apps/examples/README.md`
- `apps/examples/cli-agent/package.json`
- `apps/examples/cli-agent/src/index.ts`
- `apps/examples/code-review-bot/package.json`
- `apps/examples/code-review-bot/src/index.ts`
- `apps/examples/desktop-app/CHANGELOG.md`
- `apps/examples/desktop-app/README.md`
- `apps/examples/desktop-app/package.json`
- `apps/examples/desktop-app/scripts/fixtures/desktop-plugin-runtime.ts`
- `apps/examples/desktop-app/scripts/fixtures/embedded-plugin/desktop.ts`
- `apps/examples/desktop-app/scripts/fixtures/embedded-plugin/smoke.ts`
- `apps/examples/desktop-app/scripts/telemetry-define-args.ts`
- `apps/examples/desktop-app/scripts/verify-ssh-poc.ts`
- `apps/examples/desktop-app/sidecar/ARCHITECTURE.md`
- `apps/examples/desktop-app/sidecar/attachments.ts`
- `apps/examples/desktop-app/sidecar/chat-session.test.ts`
- `apps/examples/desktop-app/sidecar/chat-session.ts`
- `apps/examples/desktop-app/sidecar/cli-runtime.ts`
- `apps/examples/desktop-app/sidecar/client-context.ts`
- `apps/examples/desktop-app/sidecar/rimeforge-auth.ts`
- `apps/examples/desktop-app/sidecar/rimeforge-connectors-api.test.ts`
- `apps/examples/desktop-app/sidecar/rimeforge-connectors-api.ts`
- `apps/examples/desktop-app/sidecar/cloud-handoff.test.ts`
- `apps/examples/desktop-app/sidecar/cloud-handoff.ts`
- `apps/examples/desktop-app/sidecar/cloud-session-snapshots.ts`
- `apps/examples/desktop-app/sidecar/cloud-session-test-runtime.ts`
- `apps/examples/desktop-app/sidecar/cloud-sessions-hub.test.ts`
- `apps/examples/desktop-app/sidecar/cloud-sessions-state.test.ts`
- `apps/examples/desktop-app/sidecar/cloud-sessions.test.ts`
- `apps/examples/desktop-app/sidecar/cloud-sessions.ts`
- `apps/examples/desktop-app/sidecar/commands-account.test.ts`
- `apps/examples/desktop-app/sidecar/commands-git-worktree.test.ts`
- `apps/examples/desktop-app/sidecar/commands-hub-upgrade.test.ts`
- `apps/examples/desktop-app/sidecar/commands-integrations.test.ts`
- `apps/examples/desktop-app/sidecar/commands-settings.test.ts`
- `apps/examples/desktop-app/sidecar/commands.ts`
- `apps/examples/desktop-app/sidecar/composio.test.ts`
- `apps/examples/desktop-app/sidecar/composio.ts`
- `apps/examples/desktop-app/sidecar/connectors.test.ts`
- `apps/examples/desktop-app/sidecar/connectors.ts`
- `apps/examples/desktop-app/sidecar/context.test.ts`
- `apps/examples/desktop-app/sidecar/context.ts`
- `apps/examples/desktop-app/sidecar/diagnostics.ts`
- `apps/examples/desktop-app/sidecar/feature-flags.test.ts`
- `apps/examples/desktop-app/sidecar/feature-flags.ts`
- `apps/examples/desktop-app/sidecar/hub-admin.test.ts`
- `apps/examples/desktop-app/sidecar/hub-admin.ts`
- `apps/examples/desktop-app/sidecar/index.ts`
- `apps/examples/desktop-app/sidecar/keybindings.ts`
- `apps/examples/desktop-app/sidecar/local-models.ts`
- `apps/examples/desktop-app/sidecar/local-runtimes/shared.ts`
- `apps/examples/desktop-app/sidecar/logging.ts`
- `apps/examples/desktop-app/sidecar/marketplace.test.ts`
- `apps/examples/desktop-app/sidecar/marketplace.ts`
- `apps/examples/desktop-app/sidecar/mcp-oauth.test.ts`
- `apps/examples/desktop-app/sidecar/mcp-oauth.ts`
- `apps/examples/desktop-app/sidecar/mcp.test.ts`
- `apps/examples/desktop-app/sidecar/oauth-login.test.ts`
- `apps/examples/desktop-app/sidecar/oauth-login.ts`
- `apps/examples/desktop-app/sidecar/observability.test.ts`
- `apps/examples/desktop-app/sidecar/observability.ts`
- `apps/examples/desktop-app/sidecar/paths.ts`
- `apps/examples/desktop-app/sidecar/plugin-commands.ts`
- `apps/examples/desktop-app/sidecar/project-files.ts`
- `apps/examples/desktop-app/sidecar/pull-request-telemetry.test.ts`
- `apps/examples/desktop-app/sidecar/pull-request-telemetry.ts`
- `apps/examples/desktop-app/sidecar/remote-environment-commands.test.ts`
- `apps/examples/desktop-app/sidecar/remote-helper.test.ts`
- `apps/examples/desktop-app/sidecar/remote-helper.ts`
- `apps/examples/desktop-app/sidecar/remote-session-credentials.test.ts`
- `apps/examples/desktop-app/sidecar/server.ts`
- `apps/examples/desktop-app/sidecar/session-changes.test.ts`
- `apps/examples/desktop-app/sidecar/session-changes.ts`
- `apps/examples/desktop-app/sidecar/session-data/agents.test.ts`
- `apps/examples/desktop-app/sidecar/session-data/agents.ts`
- `apps/examples/desktop-app/sidecar/session-data/common.ts`
- `apps/examples/desktop-app/sidecar/session-data/discovery.test.ts`
- `apps/examples/desktop-app/sidecar/session-data/discovery.ts`
- `apps/examples/desktop-app/sidecar/session-data/messages.ts`
- `apps/examples/desktop-app/sidecar/session-data/search.ts`
- `apps/examples/desktop-app/sidecar/types.ts`
- `apps/examples/desktop-app/src-tauri/src/main.rs`
- `apps/examples/desktop-app/tsconfig.dev.json`
- `apps/examples/desktop-app/tsconfig.json`
- `apps/examples/desktop-app/vitest.config.ts`
- `apps/examples/desktop-app/webview/app/globals.css`
- `apps/examples/desktop-app/webview/app/page.tsx`
- `apps/examples/desktop-app/webview/components/agenda-task-review-dialog.tsx`
- `apps/examples/desktop-app/webview/components/agent-header.tsx`
- `apps/examples/desktop-app/webview/components/agent-sidebar.tsx`
- `apps/examples/desktop-app/webview/components/hub-update-required-dialog.tsx`
- `apps/examples/desktop-app/webview/components/quit-hold-handler.tsx`
- `apps/examples/desktop-app/webview/components/session-command-bar.tsx`
- `apps/examples/desktop-app/webview/components/ui/markdown.interactions.test.tsx`
- `apps/examples/desktop-app/webview/components/ui/markdown.tsx`
- `apps/examples/desktop-app/webview/components/ui/switch-integration.test.tsx`
- `apps/examples/desktop-app/webview/components/utils.ts`
- `apps/examples/desktop-app/webview/components/views/chat/chat-input-bar.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/chat-input-bar.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/chat-messages.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/cloud-handoff.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/highlighted-code.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/message-content.ts`
- `apps/examples/desktop-app/webview/components/views/chat/messages/artifact-image.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/artifact-image.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/group-messages.ts`
- `apps/examples/desktop-app/webview/components/views/chat/messages/image-lightbox.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/message-bubble.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/published-artifacts.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/reasoning-block.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/tool-approval-panel.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/tool-icons.ts`
- `apps/examples/desktop-app/webview/components/views/chat/messages/tool-message-block.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/tool-summaries.test.ts`
- `apps/examples/desktop-app/webview/components/views/chat/messages/tool-summaries.ts`
- `apps/examples/desktop-app/webview/components/views/chat/messages/transcript-outline.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/ux-verification-message.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/ux-verification-message.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/messages/work-block.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/project-files-panel.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/pull-request-menu.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/token-usage-ring.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/transcript-outline.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/welcome-chat.test.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/welcome-chat.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/welcome-workspace-controls.tsx`
- `apps/examples/desktop-app/webview/components/views/chat/workspace-selector.tsx`
- `apps/examples/desktop-app/webview/components/views/onboarding/onboarding-github-step.tsx`
- `apps/examples/desktop-app/webview/components/views/onboarding/onboarding-view.tsx`
- `apps/examples/desktop-app/webview/components/views/sessions/sessions-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/account-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/channels-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/composio-connectors-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/extensions-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/keybindings-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/mcp-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/notification-settings.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/provider-list-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/routine-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/settings-view.tsx`
- `apps/examples/desktop-app/webview/components/views/settings/voice-input-view.tsx`
- `apps/examples/desktop-app/webview/contexts/account-context.test.tsx`
- `apps/examples/desktop-app/webview/contexts/account-context.tsx`
- `apps/examples/desktop-app/webview/hooks/chat-session/attachments.ts`
- `apps/examples/desktop-app/webview/hooks/chat-session/constants.test.ts`
- `apps/examples/desktop-app/webview/hooks/chat-session/constants.ts`
- `apps/examples/desktop-app/webview/hooks/chat-session/helpers.test.ts`
- `apps/examples/desktop-app/webview/hooks/chat-session/helpers.ts`
- `apps/examples/desktop-app/webview/hooks/use-agenda-tasks.test.ts`
- `apps/examples/desktop-app/webview/hooks/use-agenda-tasks.ts`
- `apps/examples/desktop-app/webview/hooks/use-artifact-resource.test.tsx`
- `apps/examples/desktop-app/webview/hooks/use-artifact-resource.ts`
- `apps/examples/desktop-app/webview/hooks/use-chat-session.ts`
- `apps/examples/desktop-app/webview/hooks/use-session-history.ts`
- `apps/examples/desktop-app/webview/lib/chat-schema.ts`
- `apps/examples/desktop-app/webview/lib/clipboard-images.ts`
- `apps/examples/desktop-app/webview/lib/cloud-repositories.ts`
- `apps/examples/desktop-app/webview/lib/cloud-session-error.ts`
- `apps/examples/desktop-app/webview/lib/desktop-client.ts`
- `apps/examples/desktop-app/webview/lib/featured-models.ts`
- `apps/examples/desktop-app/webview/lib/image-attachments.ts`
- `apps/examples/desktop-app/webview/lib/model-selection.test.ts`
- `apps/examples/desktop-app/webview/lib/provider-model-catalog.ts`
- `apps/examples/desktop-app/webview/lib/provider-schema.ts`
- `apps/examples/desktop-app/webview/lib/pull-request.ts`
- `apps/examples/desktop-app/webview/lib/remote-environments.ts`
- `apps/examples/desktop-app/webview/lib/run-error.ts`
- `apps/examples/desktop-app/webview/lib/session-history.ts`
- `apps/examples/desktop-app/webview/lib/session-status.ts`
- `apps/examples/desktop-app/webview/lib/sidebar-session-organization.ts`
- `apps/examples/desktop-app/webview/lib/streaming-transcription.ts`
- `apps/examples/desktop-app/webview/lib/theme.ts`
- `apps/examples/desktop-app/webview/lib/workspace-paths.ts`
- `apps/examples/desktop-app/webview/styles/README.md`
- `apps/examples/desktop-app/webview/styles/theme-integration.test.ts`
- `apps/examples/desktop-app/webview/tsconfig.json`
- `apps/examples/menubar/README.md`
- `apps/examples/menubar/package.json`
- `apps/examples/menubar/sidecar/connector-cli-launch.test.ts`
- `apps/examples/menubar/sidecar/connector-cli-launch.ts`
- `apps/examples/menubar/sidecar/index.ts`
- `apps/examples/menubar/tsconfig.json`
- `apps/examples/multi-agent/package.json`
- `apps/examples/multi-agent/src/index.ts`
- `apps/examples/quickstart/package.json`
- `apps/examples/quickstart/src/index.ts`
- `apps/examples/rimeforge-core-cli-agent/README.md`
- `apps/examples/rimeforge-core-cli-agent/package.json`
- `apps/examples/rimeforge-core-cli-agent/src/index.ts`
- `apps/examples/rimeforge-core-cli-agent/tsconfig.json`
- `apps/examples/vscode/README.md`
- `apps/examples/vscode/package.json`
- `apps/examples/vscode/src/extension.test.ts`
- `apps/examples/vscode/src/extension.ts`
- `apps/examples/vscode/src/hub-daemon.ts`
- `apps/examples/vscode/src/runtime-capabilities.ts`
- `apps/examples/vscode/src/telemetry.ts`
- `apps/examples/vscode/src/webview-protocol.ts`
- `apps/examples/vscode/src/webview/package.json`
- `apps/examples/vscode/src/webview/src/Chat.tsx`
- `apps/rimeforge-hub/README.md`
- `apps/rimeforge-hub/package.json`
- `apps/rimeforge-hub/src/dev.ts`
- `apps/rimeforge-hub/src/options.ts`
- `apps/rimeforge-hub/src/server.ts`
- `apps/rimeforge-hub/src/server/agent-events.test.ts`
- `apps/rimeforge-hub/src/server/agent-events.ts`
- `apps/rimeforge-hub/src/server/approvals.ts`
- `apps/rimeforge-hub/src/server/browser-auth.test.ts`
- `apps/rimeforge-hub/src/server/browser-auth.ts`
- `apps/rimeforge-hub/src/server/connectors.test.ts`
- `apps/rimeforge-hub/src/server/connectors.ts`
- `apps/rimeforge-hub/src/server/deps.ts`
- `apps/rimeforge-hub/src/server/desktop-commands.ts`
- `apps/rimeforge-hub/src/server/http.test.ts`
- `apps/rimeforge-hub/src/server/http.ts`
- `apps/rimeforge-hub/src/server/hub.ts`
- `apps/rimeforge-hub/src/server/marketplace.test.ts`
- `apps/rimeforge-hub/src/server/marketplace.ts`
- `apps/rimeforge-hub/src/server/mcp.ts`
- `apps/rimeforge-hub/src/server/providers.ts`
- `apps/rimeforge-hub/src/server/schedules.ts`
- `apps/rimeforge-hub/src/server/session-mapping.test.ts`
- `apps/rimeforge-hub/src/server/session-mapping.ts`
- `apps/rimeforge-hub/src/server/sessions.ts`
- `apps/rimeforge-hub/src/server/state-payloads.ts`
- `apps/rimeforge-hub/src/server/state.ts`
- `apps/rimeforge-hub/src/server/types.ts`
- `apps/rimeforge-hub/src/server/user-instructions.test.ts`
- `apps/rimeforge-hub/src/server/user-instructions.ts`
- `apps/rimeforge-hub/src/server/utils.ts`
- `apps/rimeforge-hub/src/validate-options.ts`
- `apps/rimeforge-hub/src/webview-protocol.ts`
- `apps/rimeforge-hub/src/webview/.gitignore`
- `apps/rimeforge-hub/src/webview/components.json`
- `apps/rimeforge-hub/src/webview/eslint.config.js`
- `apps/rimeforge-hub/src/webview/index.html`
- `apps/rimeforge-hub/src/webview/package.json`
- `apps/rimeforge-hub/src/webview/public/32x32.png`
- `apps/rimeforge-hub/src/webview/public/rimeforge-logo-filled.svg`
- `apps/rimeforge-hub/src/webview/public/favicon.svg`
- `apps/rimeforge-hub/src/webview/public/icon.ico`
- `apps/rimeforge-hub/src/webview/public/icon.png`
- `apps/rimeforge-hub/src/webview/public/icon.svg`
- `apps/rimeforge-hub/src/webview/src/App.tsx`
- `apps/rimeforge-hub/src/webview/src/Chat.tsx`
- `apps/rimeforge-hub/src/webview/src/components/Composer.tsx`
- `apps/rimeforge-hub/src/webview/src/components/TeamTasks.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/agent.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/artifact.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/attachments.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/audio-player.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/canvas.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/chain-of-thought.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/checkpoint.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/code-block.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/commit.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/confirmation.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/connection.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/context.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/controls.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/conversation.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/edge.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/environment-variables.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/file-tree.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/image.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/inline-citation.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/jsx-preview.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/message.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/mic-selector.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/model-selector.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/node.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/open-in-chat.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/package-info.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/panel.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/persona.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/plan.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/prompt-input.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/queue.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/reasoning.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/sandbox.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/schema-display.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/shimmer.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/snippet.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/sources.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/speech-input.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/stack-trace.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/status-badge.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/streamdown.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/suggestion.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/task.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/terminal.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/test-results.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/tool.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/toolbar.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/transcription.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/voice-selector.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ai-elements/web-preview.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/accordion.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/alert-dialog.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/alert.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/avatar.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/badge.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/button-group.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/button.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/card.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/carousel.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/chart.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/checkbox.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/collapsible.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/combobox.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/command.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/dialog.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/dropdown-menu.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/hover-card.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/input-group.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/input.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/label.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/menubar.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/native-select.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/popover.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/progress.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/radio-group.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/scroll-area.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/select.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/separator.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/sonner.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/spinner.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/switch.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/table.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/tabs.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/textarea.tsx`
- `apps/rimeforge-hub/src/webview/src/components/ui/tooltip.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/marketplace-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/page-layout.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/account-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/add-provider.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/channels-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/extensions-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/mcp-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/provider-list-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/routine-view.tsx`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/settings-patch.ts`
- `apps/rimeforge-hub/src/webview/src/components/views/settings/settings-view.tsx`
- `apps/rimeforge-hub/src/webview/src/index.css`
- `apps/rimeforge-hub/src/webview/src/lib/desktop-client.test.ts`
- `apps/rimeforge-hub/src/webview/src/lib/desktop-client.ts`
- `apps/rimeforge-hub/src/webview/src/lib/marketplace.ts`
- `apps/rimeforge-hub/src/webview/src/lib/model-selection.ts`
- `apps/rimeforge-hub/src/webview/src/lib/provider-id.ts`
- `apps/rimeforge-hub/src/webview/src/lib/provider-model-catalog.test.ts`
- `apps/rimeforge-hub/src/webview/src/lib/provider-model-catalog.ts`
- `apps/rimeforge-hub/src/webview/src/lib/provider-schema.ts`
- `apps/rimeforge-hub/src/webview/src/lib/theme.ts`
- `apps/rimeforge-hub/src/webview/src/lib/utils.ts`
- `apps/rimeforge-hub/src/webview/src/main.tsx`
- `apps/rimeforge-hub/src/webview/src/vscode.ts`
- `apps/rimeforge-hub/src/webview/tsconfig.app.json`
- `apps/rimeforge-hub/src/webview/tsconfig.json`
- `apps/rimeforge-hub/src/webview/tsconfig.node.json`
- `apps/rimeforge-hub/src/webview/vite.config.ts`
- `apps/rimeforge-hub/tsconfig.json`
- `apps/rimeforge-hub/vitest.config.ts`
- `apps/tsconfig.apps.json`
- `apps/vscode-rollout/package.json`
- `apps/vscode/NOTICE`
- `apps/vscode/README.marketplace.md`
- `apps/vscode/README.md`
- `apps/vscode/assets/icons/rimeforge-bot.svg`
- `apps/vscode/assets/icons/icon.png`
- `apps/vscode/assets/icons/icon.svg`
- `apps/vscode/assets/icons/rimeforge-activity.svg`
- `apps/vscode/assets/icons/rimeforge-color.svg`
- `apps/vscode/bunfig.toml`
- `apps/vscode/package.json`
- `apps/vscode/proto/rimeforge/file.proto`
- `apps/vscode/proto/rimeforge/models.proto`
- `apps/vscode/proto/rimeforge/task.proto`
- `apps/vscode/proto/rimeforge/ui.proto`
- `apps/vscode/scripts/audit-rimeforge-branding.mjs`
- `apps/vscode/scripts/check-rimeforge-assets.mjs`
- `apps/vscode/scripts/run-bun-tests.ts`
- `apps/vscode/scripts/run-bun-unit-tests.ts`
- `apps/vscode/src/common.ts`
- `apps/vscode/src/core/context/instructions/user-instructions/rimeforge-rules.ts`
- `apps/vscode/src/core/context/instructions/user-instructions/frontmatter.ts`
- `apps/vscode/src/core/controller/account/openAiCodexSignIn.ts`
- `apps/vscode/src/core/controller/file/attachDroppedFile.test.ts`
- `apps/vscode/src/core/controller/file/attachDroppedFile.ts`
- `apps/vscode/src/core/controller/file/installYacfSkill.ts`
- `apps/vscode/src/core/controller/file/refreshSkills.ts`
- `apps/vscode/src/core/controller/marketplace/marketplace-helpers.ts`
- `apps/vscode/src/core/controller/models/__tests__/providerSwitchNormalization.test.ts`
- `apps/vscode/src/core/controller/models/__tests__/refreshRimeforgeRecommendedModels.test.ts`
- `apps/vscode/src/core/controller/models/manageYacfProfiles.ts`
- `apps/vscode/src/core/controller/models/providerCatalogShared.ts`
- `apps/vscode/src/core/controller/models/providerSwitchNormalization.ts`
- `apps/vscode/src/core/controller/models/refreshRimeforgeRecommendedModels.ts`
- `apps/vscode/src/core/controller/models/refreshOpenAiModels.ts`
- `apps/vscode/src/core/controller/state/getStateToPostToWebview.ts`
- `apps/vscode/src/core/controller/state/updateSettings.ts`
- `apps/vscode/src/core/controller/task/askResponse.ts`
- `apps/vscode/src/core/controller/ui/manageYacfUpdates.ts`
- `apps/vscode/src/core/prompts/responses.ts`
- `apps/vscode/src/core/storage/StateManager.ts`
- `apps/vscode/src/core/storage/disk.ts`
- `apps/vscode/src/core/storage/remote-config/sdk-control-plane.ts`
- `apps/vscode/src/core/storage/remote-config/sdk-refresh.test.ts`
- `apps/vscode/src/core/storage/remote-config/sdk-refresh.ts`
- `apps/vscode/src/core/storage/skill-directories.ts`
- `apps/vscode/src/core/webview/WebviewProvider.ts`
- `apps/vscode/src/dev/commands/tasks.ts`
- `apps/vscode/src/extension.ts`
- `apps/vscode/src/hosts/vscode/VscodeDiffContentProvider.ts`
- `apps/vscode/src/hosts/vscode/VscodeEditPreview.ts`
- `apps/vscode/src/hosts/vscode/commit-message-generator.ts`
- `apps/vscode/src/hosts/vscode/hostbridge/env/debugLog.ts`
- `apps/vscode/src/hosts/vscode/hostbridge/env/getIdeRedirectUri.ts`
- `apps/vscode/src/hosts/vscode/hostbridge/window/showMessage.ts`
- `apps/vscode/src/hosts/vscode/review/VscodeCommentReviewController.ts`
- `apps/vscode/src/hosts/vscode/rimeforge-desktop-notifications.test.ts`
- `apps/vscode/src/hosts/vscode/rimeforge-desktop-notifications.ts`
- `apps/vscode/src/hosts/vscode/rimeforge-updater.ts`
- `apps/vscode/src/hosts/vscode/terminal/VscodeTerminalRegistry.ts`
- `apps/vscode/src/integrations/misc/process-files.ts`
- `apps/vscode/src/registry.ts`
- `apps/vscode/src/sdk/SdkController.ts`
- `apps/vscode/src/sdk/auth-service.test.ts`
- `apps/vscode/src/sdk/auth-service.ts`
- `apps/vscode/src/sdk/background-failure.test.ts`
- `apps/vscode/src/sdk/background-failure.ts`
- `apps/vscode/src/sdk/bedrock-config.ts`
- `apps/vscode/src/sdk/builtin-slash-commands.ts`
- `apps/vscode/src/sdk/rimeforge-request-client-context.test.ts`
- `apps/vscode/src/sdk/cloud-session-host.test.ts`
- `apps/vscode/src/sdk/cloud-session-host.ts`
- `apps/vscode/src/sdk/hooks-adapter.ts`
- `apps/vscode/src/sdk/index.ts`
- `apps/vscode/src/sdk/legacy-task-handling.ts`
- `apps/vscode/src/sdk/message-translator-approval-denial.test.ts`
- `apps/vscode/src/sdk/message-translator.test.ts`
- `apps/vscode/src/sdk/message-translator.ts`
- `apps/vscode/src/sdk/model-catalog/catalog.test.ts`
- `apps/vscode/src/sdk/model-catalog/catalog.ts`
- `apps/vscode/src/sdk/model-catalog/chat-models.ts`
- `apps/vscode/src/sdk/model-catalog/contracts.ts`
- `apps/vscode/src/sdk/model-catalog/host-overrides.ts`
- `apps/vscode/src/sdk/model-catalog/model-values.ts`
- `apps/vscode/src/sdk/model-catalog/shape-adapter.ts`
- `apps/vscode/src/sdk/model-catalog/store.test.ts`
- `apps/vscode/src/sdk/model-catalog/store.ts`
- `apps/vscode/src/sdk/model-catalog/test-stub-isolation.test.ts`
- `apps/vscode/src/sdk/provider-migration.ts`
- `apps/vscode/src/sdk/provider-reasoning.ts`
- `apps/vscode/src/sdk/rimeforge-session-factory.test.ts`
- `apps/vscode/src/sdk/rimeforge-session-factory.ts`
- `apps/vscode/src/sdk/sap-config.ts`
- `apps/vscode/src/sdk/sdk-api-handler.test.ts`
- `apps/vscode/src/sdk/sdk-api-handler.ts`
- `apps/vscode/src/sdk/sdk-cloud-session-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-cloud-session-coordinator.ts`
- `apps/vscode/src/sdk/sdk-compaction-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-compaction-coordinator.ts`
- `apps/vscode/src/sdk/sdk-compaction.test.ts`
- `apps/vscode/src/sdk/sdk-compaction.ts`
- `apps/vscode/src/sdk/sdk-diff-edit-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-diff-edit-coordinator.ts`
- `apps/vscode/src/sdk/sdk-followup-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-followup-coordinator.ts`
- `apps/vscode/src/sdk/sdk-interaction-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-interaction-coordinator.ts`
- `apps/vscode/src/sdk/sdk-message-coordinator.ts`
- `apps/vscode/src/sdk/sdk-mode-coordinator.ts`
- `apps/vscode/src/sdk/sdk-session-config-builder.test.ts`
- `apps/vscode/src/sdk/sdk-session-config-builder.ts`
- `apps/vscode/src/sdk/sdk-session-config-change-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-session-config-change-coordinator.ts`
- `apps/vscode/src/sdk/sdk-session-event-coordinator.test.ts`
- `apps/vscode/src/sdk/sdk-session-event-coordinator.ts`
- `apps/vscode/src/sdk/sdk-session-lifecycle.test.ts`
- `apps/vscode/src/sdk/sdk-session-lifecycle.ts`
- `apps/vscode/src/sdk/sdk-session-rebuild-scheduler.ts`
- `apps/vscode/src/sdk/sdk-task-history.test.ts`
- `apps/vscode/src/sdk/sdk-task-history.ts`
- `apps/vscode/src/sdk/sdk-task-start-coordinator.ts`
- `apps/vscode/src/sdk/sdk-telemetry.test.ts`
- `apps/vscode/src/sdk/sdk-telemetry.ts`
- `apps/vscode/src/sdk/sdk-user-message-mapping.ts`
- `apps/vscode/src/sdk/session-host.ts`
- `apps/vscode/src/sdk/slash-command-expansion.test.ts`
- `apps/vscode/src/sdk/slash-command-expansion.ts`
- `apps/vscode/src/sdk/telemetry-settings-sync.test.ts`
- `apps/vscode/src/sdk/telemetry-settings-sync.ts`
- `apps/vscode/src/sdk/tool-approval-denial.ts`
- `apps/vscode/src/sdk/vscode-file-read-executor.test.ts`
- `apps/vscode/src/sdk/vscode-file-read-executor.ts`
- `apps/vscode/src/sdk/vscode-lm/README.md`
- `apps/vscode/src/sdk/vscode-lm/register-vscode-lm.test.ts`
- `apps/vscode/src/sdk/vscode-lm/register-vscode-lm.ts`
- `apps/vscode/src/sdk/vscode-lm/vscode-lm-format.test.ts`
- `apps/vscode/src/sdk/vscode-lm/vscode-lm-format.ts`
- `apps/vscode/src/sdk/vscode-lm/vscode-lm-handler.test.ts`
- `apps/vscode/src/sdk/vscode-lm/vscode-lm-handler.ts`
- `apps/vscode/src/sdk/vscode-run-commands-telemetry.test.ts`
- `apps/vscode/src/sdk/vscode-run-commands-tool.test.ts`
- `apps/vscode/src/sdk/vscode-run-commands-tool.ts`
- `apps/vscode/src/sdk/vscode-runtime-builder.ts`
- `apps/vscode/src/sdk/vscode-session-host.test.ts`
- `apps/vscode/src/sdk/vscode-session-host.ts`
- `apps/vscode/src/sdk/webview-grpc-bridge.ts`
- `apps/vscode/src/sdk/yacf-profile-policy.test.ts`
- `apps/vscode/src/sdk/yacf-profile-policy.ts`
- `apps/vscode/src/sdk/yacf-reasoning-style.test.ts`
- `apps/vscode/src/sdk/yacf-reasoning-style.ts`
- `apps/vscode/src/sdk/yacf-skill-install.test.ts`
- `apps/vscode/src/sdk/yacf-skill-install.ts`
- `apps/vscode/src/services/RimeforgeClientIdentity.test.ts`
- `apps/vscode/src/services/RimeforgeClientIdentity.ts`
- `apps/vscode/src/services/cloud/CloudSessionsService.ts`
- `apps/vscode/src/services/cloud/cloudSessionsFeature.ts`
- `apps/vscode/src/services/error/RimeforgeError.ts`
- `apps/vscode/src/services/feature-flags/index.ts`
- `apps/vscode/src/services/mcp/McpHub.ts`
- `apps/vscode/src/services/mcp/McpOAuthManager.ts`
- `apps/vscode/src/services/mcp/settingsLock.ts`
- `apps/vscode/src/services/mcp/timeout.ts`
- `apps/vscode/src/services/search/file-search.ts`
- `apps/vscode/src/services/telemetry/TelemetryService.ts`
- `apps/vscode/src/services/telemetry/core-spawn-metadata.ts`
- `apps/vscode/src/services/telemetry/index.ts`
- `apps/vscode/src/shared/ExtensionMessage.ts`
- `apps/vscode/src/shared/api.ts`
- `apps/vscode/src/shared/attachment-types.ts`
- `apps/vscode/src/shared/mcp.ts`
- `apps/vscode/src/shared/slashCommands.ts`
- `apps/vscode/src/shared/storage/__tests__/provider-keys.test.ts`
- `apps/vscode/src/shared/storage/provider-keys.ts`
- `apps/vscode/src/shared/storage/state-keys.ts`
- `apps/vscode/src/shared/storage/storage-context.ts`
- `apps/vscode/src/standalone/rimeforge-core.ts`
- `apps/vscode/src/test/bun-test-preload.ts`
- `apps/vscode/src/test/rimeforge-core-vitest-stub.ts`
- `apps/vscode/src/test/cloud/cloud-credit-error-boundary.test.ts`
- `apps/vscode/src/test/cloud/cloud-outcome-boundary.test.ts`
- `apps/vscode/src/test/cloud/cloud-service-contract.test.ts`
- `apps/vscode/src/test/cloud/cloud-session-host-boundary.test.ts`
- `apps/vscode/src/test/cloud/cloud-session-resume-boundary.test.ts`
- `apps/vscode/src/test/cloud/local-cloud-environment.ts`
- `apps/vscode/src/test/vitest-setup.ts`
- `apps/vscode/src/utils/model-utils.ts`
- `apps/vscode/test-setup.js`
- `apps/vscode/tsconfig.test.json`
- `apps/vscode/tsconfig.vscode-compat.json`
- `apps/vscode/vitest.config.ts`
- `apps/vscode/webview-ui/package.json`
- `apps/vscode/webview-ui/src/App.tsx`
- `apps/vscode/webview-ui/src/CustomPostHogProvider.tsx`
- `apps/vscode/webview-ui/src/assets/CryosimorghMark.tsx`
- `apps/vscode/webview-ui/src/assets/RimeForgeLogo.tsx`
- `apps/vscode/webview-ui/src/assets/RimeForgeMark.tsx`
- `apps/vscode/webview-ui/src/components/account/AccountView.tsx`
- `apps/vscode/webview-ui/src/components/account/AccountWelcomeView.tsx`
- `apps/vscode/webview-ui/src/components/chat/ChatRow.tsx`
- `apps/vscode/webview-ui/src/components/chat/ChatTextArea.test.tsx`
- `apps/vscode/webview-ui/src/components/chat/ChatTextArea.tsx`
- `apps/vscode/webview-ui/src/components/chat/ChatView.tsx`
- `apps/vscode/webview-ui/src/components/chat/CompletionOutputRow.test.tsx`
- `apps/vscode/webview-ui/src/components/chat/CompletionOutputRow.tsx`
- `apps/vscode/webview-ui/src/components/chat/ComposerIconMenu.tsx`
- `apps/vscode/webview-ui/src/components/chat/ErrorRow.test.tsx`
- `apps/vscode/webview-ui/src/components/chat/ErrorRow.tsx`
- `apps/vscode/webview-ui/src/components/chat/FeatureTip.tsx`
- `apps/vscode/webview-ui/src/components/chat/GitCompletionControls.tsx`
- `apps/vscode/webview-ui/src/components/chat/QuotedMessagePreview.tsx`
- `apps/vscode/webview-ui/src/components/chat/SelectionQuote.test.tsx`
- `apps/vscode/webview-ui/src/components/chat/SelectionQuote.tsx`
- `apps/vscode/webview-ui/src/components/chat/YacfComposerControls.tsx`
- `apps/vscode/webview-ui/src/components/chat/auto-approve-menu/AutoApproveModal.tsx`
- `apps/vscode/webview-ui/src/components/chat/auto-approve-menu/CompactAutoApprove.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/InputSection.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/MessagesArea.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/QueuedPrompts.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/components/layout/WelcomeSection.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/components/messages/MessageRenderer.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useChatState.ts`
- `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useMessageHandlers.test.tsx`
- `apps/vscode/webview-ui/src/components/chat/chat-view/hooks/useMessageHandlers.ts`
- `apps/vscode/webview-ui/src/components/chat/chat-view/types/chatTypes.ts`
- `apps/vscode/webview-ui/src/components/chat/chat-view/utils/dropAttachments.ts`
- `apps/vscode/webview-ui/src/components/chat/chat-view/utils/promptSections.ts`
- `apps/vscode/webview-ui/src/components/chat/chat-view/utils/quoteDraft.ts`
- `apps/vscode/webview-ui/src/components/chat/task-header/TaskHeader.tsx`
- `apps/vscode/webview-ui/src/components/rimeforge-rules/RimeforgeRulesToggleModal.tsx`
- `apps/vscode/webview-ui/src/components/common/WhatsNewModal.tsx`
- `apps/vscode/webview-ui/src/components/onboarding/OnboardingView.tsx`
- `apps/vscode/webview-ui/src/components/settings/ApiOptions.tsx`
- `apps/vscode/webview-ui/src/components/settings/SettingsView.tsx`
- `apps/vscode/webview-ui/src/components/settings/YacfApiProfiles.tsx`
- `apps/vscode/webview-ui/src/components/settings/common/ModelInfoView.tsx`
- `apps/vscode/webview-ui/src/components/settings/providers/AskSageProvider.tsx`
- `apps/vscode/webview-ui/src/components/settings/providers/OpenAiCodexProvider.tsx`
- `apps/vscode/webview-ui/src/components/settings/providers/ZAiProvider.tsx`
- `apps/vscode/webview-ui/src/components/settings/sections/AboutSection.tsx`
- `apps/vscode/webview-ui/src/components/settings/sections/ApiConfigurationSection.tsx`
- `apps/vscode/webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx`
- `apps/vscode/webview-ui/src/components/settings/sections/GeneralSettingsSection.tsx`
- `apps/vscode/webview-ui/src/components/settings/sections/TerminalSettingsSection.tsx`
- `apps/vscode/webview-ui/src/components/settings/utils/providerUtils.ts`
- `apps/vscode/webview-ui/src/components/ui/alert.stories.tsx`
- `apps/vscode/webview-ui/src/components/ui/dialog.stories.tsx`
- `apps/vscode/webview-ui/src/components/ui/select.stories.tsx`
- `apps/vscode/webview-ui/src/components/welcome/HomeHeader.tsx`
- `apps/vscode/webview-ui/src/components/welcome/WelcomeView.tsx`
- `apps/vscode/webview-ui/src/context/RimeforgeAuthContext.tsx`
- `apps/vscode/webview-ui/src/hooks/useRimeforgePassPromo.ts`
- `apps/vscode/webview-ui/src/hooks/useProviderUsageCostDisplay.ts`
- `apps/vscode/webview-ui/src/utils/validate.ts`
- `bun.lock`
- `docs/rimeforge-overview.mdx`
- `docs/customization/plugins.mdx`
- `docs/getting-started/installing-rimeforge.mdx`
- `docs/rimeforge/composer-git.png`
- `docs/rimeforge/internal-migration.md`
- `docs/rimeforge/profile-switch.svg`
- `docs/sdk/architecture/hub-spoke.mdx`
- `docs/sdk/architecture/overview.mdx`
- `docs/sdk/rimeforgecore.mdx`
- `docs/sdk/events.mdx`
- `docs/sdk/guides/creating-custom-tools.mdx`
- `docs/sdk/guides/multi-agent-teams.mdx`
- `docs/sdk/guides/permission-handling.mdx`
- `docs/sdk/guides/scheduled-agents.mdx`
- `docs/sdk/guides/writing-plugins.mdx`
- `docs/sdk/model-providers.mdx`
- `docs/sdk/overview.mdx`
- `docs/sdk/plugin-install.mdx`
- `docs/sdk/plugins.mdx`
- `docs/sdk/reference/agent.mdx`
- `docs/sdk/reference/rimeforge-core.mdx`
- `docs/sdk/reference/gateway.mdx`
- `docs/sdk/reference/tools-api.mdx`
- `docs/sdk/reference/types.mdx`
- `docs/sdk/tools.mdx`
- `docs/tools-reference/all-rimeforge-tools.mdx`
- `evals/analysis/package-lock.json`
- `evals/analysis/package.json`
- `package.json`
- `scripts/migrate-rimeforge-internals.mjs`
- `scripts/yacf-reasoning-benchmark.mjs`
- `sdk/.rimeforge/rules/worktree_dependency_hygiene.md`
- `sdk/.rimeforge/skills/plugin.md`
- `sdk/AGENTS.md`
- `sdk/ARCHITECTURE.md`
- `sdk/CHANGELOG.md`
- `sdk/CONTRIBUTING.md`
- `sdk/DOC.md`
- `sdk/README.md`
- `sdk/biome.json`
- `sdk/examples/README.md`
- `sdk/examples/cron/README.md`
- `sdk/examples/hooks/custom-compaction-hook.example.ts`
- `sdk/examples/package.json`
- `sdk/examples/plugins/README.md`
- `sdk/examples/plugins/agents-squad/README.md`
- `sdk/examples/plugins/agents-squad/index.ts`
- `sdk/examples/plugins/agents-squad/package.json`
- `sdk/examples/plugins/automation-events.ts`
- `sdk/examples/plugins/background-terminal.ts`
- `sdk/examples/plugins/custom-compaction.ts`
- `sdk/examples/plugins/env-blocker.ts`
- `sdk/examples/plugins/gitignore-read-files-guard.ts`
- `sdk/examples/plugins/mac-notify.ts`
- `sdk/examples/plugins/openrouter-provider.ts`
- `sdk/examples/plugins/telemetry.ts`
- `sdk/examples/plugins/typescript-lsp/README.md`
- `sdk/examples/plugins/typescript-lsp/index.ts`
- `sdk/examples/plugins/weather-metrics.ts`
- `sdk/examples/plugins/web-search.ts`
- `sdk/examples/tsconfig.json`
- `sdk/packages/README.md`
- `sdk/packages/agents/README.md`
- `sdk/packages/agents/bun.mts`
- `sdk/packages/agents/package.json`
- `sdk/packages/agents/src/agent-runtime.provider-form.test.ts`
- `sdk/packages/agents/src/agent-runtime.test.ts`
- `sdk/packages/agents/src/agent-runtime.ts`
- `sdk/packages/agents/src/index.ts`
- `sdk/packages/agents/tsconfig.dev.json`
- `sdk/packages/core/README.md`
- `sdk/packages/core/build-plugin-runtime.mts`
- `sdk/packages/core/bun.mts`
- `sdk/packages/core/docs/messages-contract-v1.md`
- `sdk/packages/core/package.json`
- `sdk/packages/core/scripts/compact-session.ts`
- `sdk/packages/core/scripts/telemetry-smoke-host.ts`
- `sdk/packages/core/scripts/telemetry-smoke.ts`
- `sdk/packages/core/src/RimeforgeCore.test.ts`
- `sdk/packages/core/src/RimeforgeCore.ts`
- `sdk/packages/core/src/account/rpc.ts`
- `sdk/packages/core/src/artifacts/publish.ts`
- `sdk/packages/core/src/artifacts/ux-verification.ts`
- `sdk/packages/core/src/auth/rimeforge.ts`
- `sdk/packages/core/src/auth/codex.ts`
- `sdk/packages/core/src/auth/oca.ts`
- `sdk/packages/core/src/auth/provider-auth-registry.ts`
- `sdk/packages/core/src/auth/types.ts`
- `sdk/packages/core/src/rimeforge-core/automation.test.ts`
- `sdk/packages/core/src/rimeforge-core/automation.ts`
- `sdk/packages/core/src/rimeforge-core/start-input.ts`
- `sdk/packages/core/src/rimeforge-core/telemetry.ts`
- `sdk/packages/core/src/rimeforge-core/types.ts`
- `sdk/packages/core/src/cloud/api.test.ts`
- `sdk/packages/core/src/cloud/api.ts`
- `sdk/packages/core/src/cloud/computer-use-prompt.ts`
- `sdk/packages/core/src/cloud/controller.test.ts`
- `sdk/packages/core/src/cloud/controller.ts`
- `sdk/packages/core/src/cloud/hub-client.ts`
- `sdk/packages/core/src/cloud/snapshots.test.ts`
- `sdk/packages/core/src/cloud/snapshots.ts`
- `sdk/packages/core/src/cloud/state.ts`
- `sdk/packages/core/src/cloud/types.ts`
- `sdk/packages/core/src/cron/events/cron-event-ingress.test.ts`
- `sdk/packages/core/src/cron/events/cron-event-ingress.ts`
- `sdk/packages/core/src/cron/reports/cron-report-writer.ts`
- `sdk/packages/core/src/cron/runner/cron-materializer.test.ts`
- `sdk/packages/core/src/cron/runner/cron-runner.test.ts`
- `sdk/packages/core/src/cron/runner/cron-runner.ts`
- `sdk/packages/core/src/cron/service/cron-service.ts`
- `sdk/packages/core/src/cron/service/schedule-command-service.ts`
- `sdk/packages/core/src/cron/service/schedule-service.test.ts`
- `sdk/packages/core/src/cron/service/schedule-service.ts`
- `sdk/packages/core/src/cron/service/schedule-tool.test.ts`
- `sdk/packages/core/src/cron/service/schedule-tool.ts`
- `sdk/packages/core/src/cron/specs/cron-reconciler.ts`
- `sdk/packages/core/src/cron/specs/cron-spec-parser.ts`
- `sdk/packages/core/src/cron/store/cron-schema.ts`
- `sdk/packages/core/src/cron/store/sqlite-cron-store.test.ts`
- `sdk/packages/core/src/cron/store/sqlite-cron-store.ts`
- `sdk/packages/core/src/extensions/agent-plugin/agent-skill.ts`
- `sdk/packages/core/src/extensions/agent-plugin/loader.ts`
- `sdk/packages/core/src/extensions/composio/composio-tools-extension.test.ts`
- `sdk/packages/core/src/extensions/composio/composio-tools-extension.ts`
- `sdk/packages/core/src/extensions/config/runtime-commands.ts`
- `sdk/packages/core/src/extensions/config/skill-frontmatter-toggle.ts`
- `sdk/packages/core/src/extensions/config/user-instruction-config-loader.test.ts`
- `sdk/packages/core/src/extensions/config/user-instruction-config-loader.ts`
- `sdk/packages/core/src/extensions/config/user-instruction-plugin.ts`
- `sdk/packages/core/src/extensions/config/user-instruction-service.ts`
- `sdk/packages/core/src/extensions/context/agentic-compaction.ts`
- `sdk/packages/core/src/extensions/context/basic-compaction.ts`
- `sdk/packages/core/src/extensions/context/budget-projection/project.test.ts`
- `sdk/packages/core/src/extensions/context/budget-projection/project.ts`
- `sdk/packages/core/src/extensions/context/budget-projection/types.ts`
- `sdk/packages/core/src/extensions/context/compaction-shared.ts`
- `sdk/packages/core/src/extensions/context/compaction.live.test.ts`
- `sdk/packages/core/src/extensions/context/compaction.test.ts`
- `sdk/packages/core/src/extensions/context/compaction.ts`
- `sdk/packages/core/src/extensions/context/project-graph-index.ts`
- `sdk/packages/core/src/extensions/context/summarize-conversation.test.ts`
- `sdk/packages/core/src/extensions/context/summarize-conversation.ts`
- `sdk/packages/core/src/extensions/context/summarizer-reasoning.wire.test.ts`
- `sdk/packages/core/src/extensions/context/summary-generation.ts`
- `sdk/packages/core/src/extensions/context/yacf-compaction-policy.test.ts`
- `sdk/packages/core/src/extensions/context/yacf-compaction-policy.ts`
- `sdk/packages/core/src/extensions/context/yacf-input-projection.ts`
- `sdk/packages/core/src/extensions/context/yacf-memory-tools.ts`
- `sdk/packages/core/src/extensions/context/yacf-memory.test.ts`
- `sdk/packages/core/src/extensions/context/yacf-memory.ts`
- `sdk/packages/core/src/extensions/context/yacf-standing-instructions.ts`
- `sdk/packages/core/src/extensions/mcp/client.test.ts`
- `sdk/packages/core/src/extensions/mcp/client.ts`
- `sdk/packages/core/src/extensions/mcp/config-loader.ts`
- `sdk/packages/core/src/extensions/mcp/manager.ts`
- `sdk/packages/core/src/extensions/mcp/oauth.ts`
- `sdk/packages/core/src/extensions/mcp/plugin-server-registration.ts`
- `sdk/packages/core/src/extensions/mcp/policies.ts`
- `sdk/packages/core/src/extensions/mcp/timeout.ts`
- `sdk/packages/core/src/extensions/mcp/tools.ts`
- `sdk/packages/core/src/extensions/mcp/types.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-command-origin.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-config-loader.test.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-config-loader.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-contributions.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-loader.test.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-loader.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-module-import.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-registry.test.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-registry.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-sandbox-bootstrap.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-sandbox.test.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-sandbox.ts`
- `sdk/packages/core/src/extensions/plugin/plugin-targeting.ts`
- `sdk/packages/core/src/extensions/tools/command-guard-extension.test.ts`
- `sdk/packages/core/src/extensions/tools/command-guard-extension.ts`
- `sdk/packages/core/src/extensions/tools/definitions.test.ts`
- `sdk/packages/core/src/extensions/tools/definitions.ts`
- `sdk/packages/core/src/extensions/tools/executors/apply-patch.ts`
- `sdk/packages/core/src/extensions/tools/executors/bash.powershell.test.ts`
- `sdk/packages/core/src/extensions/tools/executors/bash.test.ts`
- `sdk/packages/core/src/extensions/tools/executors/bash.ts`
- `sdk/packages/core/src/extensions/tools/executors/editor.ts`
- `sdk/packages/core/src/extensions/tools/executors/file-read.ts`
- `sdk/packages/core/src/extensions/tools/executors/index.ts`
- `sdk/packages/core/src/extensions/tools/executors/search.test.ts`
- `sdk/packages/core/src/extensions/tools/executors/search.ts`
- `sdk/packages/core/src/extensions/tools/executors/web-fetch.ts`
- `sdk/packages/core/src/extensions/tools/helpers.run-commands.test.ts`
- `sdk/packages/core/src/extensions/tools/helpers.ts`
- `sdk/packages/core/src/extensions/tools/index.test.ts`
- `sdk/packages/core/src/extensions/tools/index.ts`
- `sdk/packages/core/src/extensions/tools/presets.test.ts`
- `sdk/packages/core/src/extensions/tools/presets.ts`
- `sdk/packages/core/src/extensions/tools/runtime.ts`
- `sdk/packages/core/src/extensions/tools/shell-contract.test.ts`
- `sdk/packages/core/src/extensions/tools/team/configured-agent-config.ts`
- `sdk/packages/core/src/extensions/tools/team/configured-agent-tool.ts`
- `sdk/packages/core/src/extensions/tools/team/delegated-agent.ts`
- `sdk/packages/core/src/extensions/tools/team/multi-agent.lifecycle.test.ts`
- `sdk/packages/core/src/extensions/tools/team/multi-agent.ts`
- `sdk/packages/core/src/extensions/tools/team/persistence-policy.test.ts`
- `sdk/packages/core/src/extensions/tools/team/persistence-policy.ts`
- `sdk/packages/core/src/extensions/tools/team/projections.ts`
- `sdk/packages/core/src/extensions/tools/team/spawn-agent-concurrency.test.ts`
- `sdk/packages/core/src/extensions/tools/team/spawn-agent-tool.test.ts`
- `sdk/packages/core/src/extensions/tools/team/spawn-agent-tool.ts`
- `sdk/packages/core/src/extensions/tools/team/subagent-prompts.ts`
- `sdk/packages/core/src/extensions/tools/team/team-tools.test.ts`
- `sdk/packages/core/src/extensions/tools/team/team-tools.ts`
- `sdk/packages/core/src/extensions/tools/team/ux-verification.test.ts`
- `sdk/packages/core/src/extensions/tools/team/ux-verification.ts`
- `sdk/packages/core/src/extensions/tools/types.ts`
- `sdk/packages/core/src/hooks/checkpoint-hooks.test.ts`
- `sdk/packages/core/src/hooks/checkpoint-hooks.ts`
- `sdk/packages/core/src/hooks/hook-extension.ts`
- `sdk/packages/core/src/hooks/hook-file-config.ts`
- `sdk/packages/core/src/hooks/hook-file-hooks.test.ts`
- `sdk/packages/core/src/hooks/hook-file-hooks.ts`
- `sdk/packages/core/src/hooks/subprocess-runner.ts`
- `sdk/packages/core/src/hooks/subprocess.ts`
- `sdk/packages/core/src/hub/client/connect.ts`
- `sdk/packages/core/src/hub/client/index.ts`
- `sdk/packages/core/src/hub/client/managed-hub-build-watcher.ts`
- `sdk/packages/core/src/hub/client/mcp.ts`
- `sdk/packages/core/src/hub/client/plugin-commands.ts`
- `sdk/packages/core/src/hub/client/providers.ts`
- `sdk/packages/core/src/hub/client/session-client.test.ts`
- `sdk/packages/core/src/hub/client/session-client.ts`
- `sdk/packages/core/src/hub/client/ui-client.ts`
- `sdk/packages/core/src/hub/daemon/bind-diagnostics.ts`
- `sdk/packages/core/src/hub/daemon/entry.test.ts`
- `sdk/packages/core/src/hub/daemon/entry.ts`
- `sdk/packages/core/src/hub/daemon/index.test.ts`
- `sdk/packages/core/src/hub/daemon/index.ts`
- `sdk/packages/core/src/hub/daemon/runtime-handlers.ts`
- `sdk/packages/core/src/hub/daemon/start-shared-server.test.ts`
- `sdk/packages/core/src/hub/daemon/start-shared-server.ts`
- `sdk/packages/core/src/hub/daemon/telemetry.ts`
- `sdk/packages/core/src/hub/discovery/defaults.test.ts`
- `sdk/packages/core/src/hub/discovery/defaults.ts`
- `sdk/packages/core/src/hub/discovery/index.ts`
- `sdk/packages/core/src/hub/discovery/instance-lock.degraded.test.ts`
- `sdk/packages/core/src/hub/discovery/instance-lock.ts`
- `sdk/packages/core/src/hub/index.ts`
- `sdk/packages/core/src/hub/runtime-host/hub-runtime-host.test.ts`
- `sdk/packages/core/src/hub/runtime-host/hub-runtime-host.ts`
- `sdk/packages/core/src/hub/server/agenda-task-hub.test.ts`
- `sdk/packages/core/src/hub/server/boundary.test.ts`
- `sdk/packages/core/src/hub/server/browser-websocket.test.ts`
- `sdk/packages/core/src/hub/server/browser-websocket.ts`
- `sdk/packages/core/src/hub/server/cloud-session-service.test.ts`
- `sdk/packages/core/src/hub/server/cloud-session-service.ts`
- `sdk/packages/core/src/hub/server/command-transport.ts`
- `sdk/packages/core/src/hub/server/fetch-wiring.test.ts`
- `sdk/packages/core/src/hub/server/handlers/approval-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/capability-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/client-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/connector-handlers.test.ts`
- `sdk/packages/core/src/hub/server/handlers/connector-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/context.ts`
- `sdk/packages/core/src/hub/server/handlers/mcp-apps-handlers.test.ts`
- `sdk/packages/core/src/hub/server/handlers/mcp-apps-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/mcp-management-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/provider-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/run-handlers.test.ts`
- `sdk/packages/core/src/hub/server/handlers/run-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/run-queue-handlers.ts`
- `sdk/packages/core/src/hub/server/handlers/session-event-projector.ts`
- `sdk/packages/core/src/hub/server/handlers/session-handlers.ts`
- `sdk/packages/core/src/hub/server/history-transfer.test.ts`
- `sdk/packages/core/src/hub/server/history-transfer.ts`
- `sdk/packages/core/src/hub/server/hub-capability-tool-executors.test.ts`
- `sdk/packages/core/src/hub/server/hub-client-contributions.ts`
- `sdk/packages/core/src/hub/server/hub-event-log.test.ts`
- `sdk/packages/core/src/hub/server/hub-event-log.ts`
- `sdk/packages/core/src/hub/server/hub-notifications.ts`
- `sdk/packages/core/src/hub/server/hub-plugins.test.ts`
- `sdk/packages/core/src/hub/server/hub-run-queue.test.ts`
- `sdk/packages/core/src/hub/server/hub-run-queue.ts`
- `sdk/packages/core/src/hub/server/hub-schedule-events.ts`
- `sdk/packages/core/src/hub/server/hub-server-options.ts`
- `sdk/packages/core/src/hub/server/hub-server-transport.ts`
- `sdk/packages/core/src/hub/server/hub-session-records.ts`
- `sdk/packages/core/src/hub/server/hub-upgrades.test.ts`
- `sdk/packages/core/src/hub/server/hub-user-instruction-rules.test.ts`
- `sdk/packages/core/src/hub/server/hub-websocket-server.ts`
- `sdk/packages/core/src/hub/server/mcp-management.test.ts`
- `sdk/packages/core/src/hub/server/mcp-oauth.test.ts`
- `sdk/packages/core/src/hub/server/native-transport.ts`
- `sdk/packages/core/src/hub/server/plugin-commands.test.ts`
- `sdk/packages/core/src/hub/server/providers.test.ts`
- `sdk/packages/core/src/hub/server/replay-wire.test.ts`
- `sdk/packages/core/src/hub/server/task-command-service.test.ts`
- `sdk/packages/core/src/hub/server/task-command-service.ts`
- `sdk/packages/core/src/hub/server/ui-events.test.ts`
- `sdk/packages/core/src/index.ts`
- `sdk/packages/core/src/logging/early-logger.ts`
- `sdk/packages/core/src/remote-config/integration.ts`
- `sdk/packages/core/src/remote/remote-environments.ts`
- `sdk/packages/core/src/runtime/capabilities/normalize-runtime-capabilities.ts`
- `sdk/packages/core/src/runtime/capabilities/runtime-capabilities.ts`
- `sdk/packages/core/src/runtime/config/agent-message-codec.test.ts`
- `sdk/packages/core/src/runtime/config/agent-message-codec.ts`
- `sdk/packages/core/src/runtime/config/agent-runtime-config-builder.test.ts`
- `sdk/packages/core/src/runtime/config/agent-runtime-config-builder.ts`
- `sdk/packages/core/src/runtime/host/history.ts`
- `sdk/packages/core/src/runtime/host/host.ts`
- `sdk/packages/core/src/runtime/host/local-runtime-host.e2e.test.ts`
- `sdk/packages/core/src/runtime/host/local-runtime-host.test.ts`
- `sdk/packages/core/src/runtime/host/local-runtime-host.ts`
- `sdk/packages/core/src/runtime/host/local/agent-event-bridge.test.ts`
- `sdk/packages/core/src/runtime/host/local/agent-event-bridge.ts`
- `sdk/packages/core/src/runtime/host/local/spawn-tool.ts`
- `sdk/packages/core/src/runtime/host/runtime-host-support.ts`
- `sdk/packages/core/src/runtime/host/runtime-host.ts`
- `sdk/packages/core/src/runtime/orchestration/oauth-refresh-lock.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-builder.configured-agent-execution.test.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-builder.test.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-builder.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-event-adapter.test.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-event-adapter.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-oauth-token-manager.ts`
- `sdk/packages/core/src/runtime/orchestration/runtime-parity.test.ts`
- `sdk/packages/core/src/runtime/orchestration/session-runtime-orchestrator.test.ts`
- `sdk/packages/core/src/runtime/orchestration/session-runtime-orchestrator.ts`
- `sdk/packages/core/src/runtime/orchestration/session-runtime-result-cache.test.ts`
- `sdk/packages/core/src/runtime/orchestration/session-runtime.ts`
- `sdk/packages/core/src/runtime/orchestration/team-persistence-writer.test.ts`
- `sdk/packages/core/src/runtime/orchestration/team-persistence-writer.ts`
- `sdk/packages/core/src/runtime/orchestration/user-input-builder.ts`
- `sdk/packages/core/src/runtime/safety/loop-detection.ts`
- `sdk/packages/core/src/runtime/safety/mistake-tracker.ts`
- `sdk/packages/core/src/runtime/tools/subprocess-sandbox.ts`
- `sdk/packages/core/src/runtime/tools/tool-approval.ts`
- `sdk/packages/core/src/runtime/tools/worker-sandbox.ts`
- `sdk/packages/core/src/runtime/turn-queue/pending-prompt-service.test.ts`
- `sdk/packages/core/src/runtime/turn-queue/pending-prompt-service.ts`
- `sdk/packages/core/src/services/agent-events.test.ts`
- `sdk/packages/core/src/services/agent-events.ts`
- `sdk/packages/core/src/services/cloud-handoff/publication.ts`
- `sdk/packages/core/src/services/connectors/active-connectors.ts`
- `sdk/packages/core/src/services/connectors/connector-autostart.test.ts`
- `sdk/packages/core/src/services/connectors/connector-autostart.ts`
- `sdk/packages/core/src/services/connectors/connector-child-env.ts`
- `sdk/packages/core/src/services/connectors/connector-cleanup.test.ts`
- `sdk/packages/core/src/services/connectors/connector-cleanup.ts`
- `sdk/packages/core/src/services/connectors/connector-supervisor.test.ts`
- `sdk/packages/core/src/services/connectors/connector-supervisor.ts`
- `sdk/packages/core/src/services/connectors/daemon-connector-reconnect.test.ts`
- `sdk/packages/core/src/services/connectors/daemon-connector-reconnect.ts`
- `sdk/packages/core/src/services/feature-flags/FeatureFlagsService.test.ts`
- `sdk/packages/core/src/services/feature-flags/FeatureFlagsService.ts`
- `sdk/packages/core/src/services/feature-flags/rimeforge-account-feature-flags.test.ts`
- `sdk/packages/core/src/services/feature-flags/rimeforge-account-feature-flags.ts`
- `sdk/packages/core/src/services/feature-flags/posthog.ts`
- `sdk/packages/core/src/services/feature-flags/providers.ts`
- `sdk/packages/core/src/services/global-settings.ts`
- `sdk/packages/core/src/services/llms/apihandler-agent-model-adapter.test.ts`
- `sdk/packages/core/src/services/llms/apihandler-agent-model-adapter.ts`
- `sdk/packages/core/src/services/llms/rimeforge-recommended-models.test.ts`
- `sdk/packages/core/src/services/llms/rimeforge-recommended-models.ts`
- `sdk/packages/core/src/services/llms/configured-provider-registry.ts`
- `sdk/packages/core/src/services/llms/handler-factory.routing.test.ts`
- `sdk/packages/core/src/services/llms/handler-factory.test.ts`
- `sdk/packages/core/src/services/llms/handler-factory.ts`
- `sdk/packages/core/src/services/llms/provider-defaults.test.ts`
- `sdk/packages/core/src/services/llms/provider-defaults.ts`
- `sdk/packages/core/src/services/llms/provider-settings.ts`
- `sdk/packages/core/src/services/llms/runtime-registry.ts`
- `sdk/packages/core/src/services/llms/runtime-types.ts`
- `sdk/packages/core/src/services/local-runtime-bootstrap.startup.test.ts`
- `sdk/packages/core/src/services/local-runtime-bootstrap.test.ts`
- `sdk/packages/core/src/services/local-runtime-bootstrap.ts`
- `sdk/packages/core/src/services/marketplace.test.ts`
- `sdk/packages/core/src/services/marketplace.ts`
- `sdk/packages/core/src/services/mcp-management.ts`
- `sdk/packages/core/src/services/mcp-oauth-service.ts`
- `sdk/packages/core/src/services/plugin-command-api.ts`
- `sdk/packages/core/src/services/plugin-commands.test.ts`
- `sdk/packages/core/src/services/plugin-commands.ts`
- `sdk/packages/core/src/services/plugin-install.test.ts`
- `sdk/packages/core/src/services/plugin-install.ts`
- `sdk/packages/core/src/services/plugin-mcp-settings.ts`
- `sdk/packages/core/src/services/plugin-tools.test.ts`
- `sdk/packages/core/src/services/plugin-tools.ts`
- `sdk/packages/core/src/services/plugin-uninstall.test.ts`
- `sdk/packages/core/src/services/plugin-uninstall.ts`
- `sdk/packages/core/src/services/providers/legacy-provider-credentials.ts`
- `sdk/packages/core/src/services/providers/local-provider-registry.ts`
- `sdk/packages/core/src/services/providers/local-provider-service.test.ts`
- `sdk/packages/core/src/services/providers/local-provider-service.ts`
- `sdk/packages/core/src/services/providers/provider-config-fields.test.ts`
- `sdk/packages/core/src/services/providers/provider-config-fields.ts`
- `sdk/packages/core/src/services/providers/provider-readiness.ts`
- `sdk/packages/core/src/services/session-data.test.ts`
- `sdk/packages/core/src/services/session-data.ts`
- `sdk/packages/core/src/services/session-import/claude-code.ts`
- `sdk/packages/core/src/services/session-import/codex.ts`
- `sdk/packages/core/src/services/session-import/opencode.ts`
- `sdk/packages/core/src/services/session-import/sanitize.ts`
- `sdk/packages/core/src/services/session-import/session-import.test.ts`
- `sdk/packages/core/src/services/session-import/types.ts`
- `sdk/packages/core/src/services/session-telemetry.test.ts`
- `sdk/packages/core/src/services/session-telemetry.ts`
- `sdk/packages/core/src/services/storage/file-team-store.ts`
- `sdk/packages/core/src/services/storage/provider-settings-legacy-migration.test.ts`
- `sdk/packages/core/src/services/storage/provider-settings-legacy-migration.ts`
- `sdk/packages/core/src/services/storage/provider-settings-manager.ts`
- `sdk/packages/core/src/services/storage/sqlite-session-store.ts`
- `sdk/packages/core/src/services/storage/sqlite-team-store.migration.test.ts`
- `sdk/packages/core/src/services/storage/sqlite-team-store.test.ts`
- `sdk/packages/core/src/services/storage/sqlite-team-store.ts`
- `sdk/packages/core/src/services/telemetry/ITelemetryAdapter.ts`
- `sdk/packages/core/src/services/telemetry/OpenTelemetryProvider.test.ts`
- `sdk/packages/core/src/services/telemetry/OpenTelemetryProvider.ts`
- `sdk/packages/core/src/services/telemetry/TelemetryLoggerSink.ts`
- `sdk/packages/core/src/services/telemetry/TelemetryService.test.ts`
- `sdk/packages/core/src/services/telemetry/TelemetryService.ts`
- `sdk/packages/core/src/services/telemetry/core-events.test.ts`
- `sdk/packages/core/src/services/telemetry/core-events.ts`
- `sdk/packages/core/src/services/telemetry/distinct-id.ts`
- `sdk/packages/core/src/services/telemetry/run-health.test.ts`
- `sdk/packages/core/src/services/telemetry/run-health.ts`
- `sdk/packages/core/src/services/telemetry/scoped-telemetry.ts`
- `sdk/packages/core/src/services/usage.test.ts`
- `sdk/packages/core/src/services/usage.ts`
- `sdk/packages/core/src/services/workspace/agent-schedules-workspace.ts`
- `sdk/packages/core/src/services/workspace/chat-workspace.test.ts`
- `sdk/packages/core/src/services/workspace/chat-workspace.ts`
- `sdk/packages/core/src/services/workspace/file-indexer.ts`
- `sdk/packages/core/src/services/workspace/mention-enricher.ts`
- `sdk/packages/core/src/services/workspace/workspace-manager.ts`
- `sdk/packages/core/src/services/workspace/workspace-manifest.test.ts`
- `sdk/packages/core/src/services/workspace/workspace-manifest.ts`
- `sdk/packages/core/src/services/workspace/workspace-telemetry.test.ts`
- `sdk/packages/core/src/services/workspace/workspace-telemetry.ts`
- `sdk/packages/core/src/session/checkpoint-restore.ts`
- `sdk/packages/core/src/session/display-messages.test.ts`
- `sdk/packages/core/src/session/display-messages.ts`
- `sdk/packages/core/src/session/history-origin.ts`
- `sdk/packages/core/src/session/index.ts`
- `sdk/packages/core/src/session/models/session-compaction.ts`
- `sdk/packages/core/src/session/models/session-row.ts`
- `sdk/packages/core/src/session/persisted-tool-result-content.ts`
- `sdk/packages/core/src/session/search/session-history-search.test.ts`
- `sdk/packages/core/src/session/search/session-history-search.ts`
- `sdk/packages/core/src/session/services/file-session-service.ts`
- `sdk/packages/core/src/session/services/message-builder-recovery.test.ts`
- `sdk/packages/core/src/session/services/message-builder.read-files.test.ts`
- `sdk/packages/core/src/session/services/message-builder.test.ts`
- `sdk/packages/core/src/session/services/message-builder.ts`
- `sdk/packages/core/src/session/services/persistence-service.ts`
- `sdk/packages/core/src/session/services/session-service.ts`
- `sdk/packages/core/src/session/services/tool-result-cache.ts`
- `sdk/packages/core/src/session/session-snapshot.ts`
- `sdk/packages/core/src/session/session-versioning-service.ts`
- `sdk/packages/core/src/session/stores/conversation-store.test.ts`
- `sdk/packages/core/src/session/stores/conversation-store.ts`
- `sdk/packages/core/src/session/stores/session-manifest-store.ts`
- `sdk/packages/core/src/session/stores/team-persistence-store.ts`
- `sdk/packages/core/src/session/team/team-child-session-manager.ts`
- `sdk/packages/core/src/session/team/team-session-coordinator.test.ts`
- `sdk/packages/core/src/session/team/team-session-coordinator.ts`
- `sdk/packages/core/src/session/user-run-messages.ts`
- `sdk/packages/core/src/settings/settings-service.test.ts`
- `sdk/packages/core/src/tasks/agenda-task-api.ts`
- `sdk/packages/core/src/tasks/agenda-task-manager.test.ts`
- `sdk/packages/core/src/tasks/agenda-task-manager.ts`
- `sdk/packages/core/src/tasks/agenda-task-tool.test.ts`
- `sdk/packages/core/src/tasks/agenda-task-tool.ts`
- `sdk/packages/core/src/tasks/specs/task-spec-file-store.ts`
- `sdk/packages/core/src/tasks/specs/task-spec-parser.ts`
- `sdk/packages/core/src/tasks/store/sqlite-task-store.test.ts`
- `sdk/packages/core/src/tasks/store/sqlite-task-store.ts`
- `sdk/packages/core/src/tasks/store/task-schema.ts`
- `sdk/packages/core/src/tasks/task-location.ts`
- `sdk/packages/core/src/tasks/task-tool.ts`
- `sdk/packages/core/src/types.ts`
- `sdk/packages/core/src/types/common.ts`
- `sdk/packages/core/src/types/config.ts`
- `sdk/packages/core/src/types/events.ts`
- `sdk/packages/core/src/types/session.ts`
- `sdk/packages/core/src/types/sessions.ts`
- `sdk/packages/core/src/types/storage.ts`
- `sdk/packages/core/tsconfig.json`
- `sdk/packages/core/tsconfig.smoke.json`
- `sdk/packages/llms/AGENTS.md`
- `sdk/packages/llms/README.md`
- `sdk/packages/llms/package.json`
- `sdk/packages/llms/scripts/generate-models.ts`
- `sdk/packages/llms/scripts/models/generate-models-dev.ts`
- `sdk/packages/llms/src/catalog/catalog-rimeforge-recommended.ts`
- `sdk/packages/llms/src/catalog/catalog.generated.ts`
- `sdk/packages/llms/src/catalog/model-operation.test.ts`
- `sdk/packages/llms/src/catalog/model-operation.ts`
- `sdk/packages/llms/src/catalog/types.ts`
- `sdk/packages/llms/src/catalog/vercel-transcription-models.ts`
- `sdk/packages/llms/src/index.browser.ts`
- `sdk/packages/llms/src/index.ts`
- `sdk/packages/llms/src/providers/ai-sdk-reasoning.test.ts`
- `sdk/packages/llms/src/providers/ai-sdk.retry-empty-response.test.ts`
- `sdk/packages/llms/src/providers/ai-sdk.tool-calls.test.ts`
- `sdk/packages/llms/src/providers/ai-sdk.ts`
- `sdk/packages/llms/src/providers/billing.ts`
- `sdk/packages/llms/src/providers/builtin-types.ts`
- `sdk/packages/llms/src/providers/builtins-runtime.ts`
- `sdk/packages/llms/src/providers/builtins.test.ts`
- `sdk/packages/llms/src/providers/builtins.ts`
- `sdk/packages/llms/src/providers/rimeforge-client-headers.test.ts`
- `sdk/packages/llms/src/providers/rimeforge-client-headers.ts`
- `sdk/packages/llms/src/providers/compat.ts`
- `sdk/packages/llms/src/providers/config.ts`
- `sdk/packages/llms/src/providers/error-classification.ts`
- `sdk/packages/llms/src/providers/errors.ts`
- `sdk/packages/llms/src/providers/format.ts`
- `sdk/packages/llms/src/providers/gateway.test.ts`
- `sdk/packages/llms/src/providers/gateway.ts`
- `sdk/packages/llms/src/providers/handler.ts`
- `sdk/packages/llms/src/providers/http.ts`
- `sdk/packages/llms/src/providers/messages.ts`
- `sdk/packages/llms/src/providers/middleware/split-tool-images.ts`
- `sdk/packages/llms/src/providers/model-capabilities.test.ts`
- `sdk/packages/llms/src/providers/model-capabilities.ts`
- `sdk/packages/llms/src/providers/model-facts.ts`
- `sdk/packages/llms/src/providers/model-operations.test.ts`
- `sdk/packages/llms/src/providers/model-operations.ts`
- `sdk/packages/llms/src/providers/model-registry.ts`
- `sdk/packages/llms/src/providers/model-tools.test.ts`
- `sdk/packages/llms/src/providers/model-tools.ts`
- `sdk/packages/llms/src/providers/opencode-go.test.ts`
- `sdk/packages/llms/src/providers/openrouter-image-transport.test.ts`
- `sdk/packages/llms/src/providers/provider-ids.generated.ts`
- `sdk/packages/llms/src/providers/providers.generated.ts`
- `sdk/packages/llms/src/providers/registry.ts`
- `sdk/packages/llms/src/providers/request-headers.ts`
- `sdk/packages/llms/src/providers/routing/anthropic-compatible.test.ts`
- `sdk/packages/llms/src/providers/routing/anthropic-compatible.ts`
- `sdk/packages/llms/src/providers/routing/bedrock-cache-point.test.ts`
- `sdk/packages/llms/src/providers/routing/bedrock-cache-point.ts`
- `sdk/packages/llms/src/providers/routing/generic-compatible.ts`
- `sdk/packages/llms/src/providers/routing/glm-thinking.ts`
- `sdk/packages/llms/src/providers/routing/minimax-thinking.ts`
- `sdk/packages/llms/src/providers/routing/portable-reasoning.ts`
- `sdk/packages/llms/src/providers/routing/provider-option-rules.ts`
- `sdk/packages/llms/src/providers/routing/provider-options-types.ts`
- `sdk/packages/llms/src/providers/routing/provider-options.test.ts`
- `sdk/packages/llms/src/providers/routing/provider-options.ts`
- `sdk/packages/llms/src/providers/routing/reasoning-codecs.ts`
- `sdk/packages/llms/src/providers/routing/reasoning-options.test.ts`
- `sdk/packages/llms/src/providers/routing/reasoning-options.ts`
- `sdk/packages/llms/src/providers/routing/utils.ts`
- `sdk/packages/llms/src/providers/stream.ts`
- `sdk/packages/llms/src/providers/vendors/anthropic.test.ts`
- `sdk/packages/llms/src/providers/vendors/anthropic.ts`
- `sdk/packages/llms/src/providers/vendors/bedrock.test.ts`
- `sdk/packages/llms/src/providers/vendors/bedrock.ts`
- `sdk/packages/llms/src/providers/vendors/bedrock.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/rimeforge.test.ts`
- `sdk/packages/llms/src/providers/vendors/rimeforge.ts`
- `sdk/packages/llms/src/providers/vendors/community.ts`
- `sdk/packages/llms/src/providers/vendors/google.test.ts`
- `sdk/packages/llms/src/providers/vendors/google.ts`
- `sdk/packages/llms/src/providers/vendors/google.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/interleaved-reasoning.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/mistral.ts`
- `sdk/packages/llms/src/providers/vendors/ollama.test.ts`
- `sdk/packages/llms/src/providers/vendors/ollama.ts`
- `sdk/packages/llms/src/providers/vendors/ollama.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/openai-compatible.test.ts`
- `sdk/packages/llms/src/providers/vendors/openai-compatible.ts`
- `sdk/packages/llms/src/providers/vendors/openai-compatible.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/openai.test.ts`
- `sdk/packages/llms/src/providers/vendors/openai.ts`
- `sdk/packages/llms/src/providers/vendors/openai.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/sapaicore.wire.test.ts`
- `sdk/packages/llms/src/providers/vendors/types.ts`
- `sdk/packages/llms/src/providers/vendors/vertex.test.ts`
- `sdk/packages/llms/src/providers/vendors/vertex.ts`
- `sdk/packages/llms/src/tests/provider-live-config.ts`
- `sdk/packages/llms/src/tests/provider-vcr.test.ts`
- `sdk/packages/llms/src/tests/provider-vcr/README.md`
- `sdk/packages/llms/src/transcription.ts`
- `sdk/packages/llms/tsconfig.dev.json`
- `sdk/packages/sdk/bun.mts`
- `sdk/packages/sdk/package.json`
- `sdk/packages/sdk/src/index.ts`
- `sdk/packages/shared/README.md`
- `sdk/packages/shared/package.json`
- `sdk/packages/shared/src/agent.ts`
- `sdk/packages/shared/src/agents/types.ts`
- `sdk/packages/shared/src/automation/schemas.ts`
- `sdk/packages/shared/src/cron/cron-spec-types.ts`
- `sdk/packages/shared/src/extensions/context.ts`
- `sdk/packages/shared/src/extensions/contribution-registry.ts`
- `sdk/packages/shared/src/index.browser.ts`
- `sdk/packages/shared/src/index.ts`
- `sdk/packages/shared/src/llms/model-info.ts`
- `sdk/packages/shared/src/prompt/rimeforge.test.ts`
- `sdk/packages/shared/src/prompt/rimeforge.ts`
- `sdk/packages/shared/src/prompt/system/act.ts`
- `sdk/packages/shared/src/prompt/system/index.ts`
- `sdk/packages/shared/src/prompt/system/yolo.ts`
- `sdk/packages/shared/src/providers/defaults.ts`
- `sdk/packages/shared/src/rpc/runtime.ts`
- `sdk/packages/shared/src/runtime/rimeforge-environment.ts`
- `sdk/packages/shared/src/storage/paths.ts`
- `sdk/packages/shared/src/team/types.ts`
- `sdk/packages/ui/ADOPTION.md`
- `sdk/packages/ui/README.md`
- `sdk/packages/ui/components/agent-chat/tool-diff.tsx`
- `sdk/packages/ui/components/agent-chat/tool-summary/parsers.ts`
- `sdk/packages/ui/components/agent-ux-verification.tsx`
- `sdk/packages/ui/components/generated-media.tsx`
- `sdk/packages/ui/components/markdown.ts`
- `sdk/packages/ui/components/mermaid-diagram.ts`
- `sdk/packages/ui/components/mermaid-dom.ts`
- `sdk/packages/ui/package.json`
- `sdk/packages/ui/scripts/generate-theme.ts`
- `sdk/packages/ui/scripts/smoke-package.ts`
- `sdk/packages/ui/scripts/validate-theme.ts`
- `sdk/packages/ui/stories/agent-chat.stories.tsx`
- `sdk/packages/ui/stories/agent-ux-verification.stories.tsx`
- `sdk/packages/ui/stories/foundations.stories.tsx`
- `sdk/packages/ui/tests/agent-chat.test.tsx`
- `sdk/packages/ui/tests/agent-ux-verification.test.tsx`
- `sdk/packages/ui/tests/generated-media.test.tsx`
- `sdk/packages/ui/tests/markdown-diagram-links.test.ts`
- `sdk/packages/ui/tests/package.test.ts`
- `sdk/packages/ui/tests/theme.test.ts`
- `sdk/packages/ui/theme/base.css`
- `sdk/packages/ui/theme/index.css`
- `sdk/packages/ui/theme/tokens.css`
- `sdk/scripts/check-publish.ts`
- `sdk/scripts/ci-node-smoke.ts`
- `sdk/scripts/version.ts`
- `sdk/tsconfig.json`
