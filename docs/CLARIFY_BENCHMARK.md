# Clarify benchmark

Open **Clarify benchmark & inspector** below the chat composer. Save API profiles for one to three tested models and a separate judge model (different model ID). Select 2–5 repeats and run. The suite can generate hundreds of paid or local requests. It executes one request at a time. The panel can close and reopen while its chat controller is alive; cancel aborts in-flight network requests. The report can be copied as JSON before starting another run or restarting the host.

## Protocol

Nine public synthetic fixtures span technical shorthand, precise requests, unit and identifier preservation, ambiguity, contradictory constraints, quoted prompt injection, filtering, dry-run scope, and retry policy behavior. Each fixture/repeat runs the original prompt, a generic rewrite, the real Clarify function, and Clarify followed by the real Research planner, source collection, assessment and challenge. Every answer has a fresh conversation, shared system instruction, temperature 0.2 and common output cap (the minimum of 4096 and all selected profiles' output limits). Arms rotate order to reduce sequencing bias. The benchmark does not send current chat content. D automatically searches public terms generated from the synthetic fixture; real source retrieval failures and rejected evidence are visible trial failures. Identical successful web requests are cached for the run; changing generated query terms can still change the evidence.

The independent judge receives the original requirements and one candidate at a time with no arm label, scores all checklist items and explains failures. Rewrite fidelity includes an explicit check for unauthorized additions. Answer evaluation is a separate call. The judge is not given the expected answer JSON. Objective assertions parse the answer, verify shape, values, order, literal constraints and an ambiguity question. Retry config is executed against hidden status/attempt inputs without running arbitrary generated code. The test corpus and answer keys live in `apps/vscode/src/sdk/clarify-benchmark.ts`. This is a bounded task/intent benchmark, not an end-to-end agent coding benchmark.

## Interpreting results

- Objective is the mean fraction of executable assertions passed per trial. Exact is the fraction passing all assertions. Failed preprocessing or answer calls count as zero; malformed outputs fail the assertions.
- Intent and Judge are averages of completed independent rubrics; missing evaluations are excluded and coverage is displayed. A judge model can still be biased or incorrect. Different profile names alone do not qualify as independent judges.
- Paired delta and wins/ties/losses compare each arm to Raw on matching model, fixture and repeat. Partial/cancelled runs should not be used to claim an improvement. Repeated trials of the same fixtures are correlated; this is descriptive evidence, not a statistical significance test.
- Token totals use usage returned by the API and separate preprocessing, downstream answers and judge calls. Unknown usage is not estimated; reported-call coverage is shown. Reported request time excludes web retrieval. Provider price and real wall time may vary.
- Original and processed prompts, research queries and notes, actual answers, objective checks, independent review explanations and per-call token usage are inspectable. Export the JSON to compare runs or archive a report. The extension does not ship example performance numbers.

The regression tests exercise the plumbing and deterministic scoring using simulated transports. They do not establish model effectiveness. For real evidence, run the benchmark against your actual models and inspect paired results, regressions and costs; use an unseen task suite before generalizing.
