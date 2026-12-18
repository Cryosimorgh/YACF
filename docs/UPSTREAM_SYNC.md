# Upstream synchronization ledger

This is the durable source of truth for Cline → RimeForge synchronization. Consult it before every upstream merge, cherry-pick, or manual port. Never replace the fork with a clean upstream checkout, reset its main branch to upstream, or replay a recorded upstream commit merely because its implementation was adapted.

## Sync 2026-12-11

- Upstream: `cline/cline`, `main`.
- Previous common ancestor: `fa6a3452b84b64cf6b04c59aebdb42f1386c540a`.
- Fork tip before integration: `1f1cd7666620be75f7d48d156d1063d7f9c3469f`.
- Upstream target / last synchronized upstream SHA: `271201e0432e841a32e04ed4b00ee95d75cf7624`.
- Integration merge: `d2f90d5d53c968490f9c25a57a076de03e9a433d`.
- Verified by exact-SHA GitHub comparisons: pre-integration fork 185 ahead / 11 behind; integration merge contains the old fork tip (30 ahead / 0 behind) and the upstream target (204 ahead / 0 behind).
- All 135 paths in the upstream compare appear in the integration compare (136 paths including the extra WelcomeView reconciliation), with matching reported file statuses. Path coverage is not a semantic equivalence proof.
- CI at ledger creation: VSIX workflow in progress; full runtime compatibility not established.

### Original upstream commits

All eleven commits below are present in the merge ancestry. "Integrated" means included in ancestry and covered by the reconciliation diff, **not** independently tested or necessarily byte-identical. Do not cherry-pick them again. If a regression emerges, make a targeted follow-up and cross-reference the original SHA.

| Upstream SHA | Change | Integration reference |
| --- | --- | --- |
| `1abc0b82a45a9fe76e72573aaa323e6167a8fbfa` | Skill descriptions and reference roots | Shared reconciliation batches and final merge |
| `c45776bbee79afa5f4e639fb4f8a5c09c122ec5b` | Workspace trust gates across CLI, desktop and VS Code | Shared reconciliation batches and final merge; session-host trust guard spot-checked |
| `c4488b457cec4cb00d748003224fdcd2fbaba888` | Anthropic cache advancement through tool loops | `3f6e0a936c1252b695342a590324cafca9a2047e`, `3faa107d527be2a2145f6c222b0b31753e64f52b`, `d86df5efc239a93bd0e35c84f006387d9e4bed08`, `77976a519675a87c056a1741bfe67e511d778a76` |
| `75adcab4a285887c56c493a99cd2461eec07226e` | Bedrock cache points after tool results | `8e108e9daceab2cc232d06cf8b5c6ca0c4409047`, `0c7fabf504857637369139de21b70ef487869e1b` |
| `10957cd0dc3ead831bd08a5e0992c4328b15bab3` | Docs dependency security floors | Shared reconciliation batches and final merge |
| `9155ccd0c60f7bde01d3eb1b395b7b90281b02de` | Desktop Next.js security upgrade | Shared reconciliation batches and final merge |
| `0671eee43f724187c0d081e29db19d2081bce6ea` | Vendored Dify provider, fetch handling and MIT notice | Shared reconciliation batches and final merge; LLMS manifest matches upstream after namespace substitution |
| `6b97108babb882229f4f134ff3cd75f248998fa0` | Skill root excluded from derived session titles | Shared reconciliation batches and final merge |
| `571f041b952b9058ffc470d60f80d7198d01f366` | Keyboard scrolling no longer snaps back to chat bottom | `7fe1b7242806741b2ebc0d4d11cc83e2238c7586`, `074cf4ff26e9b2cab4014c443d422964b585b88f`; hook blob matches upstream |
| `6e5075d51d5a4237f11b058e8500a24b58ab5366` | Preserve structured tool results in compaction without nested image payloads | `19dac897f231bb7a3e68fcb03bc97e6369c86ed9`, `047256e7924aa3279b093f8a668aa24273017f28`; image-aware JSON fallback spot-checked |
| `271201e0432e841a32e04ed4b00ee95d75cf7624` | First-class local model management and onboarding across hosts | Shared reconciliation batches and final merge |

The JetBrains third-party notice commit `fa6a3452b84b64cf6b04c59aebdb42f1386c540a` was already the common ancestor, not one of the eleven incoming commits.

Shared reconciliation commits, in chronological order (these cover overlapping changes; do not infer an exclusive one-to-one mapping):

