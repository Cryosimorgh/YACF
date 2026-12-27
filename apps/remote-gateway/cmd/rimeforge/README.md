# RimeForge Go — native standalone v0.1

A native terminal agent built in Go, sharing the existing RimeForge Go gateway's
authenticated inference protocol. No Node, Bun, VS Code, Electron, Python,
external SQLite DLL or separate relay client is needed.

## Run

- Windows: double-click `RimeForge-Go.exe` or run it in a terminal.
- Linux: `chmod +x RimeForge-Go-linux-x64 && ./RimeForge-Go-linux-x64`.
- Start in a project directory, or use `--workspace "C:\path\to\project"`.
- The first launch asks for a profile: direct OpenAI-compatible API or
  RimeForge relay. Paste the model host's **client access key** (`rf-access1.`)
  or a forwarding account key (`rf-forward1.`), not the host invitation.
  Discover the model, choose it, and enter the model's context size.
- Send a prompt. In Act mode, writes and commands require an explicit yes.
  Plan mode exposes only read/list/search tools. Commands run on the local OS
  and are not isolated by an operating-system sandbox. Never approve commands
  you do not trust.
- Type `/help` for commands. `/profile NAME` switches saved connections,
  `/models` discovers available models, `/model ID` switches model,
  `/context N` and `/max-tokens N` change budgets. `/add` creates profiles.
- `/history`, `/resume ID`, `/continue`, `/show` and `/new` manage sessions.
  Existing session content and tool results are stored in SQLite. The latest
  project session opens automatically. Interrupted tool calls are not replayed;
  their execution status is marked unknown.
- `/shove TEXT` queues a direction at the next model boundary; `/cancel`
  and Ctrl+C cancel the active request. Interrupted turns remain resumable.
- `/reason` lists compressed reasoning pages; `/reason ID` opens only one.
  The model's reasoning stream is not accumulated in RAM. A page of up to
  16 KiB can be lost by an abrupt process/OS crash before it is flushed.
- `/clarify TEXT` rewrites a draft and `/ac TEXT` generates concise one-line
  criteria for review, without executing the draft.
- Built-in licenses: `--licenses`. Version: `--version`.

Native data is deliberately separate from the VS Code edition
(`~/.rimeforge/go/agent.sqlite`). Profile keys are stored in that local SQLite
database; they are not encrypted by the app. Protect the data directory and
never share it. Pass `RIMEFORGE_API_KEY` as an environment variable for scripted
setup; avoid putting secrets on the command line.

## Build and test

From `apps/remote-gateway` with Go 1.24:

```sh
go test ./...
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o RimeForge-Go-linux-x64 ./cmd/rimeforge
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o RimeForge-Go.exe ./cmd/rimeforge
RIMEFORGE_SMOKE_BINARY="$PWD/RimeForge-Go-linux-x64" go test ./cmd/rimeforge -run TestPackagedExecutable
```

## Porting status

This is the first usable pure-Go agent, not a full reimplementation of the
TypeScript SDK and VS Code extension. It has direct and pinned relay inference,
streaming tool calls, a core inspect/edit/test loop, approval/Plan mode, local
project sessions, resumability, model-boundary Shove, context summarization,
lazy reasoning archives and prompt preparation. Provider-specific non-OpenAI
wire formats, MCP/plugins, skills, project graph, permanent cross-chat memory,
advanced diff/rollback UI, mobile task-control integration, sophisticated
acceptance evidence gating, and auto-updating are not ported yet. The existing
VS Code build and relay behavior are retained.
