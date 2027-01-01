# RimeForge

<img src="apps/vscode/assets/icons/icon.png" alt="RimeForge" width="160" />

A local-first coding agent.

RimeForge is a fork of Rimeforge focused on user-supplied OpenAI-compatible API endpoints, named local/server model profiles and automatic context compression.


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

RimeForge installs as `Cryosimorgh.rimeforge`, with separate VS Code commands and view IDs. The `--force` flag updates this package only, not the original Rimeforge extension. If you installed an earlier RimeForge build under `Cryosimorgh.claude-dev`, uninstall that older fork manually after preserving any needed settings. Do not uninstall the original Rimeforge (`saoudrizwan.claude-dev`). The default RimeForge data directory is `~/.rimeforge/data`; old shared Rimeforge settings are not automatically copied. Re-enter your API profiles or migrate only data you own. Existing project `.yacf` graphs remain compatible.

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

RimeForge exposes an internal `context_memory` tool to the active model. Click **Graphize this project** below the prompt box or in Settings → General, or type `/ingest-project`, to build a Git-trackable compressed `.yacf/graph.json.gz` repository map (legacy `graph.jsonl` is supported). The deterministic index covers eligible tracked and non-ignored source files, recording declarations, bounded line-numbered snippets, import references, resolved dependencies and reverse dependencies. Use `context_memory` operation `locate` for ranked graph-first retrieval; stale matches are flagged and require targeted live reads. Verified task completion refreshes the same graph, reusing unchanged content hashes and removing deleted files. Large, generated, ignored, binary and likely secret-bearing files are skipped; review the graph before committing. Static dependency extraction is best effort, not a complete language parser. The model can search prior notes, read evidence by record ID, log approaches and stage graph updates. Raw task evidence resides in `~/.yacf/tasks/`; verified completion reported by the model triggers consolidation of notes and graph updates and removal of temporary dumps. Existing Git history is not changed. Do not commit confidential memory files without reviewing them. Oversized textual user inputs are projected into retrievable journal references before inference without changing canonical history. Closely repeated model-based compactions use the existing deterministic fallback. Automatic request forking, objective verification, global promotion and autonomous skill evolution are not yet implemented.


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

