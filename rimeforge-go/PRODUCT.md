# RimeForge GUI — Product Context

## What it is
A local web GUI for RimeForge, the standalone Go coding agent. A single embedded
`index.html` served by `internal/gui` over stdlib HTTP, streaming agent progress as
NDJSON. No framework, no build step — the page is one file.

## The product is a port of the RimeForge VS Code extension, not a chat box.
The GUI must expose everything the extension exposes:
- **Session history** — persistent sessions, open/delete, auto-titles
- **Plan / Act mode** — plan is read-only investigation + plan; act implements
- **Model selection** — provider + model catalog from the live LLM server
- **Tool selection** — enable/disable the 9 tools (fs, shell, web, clarify)
- **Web search / fetch** — DuckDuckGo-backed, no API key
- **File tracking** — files a session touched, with read/modified status
- **Project selection** — working directory the tools operate in
- **Relay connection** — ws:// status indicator (disconnected/connecting/connected)
- **Clarify** — the agent asks a question mid-turn; a card with options + free text

## Users
Local developers running the agent on their own machine, usually pointed at a
LAN/localhost LLM server. They switch models and projects often; history across
restarts is the #1 complaint this product exists to solve.

## Voice & look
IDE-grade dark UI. Compact, dense, monospace accents. Ember-orange accent
(the "forge"), restrained: one accent color, no gradients, no rounded-everything.
Fast to read, easy to scan. Empty states and tool output must never look broken.

## Hard constraints
- Single embedded HTML file (Go `embed`), vanilla JS + CSS only.
- API surface: `GET/POST /api/{info,sessions,sessions/new,sessions/open,sessions/delete,
  session,mode,settings,models,answer,status,chat}`. Do not invent new endpoints.
