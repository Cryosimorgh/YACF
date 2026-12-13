# RimeForge Go — native standalone preview

A dependency-free Go implementation of the standalone desktop and command-line agent. The Windows GUI uses native Win32 controls; Linux/macOS use the CLI. The program embeds its Go runtime and does not require JavaScript, TypeScript, Node, Bun, Rust, Python, a browser, VS Code, or CGO. It is not a wrapper around the original agent.

## Build

Go 1.23 or newer, no module downloads required:

```powershell
go test ./...
$env:CGO_ENABLED = '0'
go build -trimpath -ldflags='-s -w -H windowsgui' -o RimeForge.exe .
go build -trimpath -ldflags='-s -w' -o RimeForge-CLI.exe .
```

Run from `apps/go-desktop`. For cross-compilation, set `GOOS=windows` and `GOARCH=amd64`. The GUI launches when no arguments are provided; use the console build for CLI operations.

## Usage

Enter the complete OpenAI-compatible chat-completions endpoint, exact model ID, optional API key, and workspace directory. HTTPS is required except for loopback HTTP. The API key is not saved to disk. Workspace content is sent to the chosen provider. Plan mode is read-only; Act mode requires explicit approval of every replacement or creation. Select New session before switching workspace. Enter a session ID to load it, or leave it blank and click Load / list to display available sessions. Graphize project builds the local lexical symbol index. Enter an instruction in the prompt and click Save instruction to store global memory; enable Include permanent memory to send it to the provider.

CLI examples (set `RIMEFORGE_API_KEY` and `RIMEFORGE_MODEL` in the environment first):

```powershell
.\RimeForge-CLI.exe -workspace C:\project -graphize
.\RimeForge-CLI.exe -workspace C:\project -act "Review and fix the README"
.\RimeForge-CLI.exe -sessions
.\RimeForge-CLI.exe -remember "Prefer native Go tools"
.\RimeForge-CLI.exe -memory
.\RimeForge-CLI.exe -forget 0
```

## Verification and limitations

The Linux Go unit/integration tests and Windows amd64 cross-build were run with Go 1.23.2 and CGO disabled. The Windows GUI has not been launched or inspected on an actual Windows host. The Windows executable is unsigned and is not an installer. No live provider call was made; mock HTTP/SSE tests verify the agent-tool loop. Session storage uses local JSON files with temporary-file replacement, not SQLite. It is isolated from legacy extension storage. Concurrent memory/session editing across app instances is not supported. The context limit is an estimated byte budget, not exact model token accounting. Indexing is bounded, lexical, and cached, with heuristic sensitive-file exclusions; it does not implement full gitignore or semantic graph parity. Cached data can be stale; verify live source. Workspace scoping is not an OS security sandbox.

Still to port: secure provider profiles, broader provider adapters, process execution and terminal with containment, Git, MCP, skills, Foundry/council/adversarial workflows, Shove, repo-attached incremental graph, automatic lesson capture, legacy import, Android/relay protocol integration, native notification/tray, signed updates, and installer. Do not label this feature-complete or production-ready until these are implemented and verified. Original VS Code code is preserved separately.
