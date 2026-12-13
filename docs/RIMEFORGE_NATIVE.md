# RimeForge native desktop direction

User requirement: avoid Node.js; prefer Rust throughout the standalone application, with Go or Python only where justified. No Electron, Node.js, npm/npx, or mandatory Python installation. The current Tauri/Bun desktop is a transitional compatibility preview, not the finished native product.

## Target

- Rust desktop application and agent service, native GUI (evaluate egui/iced against required editor, diff, terminal, accessibility, and theming behavior); no browser frontend or JS build pipeline in the final standalone.
- Rust async networking, streaming BYOK provider adapters, session persistence (SQLite), tool orchestration, approvals, cancellation, Git and filesystem integration. Preserve existing approval, workspace-trust, and credential isolation semantics. Use OS keyring and platform TLS trust.
- A versioned local IPC contract with typed commands/events; maintain compatibility adapters for the existing VS Code and Android clients. A native service should eventually be the shared engine rather than permanently duplicating the TypeScript engine.
- Rust implementation for graph indexing, memory, context compression, skills discovery, Foundry/council/adversarial passes, Shove, model switching, remote relay and attachments; inventory actual extension behavior before porting. User-selected external tools may independently use other runtimes, but none are required for core operation.

## Migration gates (do not mark complete without evidence)

1. Capture real existing SDK and desktop protocol/event schemas, storage formats, approval and cancellation behavior; create sanitized deterministic replay fixtures and an explicit feature parity ledger.
2. Port provider streaming and core task state machine to Rust, with deterministic mock-provider integration tests and one real BYOK turn on a disposable project.
3. Port workspace tools, permissions, terminal, MCP, persistence, migrations and crash recovery; run parity and adversarial tests against the existing implementation. Do not read or overwrite original Cline storage.
4. Port RimeForge-specific enhancements and remote protocol; compare behavior and data compatibility rather than blindly matching upstream.
5. Build native UI, exercise accessibility, multi-project/history, diffs and terminal. Make Rust the default standalone runtime only once parity gates pass. Retain old preview until migration is reversible.
6. Produce versioned Windows x64 installers and signed updates. Validate on a clean Windows VM without Node.js, Bun, Python or VS Code installed; inspect process tree and installer contents to ensure no bundled JS runtime. Compare startup, RAM, disk size, latency and correctness to the compatibility preview.

## Implementation status

The new native crate at `apps/native-desktop` is the preferred standalone development target. The Tauri/Bun preview is legacy, not the final runtime; do not add new standalone features there. Preserve the original extension while migrating the engine.

| Subsystem | Status |
|---|---|
| Native Rust window and chat composer | Implemented in source, unbuilt |
| OpenAI-compatible streamed text and tool calls | Implemented in source, mock tests written |
| Bounded agent loop and cancellation | Implemented in source, mock tests written |
| Workspace list/read and approval-gated file replacement | Implemented in source, tests written |
| SQLite multi-session history | Implemented in source, tests written |
| Native build with no JS runtime | Cargo path exists; clean build unverified |
| Full provider catalog, OAuth, persisted secure settings | Pending |
| Command execution, process tree isolation, terminal, Git, MCP | Pending |
| Existing session migration and protocol adapters | Pending |
| Global permanent memory | Native SQLite CRUD and explicit opt-in injection; untested; legacy import/automatic lessons pending |
| Context compression | Native preflight summary of older turns with raw history retained; untested; token accounting and upstream retry parity pending |
| Knowledge graph | Native cached lexical symbols/import candidates, ranked lookup, explicit background rebuild, live line reads; untested; incremental/semantic edges and repo-attached graph parity pending |
| Foundry, council, adversarial passes, Shove, skills | Pending |
| Attachments, Android/relay, notification parity | Pending |
| Native UI polish, installers, signed updates | Pending |

Tests and a Windows build have not been run. No production release until the native acceptance gates pass. Do not treat features implemented in the old TypeScript extension as completed in the native crate.
