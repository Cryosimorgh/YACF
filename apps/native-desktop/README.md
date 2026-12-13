# RimeForge Native (Rust)
 
This is the new standalone implementation, not a wrapper around the original TypeScript engine. It uses egui/eframe for its native window, reqwest/Tokio for provider requests, Rust agent orchestration, and bundled SQLite for sessions. It does not invoke Node.js, Bun, npm, a webview, or VS Code.

## Build and test

From the repository root, with a current stable Rust toolchain and the target platform's native C/C++ linker (Visual Studio Build Tools on Windows):

```text
cargo test --manifest-path apps/native-desktop/Cargo.toml
cargo build --release --manifest-path apps/native-desktop/Cargo.toml
```

On Windows the executable is `apps/native-desktop/target/release/rimeforge-native.exe`. On Linux, install the native windowing/OpenGL development libraries required by eframe. No JS package installation is part of this build. The Cargo lockfile must be generated and committed after the first verified build.

## Usage

Enter an OpenAI-compatible full chat-completions URL, exact model ID, and optional API key (or set RIMEFORGE_API_KEY). The key is held in memory, not stored in session history. HTTPS is required except for local loopback HTTP; redirects are disabled. Select a workspace by entering its directory path, or leave blank for chat-only. Act mode enables file writes, each with a separate explicit approval. Selected workspace contents can be sent to the provider. Sessions are persisted in the OS local application-data directory under RimeForgeNative, separate from the original extension.

## Scope

Native streaming, agent/tool loop, file listing and reads, approval-gated create/replace, basic multi-session GUI and persistence are implemented in source. Unit and mock-provider integration tests are supplied but **not executed**. This is an initial port, not a feature-complete release. User-managed global memory, budget-based context compaction, and a local SQLite-backed lexical project index are now present in source. Graphize project builds the index without a model call; lookup evidence is automatically included on subsequent tasks and must be checked against live source. The graph is not yet attached to Git, nor is it a verified semantic call graph. No command execution, MCP, Foundry, council, Android relay, complete provider adapters, installer or signed updater yet. No compatibility with existing session storage is claimed. Workspace scoping does not constitute an operating-system sandbox.

See [migration parity ledger](../../docs/RIMEFORGE_NATIVE.md). Do not distribute as a full replacement until the complete release gates pass.
