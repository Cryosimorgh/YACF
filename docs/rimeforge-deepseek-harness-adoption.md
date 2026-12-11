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


## Follow-up: semantic navigation, goal tracking and deliverables

Source references: [tool catalog](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/tool-catalog.md), [LSP group](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/lsp/README.md), [goal tools](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/goal/tool-goal/README.md).

The desktop SDK now registers seven additional model-facing tools through the existing runtime builder:

| Tool | Implementation | Limitations |
| --- | --- | --- |
| lsp | VS Code language-provider definition, reference, implementation and hover queries, with a bounded batch | Active language provider required; no bundled language servers |
| glob | Bounded file discovery via VS Code workspace search | Local workspace only |
| code_diagnostics | Read active editor language diagnostics | Not a substitute for a real build or test |
| create_goal, get_goal, update_goal | Persistent session-owned state, revision checking, evidence field for terminal updates | Tracking only; no autonomous rounds or scheduler |
| present | Verified local workspace file manifest persisted by session | No automatic publishing, upload or dedicated deliverable UI |

New navigation tools use the existing read approval controls; goal mutations and presenting deliverables use explicit approvals in the desktop policy builder. Session records are stored in the workstation user's `~/.rimeforge/harness/sessions`, keyed by canonical workspace and session identity. The goal record is not an independent verification of correctness. A stale lock after an abrupt termination may require local removal after confirming no writer remains.

The existing SDK already implements team boards, teammate messaging, delegation, run waiting and completion guards. The VS Code factory currently disables spawning and teams; the runtime's teammate bootstrap needs a dedicated approval-isolation audit before those capabilities can safely be enabled. PTC (arbitrary programmatic tool execution), OS-enforced sandboxing, scheduled autonomous goals, durable background jobs, full event replay and same-window multi-agent lifecycle remain separate integration work. No upstream implementation code was copied.
