# RimeForge

<img src="apps/vscode/assets/icons/icon.png" alt="RimeForge" width="160" />

A local-first coding agent.

RimeForge is a fork of Cline focused on user-supplied OpenAI-compatible API endpoints, named local/server model profiles and automatic context compression.


![A coding task, tool execution and illustrative test results.](docs/rimeforge/showcase/overview.png)

*Illustrative UI mockup — A coding task, tool execution and illustrative test results.*

[Install from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Cryosimorgh.rimeforge)

## Install or update the VS Code extension (Windows)

1. Download the latest numbered `rimeforge-5.0.N.vsix` from the [RimeForge GitHub releases](https://github.com/Cryosimorgh/YACF/releases).
2. Open PowerShell in the directory containing the downloaded file and run:

```powershell
code --install-extension .\rimeforge-5.0.N.vsix --force
```

3. In VS Code, run **Developer: Reload Window** from the Command Palette.
4. Open RimeForge → Settings → API Configuration. Add a profile, enter the server base URL and API key, choose a discovered model (or enter its ID manually), set its context limits, and select **Save and use**.

RimeForge installs as `Cryosimorgh.rimeforge`, with separate VS Code commands and view IDs. The `--force` flag updates this package only, not the original Cline extension. If you installed an earlier RimeForge build under `Cryosimorgh.claude-dev`, uninstall that older fork manually after preserving any needed settings. Do not uninstall the original Cline (`saoudrizwan.claude-dev`). The default RimeForge data directory is `~/.rimeforge/data`; old shared Cline settings are not automatically copied. Re-enter your API profiles or migrate only data you own. Existing project `.yacf` graphs remain compatible.

## Automatic updates

Numbered builds use versions such as `5.0.123`, embedded in both the extension and GitHub release/VSIX filename. Install one numbered build manually to enable the updater.

RimeForge checks GitHub at startup and every 30 minutes. Enable **RimeForge › Updates: Auto Download** in VS Code user settings (off by default), or choose **Enable automatic updates** in the update notification. The extension verifies the SHA-256 digest, size, publisher, extension ID and version before installing the newer VSIX over the existing installation. Installation and automatic VS Code reload wait until the local task, queued prompts and unsaved editors are idle. Disable automatic checks with `rimeforge.updates.checkAutomatically`. Run **RimeForge: Check for Updates** from the Command Palette at any time. Only the Windows desktop extension is supported by this updater.

## Composer and Git integration

The compact toolbar below the prompt contains individual auto-approval toggles, Skills, reasoning effort/style, Graphize and Git completion controls. Click an icon to open its settings or toggle the corresponding permission.


![Approval controls, optional Git completion and branch selection.](docs/rimeforge/showcase/composer-git.png)

*Illustrative UI mockup — Approval controls, optional Git completion and branch selection.*


## Switch models without closing the chat

Select another API profile in Settings → API Configuration. Changes apply at the idle session boundary, preserving chat history. If a turn or queued prompts are running, the new profile takes effect when they finish. Selecting a different endpoint permits the same conversation context to be sent to that endpoint on subsequent requests.


![Named API profiles, context limits and reasoning preferences.](docs/rimeforge/showcase/api-profiles.png)

*Illustrative UI mockup — Named API profiles, context limits and reasoning preferences.*


## Persistent task memory (experimental)

RimeForge exposes an internal `context_memory` tool to the active model. Click **Graphize this project** below the prompt box or in Settings → General, or type `/ingest-project`, to build a Git-trackable `.yacf/graph.jsonl` repository map. The deterministic index covers eligible tracked and non-ignored source files, recording declarations, bounded line-numbered snippets, import references, resolved dependencies and reverse dependencies. Use `context_memory` operation `locate` for ranked graph-first retrieval; stale matches are flagged and require targeted live reads. Verified task completion refreshes the same graph, reusing unchanged content hashes and removing deleted files. Large, generated, ignored, binary and likely secret-bearing files are skipped; review the graph before committing. Static dependency extraction is best effort, not a complete language parser. The model can search prior notes, read evidence by record ID, log approaches and stage graph updates. Raw task evidence resides in `~/.yacf/tasks/`; verified completion reported by the model triggers consolidation of notes and graph updates and removal of temporary dumps. Existing Git history is not changed. Do not commit confidential memory files without reviewing them. Oversized textual user inputs are projected into retrievable journal references before inference without changing canonical history. Closely repeated model-based compactions use the existing deterministic fallback. Automatic request forking, objective verification, global promotion and autonomous skill evolution are not yet implemented.


![Example graph-backed symbol lookup and candidate source references. This does not depict an interactive node editor.](docs/rimeforge/showcase/repository-index.png)

*Illustrative UI mockup — Example graph-backed symbol lookup and candidate source references. This does not depict an interactive node editor.*


![Synthetic before/after context counts and a saved standing instruction; not a measured benchmark.](docs/rimeforge/showcase/context-memory.png)

*Illustrative UI mockup — Synthetic before/after context counts and a saved standing instruction; not a measured benchmark.*

## Skills

Click the **Skills** icon in the compact toolbar below the prompt box. Use Global or Workspace to create a new skill, edit its SKILL.md, enable/disable, or delete it. Import a downloaded or cloned skill by entering the absolute path to its folder or SKILL.md and choosing the installation scope. Bundled references and scripts are copied, not executed. Imported skills start disabled; review their instructions before enabling.

Click **Use /name** to insert the skill command into your draft, or type /name yourself and add your request. The inherited SDK also discovers enabled skills and loads relevant instructions on demand. Existing shared .agents/skills and legacy skill locations remain supported. New skills are stored in .agents/skills in the workspace or home directory. No account or hosted marketplace is needed. Restart the task if the running agent has cached its skill list.


![Workspace and global skills, including example selection in Plan mode.](docs/rimeforge/showcase/skills.png)

*Illustrative UI mockup — Workspace and global skills, including example selection in Plan mode.*

## Experimental reasoning styles

Use the Reasoning effort and Reasoning style icon menus below the prompt box (also available in API Configuration). Changes are saved to the active profile; a running task is not interrupted and settings apply after the task and its queued prompts become idle. Choose Native (unchanged), Compact (short draft notes), Symbolic (equations and invariants), or Adaptive (short routine reasoning, deeper verification for difficult work). This is a system-prompt preference, not latent reasoning or raw token compression. Native remains the default. Reasoning effort is independent.

### Compare your local models

With Node 22.16 or newer, from the repository root:

```powershell
$env:YACF_BASE_URL = "http://localhost:8000/v1"
$env:YACF_MODEL = "your-model-id"
$env:YACF_API_KEY = "your-key"
$env:YACF_REPEATS = "3"
node --experimental-strip-types scripts/yacf-reasoning-benchmark.mjs > reasoning-results.json
```

Optional: set `YACF_REASONING_EFFORT` and `YACF_MAX_TOKENS` to fix the effort and output limit across styles. The harness compares exact-answer correctness, errors, reported prompt/completion/reasoning tokens, latency, and output tokens on correct answers. Missing usage is reported as missing rather than estimated. The small programming/logic suite is a screening test, not proof of coding-agent accuracy. It does not execute generated code or establish that any style improves accuracy. Run representative repository tasks and their existing test suites before adopting a new default.

---


## Chat navigation

Reasoning and consecutive background tool activity are collapsed by default. Approvals, errors and final responses remain visible. The dot rail navigates between prompts. Internal SDK/protocol identifiers and existing repository graph format are retained for compatibility; the VS Code extension identity and default global storage are separate. This project derives from [Cline](https://github.com/cline/cline), licensed under Apache-2.0; original license and notices remain applicable.


![Indexed quotes, attachments, queued follow-ups and Shove.](docs/rimeforge/showcase/conversation-controls.png)

*Illustrative UI mockup — Indexed quotes, attachments, queued follow-ups and Shove.*

### Development and compliance

RimeForge's development and release preparation are substantially AI-assisted using ChatGPT; the VSIX is built by GitHub Actions. Original license and attribution obligations remain applicable. If you identify a potential licensing or attribution oversight, please [report the affected file or release](https://github.com/Cryosimorgh/YACF/issues) so the maintainer can review the notice and make appropriate corrections. See [NOTICE](https://github.com/Cryosimorgh/YACF/blob/main/NOTICE) and [modification records](https://github.com/Cryosimorgh/YACF/blob/main/MODIFIED_FILES.md). This disclosure does not waive licensing obligations.
