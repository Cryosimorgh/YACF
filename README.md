# RimeForge

<img src="apps/vscode/assets/icons/icon.png" alt="RimeForge" width="160" />

A local-first coding agent.

RimeForge is a fork of Cline focused on user-supplied OpenAI-compatible API endpoints, named local/server model profiles and automatic context compression.

## Install or update the VS Code extension (Windows)

1. Download `rimeforge.vsix` from the [RimeForge GitHub releases](https://github.com/Cryosimorgh/YACF/releases).
2. Open PowerShell in the directory containing the downloaded file and run:

```powershell
code --install-extension .\rimeforge.vsix --force
```

3. In VS Code, run **Developer: Reload Window** from the Command Palette.
4. Open RimeForge → Settings → API Configuration. Add a profile, enter the server base URL and API key, choose a discovered model (or enter its ID manually), set its context limits, and select **Save and use**.

The `--force` flag replaces the existing extension even when the package version matches.

## Persistent task memory (experimental)

RimeForge exposes an internal `context_memory` tool to the active model. Click **Graphize this project** below the prompt box or in Settings → General, or type `/ingest-project`, to build a Git-trackable `.yacf/graph.jsonl` repository map. The deterministic index covers eligible tracked and non-ignored source files, recording declarations, bounded line-numbered snippets, import references, resolved dependencies and reverse dependencies. Use `context_memory` operation `locate` for ranked graph-first retrieval; stale matches are flagged and require targeted live reads. Verified task completion refreshes the same graph, reusing unchanged content hashes and removing deleted files. Large, generated, ignored, binary and likely secret-bearing files are skipped; review the graph before committing. Static dependency extraction is best effort, not a complete language parser. The model can search prior notes, read evidence by record ID, log approaches and stage graph updates. Raw task evidence resides in `~/.yacf/tasks/`; verified completion reported by the model triggers consolidation of notes and graph updates and removal of temporary dumps. Existing Git history is not changed. Do not commit confidential memory files without reviewing them. Oversized textual user inputs are projected into retrievable journal references before inference without changing canonical history. Closely repeated model-based compactions use the existing deterministic fallback. Automatic request forking, objective verification, global promotion and autonomous skill evolution are not yet implemented.

## Skills

Click **Skills** in the dedicated controls directly below the prompt box. Use Global or Workspace to create a new skill, edit its SKILL.md, enable/disable, or delete it. Import a downloaded or cloned skill by entering the absolute path to its folder or SKILL.md and choosing the installation scope. Bundled references and scripts are copied, not executed. Imported skills start disabled; review their instructions before enabling.

Click **Use /name** to insert the skill command into your draft, or type /name yourself and add your request. The inherited SDK also discovers enabled skills and loads relevant instructions on demand. Existing shared .agents/skills and legacy skill locations remain supported. New skills are stored in .agents/skills in the workspace or home directory. No account or hosted marketplace is needed. Restart the task if the running agent has cached its skill list.

## Experimental reasoning styles

Use the Reasoning effort and Reasoning style dropdowns directly below the prompt box (also available in API Configuration). Changes are saved to the active profile; a running task is not interrupted and settings apply after the task and its queued prompts become idle. Choose Native (unchanged), Compact (short draft notes), Symbolic (equations and invariants), or Adaptive (short routine reasoning, deeper verification for difficult work). This is a system-prompt preference, not latent reasoning or raw token compression. Native remains the default. Reasoning effort is independent.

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

Reasoning and consecutive background tool activity are collapsed by default. Approvals, errors and final responses remain visible. The dot rail navigates between prompts. Existing extension identity, stored data paths and SDK/protocol identifiers are retained for compatibility. This project derives from [Cline](https://github.com/cline/cline), licensed under Apache-2.0; original license and notices remain applicable.
