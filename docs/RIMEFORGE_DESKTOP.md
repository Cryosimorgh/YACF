# Legacy RimeForge Desktop (Tauri/Bun preview)

**Superseded for standalone development by [the Rust-native crate](../apps/native-desktop/README.md).** This preview remains for comparison only and does not satisfy the no-JavaScript requirement.
 
The native Tauri application uses the existing Next.js desktop UI and the RimeForge SDK/CLI/Hub. It is not a VS Code wrapper. The installer bundles the runtime; development tools are only needed on the build machine.

## Build locally on Windows x64

Install Bun 1.4.2, stable Rust (>=1.85), Visual Studio Build Tools with Desktop development with C++, and the Windows SDK. WebView2 is required at runtime. Run from the repository root:

```powershell
bun --bun run desktop:windows
```

The build collects versioned installer files in `apps/examples/desktop-app/dist/desktop/`. This preview is unsigned; Windows may warn or block installation depending on its policy. Do not disable platform security controls. The wrapper downloads the exact Bun cross-target runtime packages directly over HTTPS and validates their SHA-512 integrity. No npm CLI or Node.js installation is intended. Bun executes legacy Node-compatible package scripts in the compatibility preview; a clean Node-free Windows build is still a mandatory acceptance gate. This is not the native Rust target. See [native migration](RIMEFORGE_NATIVE.md).

## Scope and release gates

- Native application identity and installer branding are separate from Cline. SDK storage already defaults to `~/.rimeforge`; the native Rust session lookup and legacy kanban fallback now follow that root too.
- Desktop updater endpoints are empty pending a separately signed RimeForge update feed. Do not use Cline's release signing credentials or enable the upstream publishing workflow.
- Existing desktop UI and SDK features are reused; extension-only enhancements are NOT automatically ported. Audit graph ingestion, permanent memory, council/adversarial passes, Foundry, Shove, custom API/model switching, skills, attachments, remote Android and relay integration, and compare behavior against the extension before claiming parity.
- Remaining UI strings and runtime tray artwork need a full rebrand pass. Internal CLI binary naming is intentionally unchanged to preserve the existing process lifecycle/installer contracts.
- Before distributing, run a clean Windows VM installation, launch without VS Code/Node/Bun, configure BYOK, run a real agent turn on a disposable project, verify approval and cancellation, check persistence/restart, test coexistence with original Cline and the RimeForge extension, and uninstall. Confirm no upstream auto-update requests or upstream credential dependence. Produce signed installers and a fork-owned signed update feed before calling this production-ready.
- No build or runtime acceptance evidence is included with this change.
