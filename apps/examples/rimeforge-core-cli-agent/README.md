# Rimeforge Core CLI Agent

An interactive terminal chat agent powered by the `RimeforgeCore` runtime. This example is similar in spirit to [`cli-agent`](../cli-agent), but uses stateful RimeforgeCore sessions and built-in runtime tools instead of the stateless `Agent` class, to leverage Rimeforge's internal agent harness.

## Getting started

Install dependencies:

```bash
bun install
bun run build:sdk
```

Set an API key:

```bash
export RIMEFORGE_API_KEY="sk_..."
```

Run:

```bash
bun dev
```

Type any message at the `you:` prompt to see a streaming response. Type `exit` to quit.

## Optional model configuration

The example defaults to Rimeforge's gateway provider and Claude Sonnet:

```bash
export RIMEFORGE_PROVIDER_ID="rimeforge"
export RIMEFORGE_MODEL_ID="anthropic/claude-sonnet-4.6"
```

## What it does

- Creates a local `RimeforgeCore` runtime with `RimeforgeCore.create()`
- Starts one interactive session with `rimeforge.start()`
- Sends each user turn with `rimeforge.send({ sessionId, prompt })`
- Streams `agent_event` text to stdout as the assistant responds
- Logs tool calls and tool results inline
- Uses RimeforgeCore's built-in tools instead of defining custom tools
- Calls `rimeforge.stop()` and `rimeforge.dispose()` during shutdown

## Concepts demonstrated

- Stateful sessions with `RimeforgeCore`
- Multi-turn conversation using a single `sessionId`
- `CoreSessionEvent` subscription via `rimeforge.subscribe()`
- Built-in runtime tools (`read_files`, `search_codebase`, `run_commands`, etc.)
- Basic tool policies: file reads/search are auto-approved, other tools request approval

## Notes

Use this example when you want the full RimeforgeCore runtime with sessions, persistence, and built-in tools. For the smallest possible SDK example, see [quickstart](../quickstart). For the lightweight stateless runtime, see [cli-agent](../cli-agent).
