# PushGuard final source evaluation

## Failure investigation

The frozen 20-case challenge and its annotations were retained. The previous hybrid run reported 10 true positives, 2 false positives, and 3 false negatives. The entries below explain all five errors. One source occurrence contributed both a miss and a false alarm under strict span matching.

| Original outcome | Origin and evidence | Current treatment |
| --- | --- | --- |
| Missed joined password | Rule discovery rejected concatenation. Source-v2 yielded two individual literals, with scores 0.965 and 0.240. No complete compatible span existed. | A bounded rule recognizes plain literal-only assignments in supported languages. |
| Extra finding on the first joined fragment | The model classified the first partial candidate positive. The reported span did not match the annotated whole expression. | The full rule finding takes precedence over overlapping fragments. The assembled finding has no fabricated model score. |
| Missed aliased password | Source-v2 discovered the exact literal but found no credential assignment or comparison flags. It scored 0.215. Rules could not link the innocuous variable to the later call. | Still missed. A local dataflow pass with explicit sink semantics is the next useful investigation. |
| Missed character-array password | Discovery produced individual characters and never the annotated array span. Their scores ranged from 0.175 to 0.410. | A bounded rule recognizes simple static character arrays assigned to password-like fields. |
| Parser token false positive | Both the generic token rule and the model flagged the parser label. The model scored 0.815 and the generic assignment flag was set. | A narrow combined-policy exclusion requires a generic token variable, an identifier-like label, and explicit nearby lexer/parser use. Raw AI-only evaluation still counts the model error. |

There was no demonstrated byte-level extractor drift or feature-order error. The new assembly rules do not evaluate expressions and do not cover variables, escaping, arbitrary multiline syntax or runtime assembly. The lexer exclusion can still be wrong in mixed authentication and parsing contexts. Regression tests cover sibling examples and counterexamples rather than matching the exact old values.

The revised historical hybrid produced **12 TP, 0 FP, 1 FN**. Precision was 1.000, recall 0.923, and F1 0.960. These repaired cases are development evidence.

## Larger review draft

The [synthetic fixture definition](../tests/fixtures/source-review-draft.mjs) contains **112 files in 28 template families**. Validation has 48 files and 24 positives. Challenge has 64 files and 32 positives. Families and project IDs do not cross partitions. Positive annotations use exact UTF-16 source spans. Sources cover multiple programming and configuration languages, provider-like strings, URI credentials, a deliberately invalid PEM marker fixture, static literal assemblies, environment lookups, labels, public routes and benign identifiers.

Corpus object SHA-256: `cafa4051464486bd9f94d1571acb5dcd25c3fb615044853a5ae89fc7788f850c`. The included rows are generated variants and count as 28 families, not 112 independent projects. No original training-corpus overlap check or independent human review was possible. Every record is marked `independentlyReviewed: false`. An independent reviewer should check whether each annotated value is a credential in context, confirm the exact span, label hard benign cases without seeing model outputs, and record approval against a frozen dataset hash. A separate authorized code corpus is needed before generalizing the results.

Run `node scripts/evaluate_final_source.mjs` to reproduce the report. Rules-only uses only rule findings. AI-only uses the frozen extractor and forest with no rule-assisted suppression. Hybrid retains rules, attaches exact-span scores, adds model-only findings, and suppresses overlapping fragments and the scoped lexer-label case. All modes see the same source and are scored by the same category-neutral, exact UTF-16 location and length criterion. No category credit is given to the binary model.

| Draft challenge, default cutoff | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rules-only | 32 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| AI-only | 16 | 5 | 16 | 0.762 | 0.500 | 0.604 |
| Hybrid | 32 | 1 | 0 | 0.970 | 1.000 | 0.985 |

The fixture patterns favor lexical discovery. In particular these results provide no evidence that the hybrid improves recall over rules on representative code.

## Calibration and threshold decision

The fixed threshold grid was 0.25, 0.35, 0.50, 0.65, 0.75, 0.85 and 0.95. Higher F1 on validation won, then precision, then the higher threshold. The choice used validation data only. AI-only selected 0.50. Hybrid selected 0.95 for model-only additions. Applying these exploratory settings to the challenge produced 16/5/16 and 32/0/0 TP/FP/FN respectively. Rule matches were kept regardless of forest score.

