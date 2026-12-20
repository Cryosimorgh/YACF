# Clarify and Research benchmark (schema 3)

Open **Settings → Benchmark**. Save one to three tested API profiles and a judge with a different model ID. Select 2–5 repeats. The composer globe and wand icons launch Research and Clarify; the benchmark is separate.

## Clarify and Research

Clarify keeps the original input and optionally appends a short checklist of literal passages selected by ID. It may ask up to three questions. The composer adds only answered questions after approval. Skip or dismiss to leave questions out. A malformed response leaves the draft untouched. Research requires the critical reviewer to mark an evidence-backed recommendation both useful and compatible. This is a model judgment, not a guarantee. Research notes are separately labeled and subordinate to the user request.

Automated trials record optional questions without answering them. An unchanged prompt can therefore be a legitimate outcome. Inspect the notice and request trace. The score measures unattended use only. Do not pool runs from before this change with the new preprocessing policy.

## Custom prompt

Select **Benchmark task → Custom prompt**. Enter any user task and one acceptance criterion per line. Enter public GitHub and Stack Overflow keywords for Research. Only those keywords or their shortened variants are used for searches. The selected model and judge receive the task. Run uses the same prompt for all four arms and repeats. Custom tasks have no starter repository, automated tests or smoke repair. Objective, Exact and paired executable deltas remain unavailable. Inspect the final task and independent rubric coverage. Export before closing to retain your inputs and results.

## Protocol
Four synthetic three-file JavaScript repositories cover delivery retries/idempotency/crash recovery, transactional inventory reservations, out-of-order event replay, and nested configuration merging. Each contains one public smoke test and six hidden behavior tests (28 assertions). A fifth reduced historical RimeForge case reproduces the wrapped-patch/empty-repair regression fixed in 171c827, with nine more assertions. All four arms receive the identical starter repository and smoke test, and differ only in preprocessing: Raw, generic rewrite, Clarify, Clarify + Research. Candidate responses contain full changed files in strict JSON, with only existing paths allowed. A single complete wrapped JSON patch is accepted. One repair request is permitted after a failed public smoke test for every arm. Hidden test code and expected results are not supplied to models. Each assertion runs in a fresh QuickJS WASM runtime, with no host bindings, network or filesystem, a memory/stack cap and execution deadline. No host code is run. This is a small controlled coding benchmark, not a full agent or production-repository benchmark.

Each answer is a fresh model request, temperature 0.2, shared output cap min(8192, selected profile caps), seeded Fisher–Yates arm order within each model/task/repeat. Independent model rubrics inspect original intent and candidate implementation separately without arm labels. Exact means all executable checks pass; Objective is mean passed fraction. Token usage is reported per phase from API usage fields, without fabricating missing counts. Public source fetches are cached per run, and public-search results may vary.

Research retries invalid planning, evidence assessment and critical review once. Evidence must match an actual fetched excerpt; the model may select numbered excerpts rather than copy text. Sparse searches are broadened using approved terms. Failures label the stage, and D continues with Clarify-only as an explicit fallback. D excludes fallbacks from all quality scores and paired comparisons. Costs and failure counts include every attempt. Failed review and judge validation trigger a constrained JSON retry where supported. Do not interpret fallback success as Research effectiveness. Source availability and relevance remain limitations; no claim of correctness follows merely from a citation.

Inspect original/processed prompt, starter files, initial failed attempt if repaired, candidate, research evidence/errors, hidden assertion results, independent rubrics and request costs; export report JSON. Each repeat is correlated with other repeats of the same case; paired changes are descriptive, not a significance test. Regression fixtures and mocked transports establish correctness of the harness, not real-world model benefits. Run your own live models to establish measured performance.

## Reliability

Model family detection uses names and can miss aliases. Enable **Require a different recognized judge family** to restrict the selector. Treat all rubric scores as advisory. For each matched task/repeat, Δ is the enhanced fraction passing minus Raw. A regression is a negative difference. A 95% percentile interval resamples paired task means 4,000 times with replacement, keeping repeats together. Only complete comparisons with five or more tasks qualify. Five tasks still give a fragile estimate. This describes the observed suite, without a significance or generalization claim. Tokens per exact solve include all reported preparation and answer usage, even failed attempts. Missing usage or zero solves produces no estimate.

Export an audit snapshot to capture the fixture digest, order seed, logical model requests, returned text after reasoning removal, applied files, checks, errors and usage. No HTTP credentials are added. Prompts and code may contain secrets. Keep reports private. The digest detects suite differences, not report tampering or model nondeterminism.

### Offline verification
From apps/vscode with dependencies, SDK and protobufs built, run this only on reviewed outputs in a disposable isolated environment with Node 24. The V8 child process has permission restrictions and deadlines. Node VM contexts alone do not securely isolate hostile code.

    RIMEFORGE_AUDIT_REPORT=/path/report.json bun run test:vitest src/sdk/benchmark-audit.test.ts

This replays built-in code only. QuickJS and V8 independently execute each assertion. They share fixture expectations and the patch parser. Legacy schema 2 reports show how many rows changed under the current parser. Schema 3 requires matching fixture digest, applied files and outcomes. The test without a report checks deliberately broken projects and five mutations of a known-good historical fix. No network or live models are required for replay.

### External datasets
The offline bridge accepts local JSONL extracts. It does not download datasets, execute repositories or certify official leaderboard results. Use the upstream grader separately in its own isolated environment. From apps/vscode with Node 24 run:

    node scripts/benchmark-external.mjs tasks swe-bench-verified tasks.jsonl
    node scripts/benchmark-external.mjs scores swe-bench-verified graded.jsonl

Use swe-bench-verified (instance_id, problem_statement), livecodebench (question_id, question_content, optional starter_code) or aider-polyglot (exercise, instructions extracted from the exercise). The task output lists prompts and arm names. Supply the same repository or starter to each arm in the external harness. Normalize its outcomes to one JSON object per line containing suite, fixture (string), model, arm, repeat (1-based), passed (boolean) and evidenceRef for Research. The bridge rejects duplicate or incomplete grids and requires two or more repeats. Verify dataset version, provenance and evidence separately. Keep these reports separate from the built-in tasks.
