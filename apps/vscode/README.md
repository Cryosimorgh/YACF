# RimeForge

**Your models. Your tools. Your workflow.**

RimeForge is a local-first AI coding agent for VS Code, built around your own OpenAI-compatible API endpoints, persistent repository knowledge, and automatic context management.

Use a local model server or your own remote endpoint. RimeForge provides the agent interface; inference runs on the server you configure. No RimeForge subscription is required.

[GitHub repository](https://github.com/Cryosimorgh/YACF) · [Report an issue](https://github.com/Cryosimorgh/YACF/issues) · [Download releases](https://github.com/Cryosimorgh/YACF/releases)


![A coding task, tool execution and illustrative test results.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/overview.png)

*Illustrative UI mockup — A coding task, tool execution and illustrative test results.*

## What RimeForge offers

### Bring your own model

- Configure multiple named API profiles, each with its own endpoint, API key, model and context limits.
- Switch profiles within the same chat at an idle task boundary.
- Adjust reasoning effort and experimental reasoning styles where supported by your model.


![Named API profiles, context limits and reasoning preferences.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/api-profiles.png)

*Illustrative UI mockup — Named API profiles, context limits and reasoning preferences.*

### Repository intelligence and context management

- **Graphize your project:** build a persistent, Git-trackable repository index containing symbols, source locations and candidate dependency relationships.
- Reuse indexed context to narrow file reads and searches rather than repeatedly exploring the entire repository.
- Automatically compact conversation context and preserve oversized inputs as retrievable references.
- Record findings, previous approaches and verification evidence for future tasks.

Graph and memory features are experimental. Static relationships are candidates, not compiler-verified call graphs. Review generated project memory before committing it.


![Example graph-backed symbol lookup and candidate source references. This does not depict an interactive node editor.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/repository-index.png)

*Illustrative UI mockup — Example graph-backed symbol lookup and candidate source references. This does not depict an interactive node editor.*


![Synthetic before/after context counts and a saved standing instruction; not a measured benchmark.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/context-memory.png)

*Illustrative UI mockup — Synthetic before/after context counts and a saved standing instruction; not a measured benchmark.*

### Skills and standing instructions

- Install, create, edit and enable workspace or global skills.
- Relevant enabled skills can be loaded on demand in both Plan and Act modes.
- Type **Remember to always ...** to save an explicit standing instruction across sessions. These instructions are stored locally and included in future requests within the context budget.


![Workspace and global skills, including example selection in Plan mode.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/skills.png)

*Illustrative UI mockup — Workspace and global skills, including example selection in Plan mode.*

### Work with the agent

- **Plan:** investigate the codebase and prepare a read-only plan.
- **Act:** implement changes, use tools and run verification commands, subject to your approval settings.
- Quote multiple excerpts from a response and reference them by index or reply to each separately.
- Queue follow-up instructions or use **Shove** to redirect ongoing work at a safe request boundary.
- Attach supported images and documents to your prompt.
- Collapse background activity and navigate between previous prompts.


![Indexed quotes, attachments, queued follow-ups and Shove.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/conversation-controls.png)

*Illustrative UI mockup — Indexed quotes, attachments, queued follow-ups and Shove.*

### Integrated Git workflow


![Approval controls, optional Git completion and branch selection.](https://raw.githubusercontent.com/Cryosimorgh/YACF/main/docs/rimeforge/showcase/composer-git.png)

*Illustrative UI mockup — Approval controls, optional Git completion and branch selection.*

Use the compact toolbar for auto-approval settings, skills, reasoning controls, project indexing and Git completion. Optionally enable **Push to Git when done** and select a destination branch. The agent attempts a commit and push after successful verification using your existing command permissions; review changes before enabling this option.

## Getting started

1. Install RimeForge from the VS Code Extensions view.
2. Open the RimeForge sidebar and go to **Settings → API Configuration**.
3. Add your OpenAI-compatible API base URL and API key, select or enter a model ID, and configure its context limits.
4. Select **Save and use**.
5. Open a project and submit a task. Optionally use **Graphize this project** to index the repository first.

For example, ask the agent to explain an unfamiliar module, investigate a failing test, or plan a refactor. Switch to Act mode when you are ready for implementation.

## Supported attachments

| Category | Formats |
| --- | --- |
| Images | PNG, JPG, JPEG, WebP |
| Documents | PDF, DOCX |
| Data | JSON, XML, CSV, XLSX |
| Text | TXT, LOG, Markdown |
| Notebooks | IPYNB |

Up to 20 attachments per prompt, approximately 20 MB per file. Images require model image-input support. VS Code may intercept Explorer drag events; use the attachment picker or **Attach to RimeForge** from the Explorer context menu if necessary.

## Privacy and compatibility

RimeForge runs its extension and project memory locally, but sends the conversation, relevant code and tool outputs to the API endpoint you choose. Only use endpoints you trust. Tool approvals and file access settings remain important; agent-generated code and commands require review.

The extension has a separate identity (`Cryosimorgh.rimeforge`) and storage directory from Rimeforge. Windows desktop VS Code is the currently tested target. Other platforms are not currently validated.

## Open source

RimeForge is a fork of [Rimeforge](https://github.com/rimeforge/rimeforge), distributed under Apache-2.0. The original license and notices remain applicable.

[Source code](https://github.com/Cryosimorgh/YACF) · [License](https://github.com/Cryosimorgh/YACF/blob/main/LICENSE) · [Issues](https://github.com/Cryosimorgh/YACF/issues)

### Development and compliance

RimeForge's development and release preparation are substantially AI-assisted using ChatGPT; the VSIX is built by GitHub Actions. Original license and attribution obligations remain applicable. If you identify a potential licensing or attribution oversight, please [report the affected file or release](https://github.com/Cryosimorgh/YACF/issues) so the maintainer can review the notice and make appropriate corrections. See [NOTICE](https://github.com/Cryosimorgh/YACF/blob/main/NOTICE) and [modification records](https://github.com/Cryosimorgh/YACF/blob/main/MODIFIED_FILES.md). This disclosure does not waive licensing obligations.

## Headless CLI

The standalone core can also run without VS Code or a webview, as a single
Node process: `src/standalone/cli.ts` starts a local host bridge
(`src/standalone/local-hostbridge.ts`) in-process, boots the core, and drives
tasks over ProtoBus (26040), rendering the partial-message stream to stdout.

```bash
cd apps/vscode
bun run cli -- --workspace .          # or, after a build:
node dist-standalone/cli.js --workspace .
```

Then type a prompt and press Enter; `/help`, `/history`, `/clear`, `/cancel`
and `exit` are available. Model/provider settings are the same as in the
extension (stored under `--config`, default `~/.rimeforge`).
