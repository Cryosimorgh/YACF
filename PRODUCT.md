# PRODUCT.md — RimeForge Go GUI

Product truth for the RimeForge Go standalone agent and its embedded web GUI
(kept by the impeccable skill; facts only, no visual decisions).

- **Product:** RimeForge — a local, autonomous coding agent (Go, stdlib only,
  single `rimeforge.exe`). Default interactive mode is a local web GUI served
  at 127.0.0.1; TUI stays available via `-tui`.
- **Audience:** the developer running it, on their own machine, in the dark.
- **Core job:** drive an LLM (OpenAI-compatible wire: OpenAI, OpenRouter,
  Ollama, local LAN servers) with local tools — read/edit files, run
  commands, fetch/search the web — and ask the user when genuinely stuck.
- **Feature contract (the GUI must expose all of it):**
  - session history: persisted, switchable, deletable, auto-titled
  - Plan / Act modes: toggle in the UI; Plan restricts mutating tools
  - file tracking: which files a session read/modified
  - project selection: change the tools' working directory
  - model selection: provider/model/base URL/API key, model catalog fetch
  - tool selection: enable/disable individual tools
  - relay: optional WebSocket connection to a hub/relay server (e.g.
    `ws://127.0.0.1:25463/hub`) with visible connection status
  - clarify: the agent can ask the user a multiple-choice question mid-turn
    and wait for the answer
- **Constraints:** embedded single-file web page (Go `embed`), no external
  runtime dependencies, backend is Go stdlib only.
- **Incumbent look:** dark GitHub-ish chat page (the anti-reference for the
  redesign).
