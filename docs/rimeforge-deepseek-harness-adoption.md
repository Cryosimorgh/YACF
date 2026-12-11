# DeepSeek Harness adoption audit

Reviewed 2026-12-11 against the public upstream documentation:
- https://github.com/deepseek-ai/deepseek-harness (MIT; developer preview, unstable public APIs)
- https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent/README.md
- https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/README.md

This iteration independently implements selected architecture patterns rather than adding Cordis or copying upstream implementation code. RimeForge retains its current SDK, BYOK configuration, compaction, knowledge graph, permanent memory, Plan/Act, and existing tool approvals. No comparative performance claim is made without benchmarks.

| Upstream pattern | RimeForge adoption / gap |
| --- | --- |
| Live Agent registry separate from UI consumers | Applied non-destructive sidebar resolution; busy New Chat requests open an isolated VS Code workspace/controller. Same-window multi-agent registry and live switching still need implementation. |
| Turn deliverables and recorded workspace changes | Applied verified editor/apply_patch change journal and Changed Files sidebar, independent review and guarded per-edit rollback. Shell writes, moves, durable journal and hunk-level rollback are not covered. |
| Explicit agent identity and scoped context | Applied session ID capture before asynchronous preview work. Cross-session approval routing still requires full isolation. |
| Durable inbox, next-step/next-turn claims | RimeForge already has queue and Shove. Audit durable recovery/claim semantics against upstream; do not replace existing controls blindly. |
| Ordered transient streams distinct from durable log | RimeForge already separates SDK session history from webview display. Audit replay/sequence reconciliation and cross-window reconnect. |
| Model selection retained over retries | Audit existing BYOK model changes, retry and turn boundaries for equivalent invariants. |
| Agent-local service and tool registrations | Candidate for per-chat approvals, tool permissions and MCP ownership. |
| Scoped hooks before step, request-error, turn-stopping | Candidate for RimeForge council/adversarial checks and verified completion gates. |
| Subagent/team task boards, goal persistence, host-owned scheduling, background jobs | Candidate for Crucible and OpenBot extensions; require isolated task ownership, permission checks and cancellation routing. |
| PTC sandbox, process confinement, LSP semantic navigation | Candidate for reducing repeated tool calls and improving code discovery. Require cross-platform and security tests first. |
| Attachment content-addressed storage, spill, compaction | Compare against existing attachment staging, context compression and tool result cache. Adopt only measured improvements. |
| Provider/service definitions and swappable loop | Keep RimeForge SDK provider abstraction; do not add a rapidly changing second runtime as a mandatory dependency. |

Next acceptance gates: demonstrate two simultaneous chats in the same window with independent approvals, tool writes, queues and stop actions; preserve their states through settings/navigation; replay an interrupted stream; prove per-change rollback preserves newer user changes; verify tool isolation, then benchmark token consumption and completion accuracy against baseline RimeForge. No upstream code has been copied in this iteration.
