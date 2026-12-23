# PushGuard release preparation

## Alias investigation and rule

The historical alias fixture assigned a literal to an innocuous variable and passed it as a password to a login-like call. Source-v2 discovered the literal but scored it 0.215 without credential context. The new rule treats this as a source-level heuristic and leaves the canonical Source-v2 features, threshold, and both trained forests intact.

`python-password-alias` follows simple bindings in a contiguous top-level Python prefix. It copies provenance through bare aliases, replaces provenance on recognized reassignment, and reports the original UTF-16 span when it reaches a direct two-argument `login` or `authenticate` call. It supports a single literal or a bounded concatenation of plain literals on the origin assignment. Priority stays below direct credential rules. Findings are Medium severity because matching a function name does not establish its runtime meaning.

Bounds are 32,768 UTF-16 units, 256 lines, 1,024 units per line, 64 simultaneously tracked bindings, eight copies per chain, and six literal parts per concatenation. Unknown statements, control flow, nested scopes, multiline syntax, sink rebinding, dynamic expressions and indirect calls stop the trace. One recognized sink ends the traversal. It performs no source execution, external credential checks, or cross-file analysis. It cannot reason about decorated or overloaded APIs and intentionally misses most real-world dataflow beyond its grammar.

The unchanged 20-file historical regression fixture now returns **13 true positives, zero false positives, and zero false negatives** in rules-only scoring. That fixture drove this fix and supplies regression evidence only.

## Independent corpus review

The synthetic 112-file corpus remains a draft. A structural audit verified 28 distinct template families, no duplicate whole sources or shared family/project IDs between validation and challenge, and bounded UTF-16 spans with consistent positions. This audit did not independently adjudicate the labels or prove separation from the original source-v2 training data.

Generate a blinded reviewer packet and keep the answers separate:

```text
node scripts/prepare_source_review.mjs --out artifacts/release-blind-review.json
```

The packet exposes anonymized case IDs, file extensions and fabricated source. The reviewer should be independent of authoring and threshold selection, work from this packet without inspecting the gold labels or previous scanner results, and label potential credential occurrences with exact half-open UTF-16 offsets. The reviewer submission is a JSON object with `corpusSha256`, `reviewer`, `independentOfAuthor: true`, and a `cases` array. Each entry holds `id` and `spans`. Use an empty `spans` array for benign cases. Each span has `start`, `end`, and `category`. Use the established categories Password, API key, Authentication token, Database credential, and Private key.

```text
node scripts/prepare_source_review.mjs --review PATH_TO_REVIEW.json
node scripts/evaluate_final_source.mjs --review PATH_TO_REVIEW.json
node scripts/benchmark_scanners.mjs --review PATH_TO_REVIEW.json
```

The tools check explicit attestation, frozen corpus hash, reviewer coverage and agreement on exact spans. They report a submitted attestation and cannot authenticate reviewer independence. Resolve disagreements, freeze the corrected version, and obtain a fresh review before final evaluation. The current release report contains no post-change final evaluation on the draft.

## Previously measured comparator results

These measurements are from the existing 64-file synthetic challenge subset at the previous validation, before the alias release change. All tools used the same unique file/start-line criterion. Provider verification was disabled. The numbers remain draft evidence and do not support a production ranking.

| Tool | TP | FP | FN | Precision | Recall | F1 | One local run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| PushGuard hybrid, Node 24.15.0 | 32 | 1 | 0 | .970 | 1.000 | .985 | 563.2 ms |
| Gitleaks 8.30.1 | 8 | 0 | 24 | 1.000 | .250 | .400 | 1,017.9 ms |
| TruffleHog 3.101.0 | 8 | 0 | 24 | 1.000 | .250 | .400 | 2,352.6 ms |
| detect-secrets 1.5.0 | 28 | 14 | 4 | .667 | .875 | .757 | 1,838.6 ms |

