# Crucible V2 — proposed design
Status: design proposal, not implemented or approved for execution.

## Mission
Convert simple prompts into complete, inspectable, revisable project plans. Planning is separate from execution. The orchestrator owns state and methodology; models are replaceable reasoning providers.

## Protocol
Versioned global protocol with explicit project overrides. Run discovery, requirements, consequential clarification, research, architecture alternatives, decomposition, acceptance criteria, adversarial review, consolidation and approval. Record assumptions, evidence and unresolved questions. Bound retries and deliberation; never silently invent facts. Council reviews consequential decisions independently; cross-check requirements against architecture and tests. Distinguish deterministic checks from model judgments.

## Canonical state
Proposed .crucible/manifest.json, protocol.json, graph/{requirements,architecture,decisions,constraints,tasks,tests,risks,edges}.jsonl, evidence/, revisions/, checkpoints/. Include objectives, assumptions and milestones as typed records. Stable IDs, schema versions, provenance, status, revision and typed edges. SQLite may be a rebuildable index, not a competing source of truth. Store no credentials. Keep canonical records compact; retrieve relevant subgraphs. Use schema migration and round-trip tests.
Atomic commits via immutable revision snapshots and atomic manifest pointer, with single writer lock and optimistic base-revision checks. Reject dangling references, invalid types, illegal dependency cycles, stale revisions and partial writes. Preserve previous approved revision on failure.

## Orchestration
Provider adapters normalize structured outputs (including text-only JSON fallback). Models propose typed patches, never directly mutate state. Validate proposals and retry boundedly; checkpoint completed stages. Model swaps resume from committed state with protocol version and relevant subgraph. Distinguish provider capability failures from plan defects. No reliance on hidden conversation state.

## Revision workflow
User selects a node or gives a global change request. Compute affected dependency closure, generate proposed patch, validate, show semantic diff and downstream effects, request approval, commit atomically or reject. Preserve unaffected nodes and history. Allow undo via new revision. Mark stale evidence and approvals when dependencies change. Global protocol changes do not silently alter existing approved plans.

## Inspector
Dedicated workspace with overview, requirements, architecture, decisions, dependency graph, milestones, risks, validation and revision history. Select nodes to inspect provenance, rationale, alternatives, dependencies and acceptance criteria; challenge or edit through proposed changes. Human views derive from canonical state and are not separate editable sources of truth.

## Quality gates
No GO if mandatory requirements are uncovered, critical risks unresolved, dependencies invalid, acceptance criteria absent, or consequential assumptions unapproved. Structural checks are deterministic; semantic reviews remain fallible. Record evidence and gate outcomes. No score averaging over critical failures.

## Delivery phases
1. Inventory existing planning/Foundry code and reusable components; do not assume current implementation status.
2. Implement schema, storage, migrations and atomic revision tests.
3. Implement protocol and provider-independent orchestration.
4. Implement patch workflow, impact analysis and validation.
5. Build inspector and integrate existing council, graph, adversarial and memory capabilities where validated.
6. Migrate legacy plans non-destructively; approved-plan handoff to Act mode with stable task IDs and progress reporting.
7. Benchmark and release only after gates pass.

## Benchmarks
Compare raw model, standard RimeForge, enhanced RimeForge (council/graph/adversarial), and complete Crucible with matched models and task inputs. Start with tic-tac-toe, Snake, chess; then multi-component apps. Use independent requirement rubrics, repeated runs, blinded review where practical, and report coverage, contradictions, unsupported claims, feasibility, testability, latency and tokens. Test model switching, malformed output, context exhaustion, interrupted writes, stale patches, contradictory requirements and architectural revisions. Require unchanged unrelated nodes and recoverable committed state. No claims of improvement without evidence.

## Non-goals
Autonomous execution during planning, unbounded deliberation, whole-plan regeneration for minor edits, dependence on a particular model, and human-readable documents as canonical state.

## Open decisions
Storage layout and inspector UI are proposals; implementation language and integration boundaries require repository inventory. Existing code was not audited for this proposal. No runtime changes or tests are included in this documentation commit.