| Candidate calibration | Candidates | Positive candidates | Annotated spans missed by discovery | Brier score | Five-bin ECE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Validation | 44 | 20 | 4 | 0.1814 | 0.0967 |
| Challenge | 56 | 24 | 8 | 0.1569 | 0.1624 |

Calibration measures only exact discovered positives and non-overlapping negatives. Partial overlapping candidates are excluded from calibration and can still incur errors in the end-to-end metric. Bins show sample-level score reliability only and are too small for confidence claims. No calibration transform was fitted.

Keep the live cutoff and both forests unchanged. On a reviewed pilot, use rules as the blocking baseline and treat model-only output as advisory. Re-evaluate 0.50 for AI-only and 0.95 for hybrid additions against an independently specified false-positive budget. Use a separate authorized set to fit any probability calibrator and a final untouched set to test it.

## Comparator run

Run `node scripts/benchmark_scanners.mjs` with the pinned tool versions on PATH. It generates the same frozen 64 synthetic files in a temporary directory and reports unique file/start-line matches, without emitting native results or source. This line-level metric accommodates different tool output schemas and differs from the exact-span evaluation above. The digest for this partition is `415c604f2a2a988463e9d333e6c8bf075ce074440eca81c1cf0db874acf5b3e4`.

| Tool and configuration | TP | FP | FN | Precision | Recall | F1 | One run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| PushGuard hybrid, Node 24.15.0 | 32 | 1 | 0 | .970 | 1.000 | .985 | 563.2 ms |
| Gitleaks 8.30.1, default filesystem rules and full redaction | 8 | 0 | 24 | 1.000 | .250 | .400 | 1,017.9 ms |
| TruffleHog 3.101.0, filesystem with verification and updates disabled | 8 | 0 | 24 | 1.000 | .250 | .400 | 2,352.6 ms |
| detect-secrets 1.5.0, default plugins, verification disabled | 28 | 14 | 4 | .667 | .875 | .757 | 1,838.6 ms |

The Windows measurements include startup and are individual runs, not a speed ranking. Tool defaults target different credential signals. The draft contains hardcoded generic passwords, structured URI credentials and bounded literal assemblies that this implementation targets directly. The observed numbers do not establish product superiority. Re-run on reviewed mixed repositories, freeze exclusions and detector settings, and repeat timings before making a tooling decision. Compare filesystem operation only. Git history and live verification were outside this benchmark.

Gitleaks and TruffleHog release archives were checked against their published SHA-256 digests. detect-secrets was installed in a separate local evaluation environment. Tool command references: [Gitleaks](https://github.com/gitleaks/gitleaks), [TruffleHog](https://github.com/trufflesecurity/trufflehog), [detect-secrets](https://github.com/Yelp/detect-secrets).

## Product checks and release limits

- All **93 Node tests** and **14 Python tests** passed. A sandboxed repeat of the legacy loopback HTTP test timed out during setup. The final rerun with loopback available passed all 14. The Source-v2 model matched the Python evaluator on 616 vectors. Legacy parity matched on 71,968 vectors. Neither forest nor the canonical extractor changed.
- Browser checks passed for offline scanning, desktop/mobile layout, masked downloads, progress, and the private-host asset regression. The rebuilt browser uses the same static deployment files, model assets and network restrictions. A live deployment was not performed.
- A real temporary Git repository blocked a synthetic credential commit with the installed hook and accepted a benign commit. Index-versus-working-copy behavior, expiring exceptions, masked SARIF from a base-commit scan, directory intake, and safe/unsafe ZIP cases were also exercised.
- The installed VS Code was held by its updater. The isolated, signed portable VS Code 1.150.0 build ran the actual extension-host integration test. It exercised editor diagnostics and Problems, file and workspace scanning, on-save scanning, stale-diagnostic clearing, and severity filtering. The VSIX was packaged locally. [VS Code extension test API](https://code.visualstudio.com/api/working-with-extensions/testing-extension)

Remaining limits include alias and semantic flow, partial source constructs, provider formats that evolve, small synthetic calibration samples, and untested live hosting. The software remains a prototype. Before broad enforcement, obtain an independently reviewed corpus, set an operational false-positive budget, and validate on a fresh holdout. Nothing was retrained, committed, pushed, published or deployed.
