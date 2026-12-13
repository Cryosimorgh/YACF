# RimeForge Go standalone migration

Go is the selected language for the standalone implementation. The earlier Rust port and the Tauri/Bun preview are superseded for standalone development; do not expand either as the primary app. Keep the existing VS Code extension until native parity is proven. Go source is in `apps/go-desktop`; no JavaScript runtime or dependencies are needed by this module. See its README for builds and limitations.

## Verification

Go 1.23.2, Linux amd64: `CGO_ENABLED=0 go test -count=1 ./...` and `go vet ./...` passed. `GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go vet ./...` passed, and both GUI and console executables cross-compiled successfully. All nine source/documentation Git blobs were checked against the exact locally tested files before the commit. Windows GUI launch and real-provider tests remain outstanding. The build is an unsigned preview, not a release-ready product. No GitHub Actions workflow was added.

## Migration gates

1. Verify Windows GUI startup, BYOK, tool approvals, cancellation, file persistence and project switching on a clean Windows host.
2. Implement provider profiles, secure credential storage, native command execution with explicit approval and process-tree containment, Git, MCP and skills.
3. Complete parity for graph, memory, context compression, Foundry, council, adversarial testing and Shove. Validate against actual prior behavior rather than substituting feature names.
4. Port Android/relay protocol, notifications, migration of legacy user data, installer, signed updates and release packaging.
5. Ship only after acceptance tests on clean systems, with no JS dependency in standalone runtime or build path.