The [prior evaluation](FINAL_SOURCE_EVALUATION.md) records the configurations and digest. Timing includes startup and the draft favors supported lexical patterns. The client-facing model threshold remains unchanged.

## Local security, privacy and performance

The alias trace is a static rule with bounded source inspection and no runtime source execution. It emits the existing masked finding shape. The browser and desktop extension continue to scan locally. Regression coverage checks original UTF-16 locations, masking, reassignment, scope and sink barriers, benign controls, concatenation and resource bounds. CLI policy tests cover the real staged Git hook, masked reports and unsafe archive handling.

A same-process Windows Node 24.15.0 comparison alternated the scanner at `7cabe99` and the release candidate in both orders. Each workload used four warmups and ten timed passes per scanner. The same frozen model and canonical extractor were used on both sides.

| Workload | Previous median | Candidate median | Previous/current p90 | Findings |
| --- | ---: | ---: | ---: | --- |
| Dense synthetic file | 100.54 ms | 101.82 ms | 108.10 / 108.87 ms | 500 / 500 (cap) |
| Ten mixed synthetic files | 94.90 ms | 101.71 ms | 99.66 / 102.84 ms | 750 / 750 |
| One Python alias fixture | 0.72 ms | 0.78 ms | 0.89 / 0.95 ms | 0 / 1 |

The mixed workload showed an approximately 7% median increase in this run. These local compute timings exclude hosting, source download and browser startup.

| Verification | Result |
| --- | --- |
| Node unit and integration suite | 99 passed, including the actual staged Git hook, alias regressions, and blind-review guards |
| Python suite | 14 passed. Source-v2 matched over 616 vectors and the original JavaScript forest matched Python on 71,968 vectors. |
| Browser | Passed desktop/mobile, offline scanning, masked downloads, the alias finding, and the private-host bundle regression |
| CLI | A synthetic alias produced a masked report and blocked at the configured Medium threshold in JSON, SARIF, HTML, and CSV |
| VS Code | Passed in the isolated portable 1.150.0 host, including the alias warning during a workspace scan, file commands, on-save diagnostics, and severity filtering |
| Static bundle and model checks | Rebuild check, dependency check, legacy tree export and extractor audit passed. The model and canonical extractor files match the base commit. |

The Python suite emitted the known Windows Gradio event-loop cleanup warning without a test failure.

## Release checklist

1. Keep the independent review packet and submissions out of deployment. The scanner candidate can be reviewed functionally now. A reviewed dataset remains necessary for final corpus accuracy claims.
2. Obtain the owner's approval before committing or pushing. The current repository retains the prebuilt offline bundle and Static Space metadata. A Static HTML Space serves these assets without a compute tier. [Hugging Face Static HTML documentation](https://huggingface.co/docs/hub/spaces-sdks-static)
3. After approval, push the release commit through the existing GitHub Actions test and sync workflow. Confirm `HF_SPACE_ID` is configured and use `HF_TOKEN` exclusively from Actions secrets. Check the workflow run for the release SHA and wait for the sync job to succeed.
4. Open the actual Space, confirm the rendered asset matches the release build, scan a fabricated Python alias and a benign input, and verify the masked report and model lab. Distinguish a successful GitHub push, a successful Space sync, and a successful live browser check.

The deployment workflow downloads the six files from a single authenticated Hub revision and checks every byte against the release checkout. The browser suite then serves that verified snapshot over loopback, using a restrictive network policy and a simulated private host. A mismatch or browser regression fails the workflow.

The hosted browser test runs separately. Public Spaces are tested automatically. For private Spaces, select **Also test the hosted runtime of a private Space** when dispatching the workflow, or open the Space as an authorized user and follow step 4. In the prototype deployment, the Hub served the verified build and reported the Space running, while the private hosted endpoint returned HTTP 404 to the CI-issued session. The published snapshot check establishes artifact integrity and browser behavior over loopback. A hosted browser test is needed to verify private access and rendering on Hugging Face.