- `72e499fa724579159a3d569777af72535c66a15d` — additions and unchanged-file updates with namespace preserved.
- `911bb55e806d2a7580f4585575f2a1dc1132d71b` — CLI.
- `395627ff5fd89dc9a9c9926987cc2984a0c41bc7` — desktop local models and trust.
- `ed82e9ce42a1834c462681cae02ae5e398d8a7ef` — VS Code and desktop.
- `f1a8c8f455e7386af6458de671efd860381768af` — settings, skills and SDK.
- `0c9dfb1b21a5d72e9dd0413a91445df03f0a38c5` — providers and SDK.
- `9afe48fc7611540f0d1196661a3a83051f2e98a4` — remaining SDK.
- `81cc74096432a1da03381a718e44a3bdb62dbc87` — trust, local models and skills conflicts.
- `d2f90d5d53c968490f9c25a57a076de03e9a433d` — merge boundary.

## Mandatory future sync process

1. Fetch upstream and origin; record both exact SHAs. Use a temporary integration branch from the actual current RimeForge main. Never force-update main.
2. Compare from the last synchronized upstream SHA to the new upstream SHA, using full commit IDs. Verify ancestry with `git merge-base --is-ancestor` and enumerate candidate commits with `git rev-list --reverse HEAD..upstream/main` (or GitHub exact-SHA compare if Git is unavailable). Cross-reference this ledger: previously manually ported commits may not be ancestors and must be deduplicated by original SHA, patch-id or semantic comparison.
3. Read changed paths and relevant diff hunks, not entire unrelated files. Review three-way changes with the original common ancestor; map renamed packages, APIs and paths to RimeForge equivalents. Preserve fork-specific branding, provider configuration, memory, graph, compression, skills, remote clients, updates, session lifecycle and tests. Do not blindly replace whole files. Preserve upstream license notices.
4. Prefer an actual merge preserving ancestry. If conflicts cannot safely be merged, independently port each needed change on the integration branch, with a commit message containing `Upstream-Commit: <full SHA>`. Record every original SHA, disposition (merged, adapted, already equivalent, skipped with reason, or pending), local commit SHA(s), relevant paths and validation results. Never mark a partially ported upstream commit complete.
5. Run relevant tests and build checks; report any pending validation. Verify the previous RimeForge main is an ancestor of the result. Advance main only non-destructively; never discard fork commits.
6. Append a new dated ledger section. Advance the last synchronized upstream SHA only after all commits in the range have been accounted for. If gaps remain, retain explicit pending records so future syncs revisit only those gaps. Preserve earlier records rather than overwriting them.


## Sync 2026-12-18 — candidate only

Baseline unchanged: `271201e0432e841a32e04ed4b00ee95d75cf7624`. Fork main: `94958072bd2f45017801bb5e918dc5a213191599` (273 ahead, 0 behind baseline). Upstream target: `9989d14323e87ca176c90916100e9437751b9129` (10 ahead, 0 behind baseline). Branch: `sync/cline-2026-12-18`. Selective ports, not a true merge; hosted shutdown changes overlap fork functionality. Do not advance baseline or main until validation and pending dispositions are resolved. Reuse this branch rather than replaying adaptations.

| Source SHA | Disposition | Local SHA(s) or reason |
| --- | --- | --- |
| e75f316da78292d15add2865b89eec8503f24b55 | Adapted; tests pending | 476658d0ffc635250daadb23bc4d335bb9e80a3f, f2f83f68ea060ca2e47d4e40e090e31ed9c5ca99, 665a434ba3a8092916f340bbeee05acd2a4e0259, 1420811c55743af39b3addb83c35717b7e371d14, 4b12594809e21070bf05a81601e4b042391c9aa3; unzipper, esbuild, workbook test and fixture |
| df56020eed56a6f375e39f04746968d41d0b4df6 | Adapted; tests pending | bd8d1251dac267a90dd8f2bcef1322b3adc7848a, fbfcadc13e7d96353b818b6211f948c7b1d46ca5; desktop reasoning reset and tests |
| fb4d489086cf150049cb3713e13c764aa1d9184e | Pending | 146 paths; hosted provider shutdown overlaps BYOK, session and compaction; separate independent fixes |
| 1e51b34ce8fda462373f6fff013e188382dea1be | Skip proposed | Upstream acquisition docs |
| e8c8aa2433fb94afbdb8924c483ed6f9bd8cd021 | Pending | SDK release includes generated provider catalog and wire test changes |
| 04dc845136b7f7fdaed5b094bd50f876ae677545 | Skip proposed | CLI release metadata |
| 353e68ab17fc0ef39b2921fa30707c00c5e52990 | Skip proposed | Desktop release metadata |
| 6afebc6079f43c6b6454f28cdd1f5300a6d3556b | Skip proposed | VS Code release metadata |
| ef719ffd2d99624d31fd5fb00746731dc5d6b8e4 | Skip proposed | Hosted provider wind-down notice |
| 9989d14323e87ca176c90916100e9437751b9129 | Skip proposed | VS Code release metadata |

Validation: unique matching source hunks; binary fixture blob SHA matched upstream. Runtime tests/build pending. Preserve fork versions and branding.
