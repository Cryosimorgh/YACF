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

Do not claim the Rust port is implemented by this document. The TypeScript SDK/Hub/sidecar are substantial existing functionality; replacing them without parity evidence risks regressions. No production release until the native acceptance gates pass.