Reasoning and consecutive background tool activity are collapsed by default. Approvals, errors and final responses remain visible. The dot rail navigates between prompts. Internal SDK/protocol identifiers and existing repository graph format are retained for compatibility; the VS Code extension identity and default global storage are separate. This project derives from [Rimeforge](https://github.com/rimeforge/rimeforge), licensed under Apache-2.0; original license and notices remain applicable.


![Indexed quotes, attachments, queued follow-ups and Shove.](docs/rimeforge/showcase/conversation-controls.png)

*Illustrative UI mockup — Indexed quotes, attachments, queued follow-ups and Shove.*

### Development and compliance

RimeForge's development and release preparation are substantially AI-assisted using ChatGPT; the VSIX is built by GitHub Actions. Original license and attribution obligations remain applicable. If you identify a potential licensing or attribution oversight, please [report the affected file or release](https://github.com/Cryosimorgh/YACF/issues) so the maintainer can review the notice and make appropriate corrections. See [NOTICE](https://github.com/Cryosimorgh/YACF/blob/main/NOTICE) and [modification records](https://github.com/Cryosimorgh/YACF/blob/main/MODIFIED_FILES.md). This disclosure does not waive licensing obligations.

---

## Changelog: differences from upstream Rimeforge

Snapshot: **8 December 2026 — RimeForge v5.0.70**. At this snapshot RimeForge was 82 commits ahead of Rimeforge and one commit behind, before this documentation update.

[Compare the repositories](https://github.com/Cryosimorgh/YACF/compare/rimeforge:main...Cryosimorgh:main) · [Release v5.0.70](https://github.com/Cryosimorgh/YACF/releases/tag/rimeforge-v5.0.70) · [Release CI](https://github.com/Cryosimorgh/YACF/actions/runs/48024109837)

The following records additions, modifications and intentionally disabled functionality relative to the upstream project. It does not claim that inherited Rimeforge capabilities originated in RimeForge.

### 1. AI models and API management

| Area | Rimeforge baseline | RimeForge change |
| --- | --- | --- |
| Providers | Broad provider ecosystem | OpenAI-compatible BYOK focus |
| API configuration | Provider/model settings | Multiple named, persistent endpoint profiles |
| Credentials | Provider configuration | Isolated credentials per profile |
| Model discovery | Provider-dependent | Automatic endpoint discovery and manual model ID |
| Model switching | Existing model selection | Switch profiles within the same conversation at an idle session boundary |
| Context and output limits | Provider/model-dependent | Explicit per-profile limits |
| Reasoning effort | Model-dependent | Per-profile setting in API configuration and composer |
| Reasoning style | Standard model behaviour | Native, Compact, Symbolic and Adaptive preferences |
| Hosted services | Optional Rimeforge services | BYOK-oriented workflow; no RimeForge subscription |

Reasoning styles: **Native** leaves behaviour unchanged; **Compact** encourages concise notes; **Symbolic** emphasizes equations, constraints and invariants; **Adaptive** encourages economical routine reasoning and deeper verification for difficult work. These are prompt preferences, not modifications to model weights or latent reasoning.

A reproducible local-model benchmark compares correctness, latency and reported token usage across styles. No improvement is guaranteed; see the benchmark procedure above.

### 2. Context compression and token management

RimeForge extends Rimeforge's inherited compaction infrastructure.

| Capability | Modification |
| --- | --- |
| Compaction policy | Normally triggers at 90% of the effective input budget and targets 50% |
| Output reservation | Accounts for configured generation capacity before inference |
| Request preflight | Estimates the complete incoming request |
| Calibration | Uses prior reported usage to adjust the estimated budget conservatively |
| Oversized inputs | Projects large textual inputs into retrievable journal references |
| Canonical history | Preserved during oversized-input projection |
| Large new prompts | Adjusts the target around protected incoming context |
| Compaction failure | Deterministic fallback |
| Repeated attempts | Hysteresis and suppression of closely repeated compaction |
| Validation | Rejects ineffective compaction that does not sufficiently reduce context |

[Compaction policy](sdk/packages/core/src/extensions/context/yacf-compaction-policy.ts)

### 3. Repository intelligence — Graphize

| Capability | Modification |
| --- | --- |
| Entry points | Composer, General Settings and `/ingest-project` |
| Persistence | Repository-associated, Git-trackable index |
| Indexing | Deterministic declarations, qualified names, file paths and source spans |
| Relationships | Imports, candidate calls, dependencies and reverse dependencies |
| Symbol disambiguation | Qualified names and symbol IDs |
| Incremental refresh | Reuses content hashes and reindexes changed files; removes deleted entries |
| Storage | Compressed `graph.json.gz`; legacy JSONL compatibility |
| Retrieval | Ranked graph-first lookup and automatic relevant context at task start |
| Batched queries | Up to three exact symbol queries |
| Bounded source reads | Up to 120 lines per requested range |
| Stale evidence | Flags stale results for targeted live verification |
| Warm lookups | Regression coverage for avoiding source rereads |
| Exclusions | Large, generated, ignored, binary and likely secret-bearing files |

The index records candidate static relationships, not compiler-verified call graphs. Review project graph and memory data before committing. An interactive node editor is not implemented.

[Memory implementation](sdk/packages/core/src/extensions/context/yacf-memory.ts) · [Graph index](sdk/packages/core/src/extensions/context/project-graph-index.ts)

### 4. Persistent task memory

- Records task evidence, findings, project knowledge, global notes, successful or failed approaches and progress checkpoints.
- Retrieves prior evidence through search and record IDs.
- Stages semantic summaries and graph updates; consolidates after runtime completion reported as verified by the agent.
- Removes temporary task evidence dumps after consolidation where applicable.
- Persists explicitly authorized standing instructions across sessions and injects them within a bounded context budget.
- Distinguishes user-authorized instructions from ordinary stored evidence.

The new internal `context_memory` tool provides:

| Operation | Purpose |
| --- | --- |
| `index_project` | Build the index |
| `locate` | Find symbols and candidate relationships |
| `read_symbols` | Retrieve exact symbol implementations |
| `read_source` | Read bounded source ranges |
| `search` | Search stored evidence |
| `read` | Retrieve records |
| `instructions` | Retrieve standing instructions |
| `note` | Record findings |
| `approach` | Record attempted solutions and outcomes |
| `propose_graph` | Stage graph updates |
| `checkpoint` | Record progress |
| `finish` | Mark verification for later consolidation |

This is persistent knowledge retrieval, not model training. Agent-reported completion is not independent proof of correctness.

[Tool definitions](sdk/packages/core/src/extensions/context/yacf-memory-tools.ts)

### 5. Task execution and interruption

- Extends the inherited task queue with explicit follow-up delivery controls.
- Cooperative steering and **Shove** redirect ongoing work at supported execution/request boundaries.
- Preserves partial-response continuation and exposed Shove handoffs.
- Handles late steering instructions and follow-ups crossing phase transitions.
- Accounts for queued prompts when determining task completion and notification eligibility.

### 6. Skills and Plan/Act modes

- Exposes the inherited skills infrastructure directly in the composer.
- Create, edit, import, enable, disable and delete global or workspace skills.
- Imports local directories or SKILL.md; bundled references and scripts are copied without executing them.
- Imported skills are initially disabled for review.
- Supports explicit skill invocation using `/skill-name`.
- Requires relevant skill discovery before work in both Plan and Act.
- Clarifies the read-only Plan contract and implementation-oriented Act contract.
- Supports persistent user-authorized standing instructions.

### 7. Composer and conversation experience

- Collapsible reasoning and consecutive background tool activity; approvals, errors and final responses remain visible.
- Interactive dot rail for navigation between user prompts.
- Compact composer toolbar with individual approval controls, model/profile selector, skills, reasoning effort/style, Graphize and Git completion.
- Exact selection quoting from assistant responses, code and expanded tool output, preserving multiline text.
- Multiple quoted excerpts, stable quote numbers, per-quote replies, individual removal, expansion and references such as `#2`.
- Escaped quote serialization separates quoted evidence from user instructions.

The focused selection-quoting improvement was offered upstream in [Rimeforge PR #16021](https://github.com/rimeforge/rimeforge/pull/16021), as a draft for maintainer feedback.

### 8. Attachments

| Category | Supported extensions |
| --- | --- |
| Images | PNG, JPG, JPEG, WebP |
| Documents | PDF, DOCX |
| Data | JSON, XML, CSV, XLSX |
| Text | TXT, LOG, MD |
| Notebooks | IPYNB |

- Desktop drag-and-drop and Explorer/workbench payload handling.
- Explorer context-menu fallback and attachment picker.
- Shared format validation, document extraction and portable path handling.
- Submission protection while attachments import.
- Up to 20 attachments per prompt and approximately 20 MB per file; images require compatible model input support.

### 9. Git completion workflow

- Optional **Push to Git when done** control with selectable destination branch.
- Agent-generated commit messages and attempted commit/push following successful verification.
- Uses existing command permissions and approvals.
- Does not request force pushes or automatic branch switching.

This is agent-directed automation, not an independently enforced transactional release system.

### 10. Desktop notifications

- Native Windows task and response completion notifications via WinRT and Windows PowerShell.
- Configurable enable/disable and manual notification test.
- Suppresses duplicate/cancelled turn notifications and waits for pending work.
- Reports scoped notification failures without exposing full PowerShell commands.
- Clickable notification activation links carry an opaque task ID and workspace identifier.
- Requests foreground activation of VS Code and restores the target chat in the RimeForge sidebar.
- Protects unrelated active tasks and validates workspace identity.
- macOS and Linux notification paths exist but have not received the same desktop validation.

The clickable notification implementation is included in v5.0.70. Real Windows foreground activation remains subject to manual verification; exact historical response scrolling is not separately implemented.

### 11. Independent product identity

| Component | Rimeforge | RimeForge |
| --- | --- | --- |
| Product | Rimeforge | RimeForge |
| VS Code extension ID | `saoudrizwan.claude-dev` | `Cryosimorgh.rimeforge` |
| Default data directory | `~/.rimeforge/data` | `~/.rimeforge/data` |
| Command/view identity | Rimeforge | Independent RimeForge identifiers |
| SDK package namespace | `@rimeforge/*` | `@rimeforge/*` |
| Artwork and agent identity | Rimeforge | RimeForge phoenix and agent branding |

Internal namespace migration, terminal and document-provider identity separation, asset casing fixes, Storybook asset cleanup and automated branding audits support independent installation and coexistence. Some inherited identifiers remain for compatibility or legal attribution.

### 12. Removed or disabled functionality

- Rimeforge hosted account restoration, hosted cloud tasks and Rimeforge Pass disabled in the fork's intended VS Code workflow.
- Hosted model defaults removed from active selection paths; provider selection narrowed to OpenAI-compatible endpoints.
- Hosted promotions removed and remote synchronization restricted/disabled.
- Shared extension identity and original product branding replaced.

These changes do not establish that every inherited cloud or telemetry code path has been physically removed. Conversation context, relevant code and tool output still travel to the configured inference endpoint.

### 13. Release infrastructure and updating

| Capability | RimeForge implementation |
| --- | --- |
| Builds | Automated VSIX packaging |
| Versioning | Numbered `5.0.N` versions |
| GitHub releases | Downloadable VSIX and retention of the latest two prereleases |
| Update checks | Startup, every 30 minutes and manual command |
| Automatic download | Opt-in |
| Integrity | SHA-256, size, publisher, extension identity and version checks |
| Installation and reload | Deferred until local work, pending prompts and unsaved editors are safe |
| Marketplace | OIDC trusted publishing of the exact tested VSIX |
| Documentation | Synchronized Marketplace README and high-resolution illustrative showcase |

The updater currently targets Windows desktop VS Code.

[Release workflow](.github/workflows/yacf-vsix.yml)

### 14. Regression coverage and release verification

The v5.0.70 release pipeline passed the following checks:

| Check | Result |
| --- | --- |
| Asset identity and path casing | PASS |
| Repository branding audit | PASS |
| Agent identity across modes | PASS |
| Interruption and steering | PASS |
| Graph, memory and queue | PASS |
| Desktop notification regressions | PASS |
| Attachment import | PASS |
| Composer drag-and-drop | PASS |
| Selection quoting | PASS |
| VSIX packaging | PASS |
| Packaged Marketplace documentation | PASS |
| GitHub prerelease publication | PASS |
| Marketplace publishing | PASS |

Additional regression work covers PowerShell syntax, compaction policy, C# symbol collisions, graph persistence, bounded retrieval and namespace migration. These are targeted checks, not proof that the entire upstream suite or every runtime scenario passes.

### 15. Development timeline

1. **BYOK foundation:** custom APIs, disabled hosted defaults and revised compaction.
2. **Model management:** named profiles, discovery, reasoning preferences and profile switching.
3. **Execution control:** Queue, steering, Shove and oversized-input recovery.
4. **Persistent intelligence:** project graphs, memory tools, incremental indexing and graph-first retrieval.
5. **Independent identity:** Cryosimorgh branding evolved into RimeForge, with separate packages and storage.
6. **Workflow improvements:** compact composer, skills, Git completion, navigation, quoting and attachments.
7. **Distribution:** numbered releases, auto-updates, targeted CI and Marketplace publishing.
8. **Desktop integration:** native notifications and clickable chat restoration.

### 16. Current limitations and unimplemented plans

| Capability | Status |
| --- | --- |
| Interactive Blender-style node graph | Not implemented |
| Compiler-verified semantic call graph | Not implemented |
| Guaranteed elimination of repetitive source reads | Not established |
| Automatic request forking on context overflow | Not implemented |
| Autonomous skill evolution | Not implemented |
| Independent objective completion verification | Not implemented |
| Automatic promotion of learned knowledge globally | Not implemented |
| Real-world comparative token savings | Not sufficiently benchmarked |
| Exact historical response scrolling from notifications | Not implemented |
| Full Linux/macOS validation | Pending |
| Full upstream test-suite validation | Not established |

### 17. Potential upstream contributions

The following are candidates for independent upstream submissions, subject to Rimeforge's contribution guidelines and maintainer approval:

| Priority | Candidate |
| --- | --- |
| 1 | Context preflight and compaction policy |
| 2 | Persistent repository intelligence |
| 3 | Named API profiles and session-preserving switching |
| 4 | Persistent task memory and standing instructions |
| 5 | Queue, steering and Shove |
| 6 | Indexed multi-quote replies |
| 7 | Native clickable desktop notifications |
| 8 | File drag-and-drop |
| 9 | Integrated skills management |
| 10 | Prompt navigation and collapsed activity |
| 11 | Git completion controls |
| 12 | Experimental reasoning styles, subject to benchmarking |

RimeForge remains derived from Rimeforge under Apache-2.0. This changelog describes the fork's work and is not an exhaustive line-by-line source audit or a claim that every feature is exclusive to the fork.

## RimeForge Remote — Android companion

Native Android companion and standalone workstation gateway are under development in this repository. The first milestone supports paired remote project monitoring, recent live chat output, New/Queue/Shove/Stop commands, inactivity alerts and automatic signed APK updates. See [setup, pairing and release signing](apps/remote-android/README.md). Telegram is not included. Signed public Android releases require one-time persistent signing-key configuration.

### Permanent local memory

**Settings → Permanent Memory** exposes the same project-independent memory used by the agent, stored under `~/.yacf/permanent-memory` on the local machine. Direct requests such as `Remember that I prefer Go` and `From now on, run relevant tests` persist immediately. The agent can also record concise, reusable lessons with observed outcomes using `context_memory learn`. Relevant facts and lessons and standing instructions are supplied on each turn within a bounded context budget, independent of repository, conversation, or model profile. The composer’s chat digest access switch only gates saved chat histories; it never hides explicit permanent records. Use `context_memory` with `op: list_global` to list permanent records with pagination, `scope: global` to search, and `op: read` to retrieve an ID. A successful `learn` also confirms read-back through the model’s memory tool. Legacy global instructions and experience are read for compatibility; project graphs and raw task dumps remain separate. The settings page can list, search, add and remove records. Removing a record excludes it from future retrieval, not old chat transcripts or backups. No memory service or relay storage is required; relevant memory can be included in requests to the selected model provider.

### Native Go standalone (preview)

See [RimeForge Go](apps/remote-gateway/cmd/rimeforge/README.md) for the Node-free Windows/Linux terminal agent and tested release builds.

### Unity final verification
When final verification is enabled, RimeForge uses `rimeforge verify-unity` through its existing command tool. For a running Unity project, it installs a small Editor-only assembly under `Assets/Editor/RimeForgeVerification` and uses unique requests/results in `Library/RimeForgeVerification`. It requests script compilation through Unity and checks assembly compiler messages. The first import may require Assets → Refresh if Auto Refresh is disabled; existing compiler errors can prevent a new Editor assembly from loading. It never kills or relaunches an open editor, stops Play Mode, or deletes Unity lock files. Closed projects use batch compilation. A successful script compile is not a Unity Test Runner result.
