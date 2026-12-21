# Random Forest integration audit and validated scanner fixes

Review base: `7c1b1b4`. This report records the implementation and local validation completed before the user approved publishing. **No retraining was performed.** The local preview serves the working tree at `http://127.0.0.1:8000/`; live Space updates depend on successful GitHub Actions deployment.

## Decision: original source-to-model compatibility is not established

The 14 feature **names and ordering are verified** against the embedded CSV, Python validator, fitted model and canonical export. **Zero of the 14 extraction formulas is verified.** Therefore the existing forest has not been connected to raw source candidates and no model probabilities have been fabricated for source findings.

The original model continues to produce genuine predictions/probabilities for precomputed vectors in the manual model lab. The source scanner continues to label results as rule matches with `modelProbability: null`. This is the required fallback when original formulas cannot be recovered, not a claim that the requested AI source integration succeeded.

## Recovery evidence

| Inspected source | Finding |
| --- | --- |
| Original and current `PushGuard_Colab.ipynb` | 13 cells; embedded compressed numeric dataset; classifier comparison/training; only defined function is `folds`. No candidate/string/context extractor or serialization cell. |
| Embedded CSV | 3,930 rows; `group`, `kind`, `target` and the 14 model columns. No paired raw candidate or source-context columns. |
| `features.py` | `FEATURES` in the correct order and `feature_frame` numeric validation. No extraction formulas. |
| Original deployment ZIP beside the workspace | Eight original deployment files. Python functions are `predict` and `feature_frame`; the notebook is the same numeric-data notebook. No hidden extractor script. The archive was read only, not extracted or executed. |
| Original sibling pickle | SHA-256 matches the preserved project model. Current trusted bundle keys are `model`, `features`, `sklearn_version`; the estimator is a RandomForestClassifier, not a preprocessing pipeline. |
| Available local Git history and live remote heads | History begins with prepared deployment files; remote has only `main`. No earlier preprocessing implementation was found. |

The unresolved definitions are `length_log`, `diversity`, `entropy`, `digits`, `upper`, `lower`, `hex_fraction`, `dashes`, `spaces`, `placeholder`, `secret_hint`, `benign_hint`, `quoted`, and `assignment`. Numeric rows and suggestive names do not establish their exact denominators, encodings, smoothing, normalization, vocabularies or context rules. No likely formula was substituted or labelled compatible.

The machine-readable [training audit](docs/training-audit.json) records schema order, hashes, dataset columns, function names and all 14 unresolved statuses. Reproduce it with `npm run audit:training`; CI checks its tracked output. It does not rely on access to sibling files or full Git history in a shallow CI checkout.

## Password-miss investigation and changes

The exact prior demonstration snippet was not supplied, so its specific failure cannot be conclusively attributed. The following independent cases were reproduced on the published `rules-1.0.0` engine and fixed in `rules-1.1.0`:

| Reproduced behavior | Cause | Validated correction |
| --- | --- | --- |
| `password = "password"`, `"test"`, `"changeme"` silently skipped | A global placeholder filter discarded common weak passwords even in credential context. | Treat weak words as potential hardcoded passwords in recognized password context. Preserve explicit redaction/runtime-reference exclusions. |
| `cfg["password"] = "…"` missed | Assignment grammar did not accept a closing subscript bracket. | Recognize bracketed credential fields. |
| Numeric password and some newline/parenthesized values missed | Literal parsing required an immediate quote and did not accept numeric literals. | Handle whitespace, simple parentheses and numeric password literals without evaluating code. |
| Hardcoded equality/inequality guards or Java equality-method values missed | Only assignment/configuration separators were considered. | Add distinct comparison detection, including reversed literal comparisons and approved equality methods. |
| `password_label`, `passwordHint`, `passwordPolicy` reported as credentials | Identifier matching included UI metadata without checking suffix semantics. | Exclude these explicit metadata fields. This remains a lexical tradeoff, not general semantic understanding. |
| A prior database connection line could affect an ordinary password's category | Database context looked back across line boundaries. | Restrict that connection-string context check to the current line. |
| A concatenated literal could be reported as though its first component were the complete credential | The literal reader stopped at the first quoted component. | Do not present unresolved concatenation components as complete values; retain assembly as a documented miss. |

The new **Python · hardcoded password regressions** demo produces three masked findings and excludes its UI-label example. New safe context metadata records syntax kind and nearby line range. It contains neither raw context nor the legacy model's `quoted`/`assignment` features. The parser is not the original feature extractor.

All candidate values remain inside local processing. Findings and reports expose masked values, locations and rule evidence only. No provider validation, code execution, external API or training is performed.

## End-to-end source-scanning evaluation

These evaluations start with complete synthetic source files, run candidate discovery/context rules, and compare resulting findings with explicit source-level labels. They do **not** reuse the classifier's precomputed-vector accuracy as a scanning score. Results distinguish the old 32-case regression corpus, password-development cases, and a newly authored challenge set frozen before fixes.

For the new annotated cases, a TP requires the correct category, one-based line, UTF-16 column and exact raw source-value length. A partial or wrong-category match can count as both FP and FN. File-level presence metrics and per-extension breakdowns are also included in JSON. No corpus content is submitted to a service.

| Source set | Cases | Before TP / FP / FN | After TP / FP / FN | After precision | After recall | After F1 |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| Original regression | 32 | 22 / 0 / 0 | 22 / 0 / 0 | 1.0000 | 1.0000 | 1.0000 |
| Password development | 18 | 0 / 3 / 13 | 13 / 0 / 0 | 1.0000 | 1.0000 | 1.0000 |
| Frozen synthetic challenge | 20 | 5 / 4 / 8 | 10 / 1 / 3 | **0.9091** | **0.7692** | **0.8333** |

On the challenge set, the baseline precision/recall/F1 were 0.5556 / 0.3846 / 0.4545. Current metrics are 0.9091 / 0.7692 / 0.8333. These are **small, hand-authored engineering fixtures**, not a statistically independent holdout or evidence of real-world accuracy. Development examples guided fixes. The challenge set was frozen before changes but was authored and inspected during this review; it is not a blinded benchmark. Future independent evaluation remains necessary.

Retained challenge failures:

- FN: dynamically concatenated string credential.
- FN: credential behind an innocuous alias requiring semantic/dataflow analysis.
- FN: credential assembled as a character array.
- FP: a parser's non-authentication variable named `token` with a long literal.

None of these failures was removed to improve the reported score. Ordinary hardcoded passwords in the supported contexts now pass, but the scanner is not a compiler, complete dataflow analyzer, live-credential verifier or safety guarantee.

Artifacts: [baseline](docs/source-pipeline-baseline.json), [current evaluation](docs/source-pipeline-evaluation.json), [original regression evaluation](docs/scanner-evaluation.json), and [annotated source cases](tests/fixtures/source-challenges.mjs).

Reproduce:

```powershell
node scripts/evaluate_source_pipeline.mjs --against 7c1b1b4 --baseline
node scripts/evaluate_source_pipeline.mjs
node scripts/evaluate_source_pipeline.mjs --check
```

The baseline command loads the historical trusted scanner from the specified Git commit and evaluates the same frozen files. It does not check out another tree, mutate the original model or train anything.

## Approval proposal if original recovery remains impossible

Review [RETRAINING_PROPOSAL_V2.md](docs/RETRAINING_PROPOSAL_V2.md). It proposes a deliberately separate **16-feature** contract, explicit raw-value normalization and context handling, paired Python/JavaScript feature fixtures, grouped source-level splits, seed/version manifests, an untouched final holdout, probability calibration review and a separate CPU-trained 200-tree model. It preserves the legacy artifact and model lab.

This proposal is **not an implementation of legacy formulas**, not compatible with the existing 14-input model, not an approved training run and not a claim of new-model performance. Candidate tokenizers and rule registries must be implemented, frozen and reviewed before any approved training. No guessed vector has been supplied to the original forest.

## Validation and preservation

- **68 JavaScript tests passed**, including original predictor tests, all original source fixtures, new password regressions, exact source-metric expectations, masking, context metadata and known failure reporting.
- **6 Python tests passed**, including original Gradio HTTP/API behavior, model/schema validation and numerical parity against the shipped bundle.
- The exact bundled forest still matches Python on **71,968 vectors**, including **65,988 split-boundary probes**. All classes and **786,400** checked tree leaves matched. The final run's maximum absolute probability error was **5.55e-17**, below the 1e-12 tolerance; parallel accumulation can vary at machine precision between runs. This measures conversion correctness, not source-scanning accuracy.
- Browser checks passed for the new password cases/demo, masked JSON/CSV reports with null source probabilities, offline workers, all eight uploaded language families, filters, limits, cancellation, hostile file names, no browser storage, mobile/desktop layouts and private-host secondary-asset failure compatibility.
- Training-audit, source-evaluation snapshot and deterministic-bundle checks passed. The existing dashboard/navigation and numerical model interface are retained; findings additionally show safe context metadata in their evidence details.
- Original `app.py`, `features.py`, `requirements.txt`, numerical examples, notebook, `tests/test_app.py`, inference engine source, canonical `model/forest.json` and pickle have no diff against the review base. All **200 trees** are preserved. Original SHA-256 remains `8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c`.
- Static hosting still serves the same six runtime files. No runtime dependencies, paid APIs, GPU resources or source uploads were added. Existing Actions events, deployment variables/secrets and sync configuration remain intact; content-audit and source-metric checks were added before deployment.

The unchanged Gradio dependency stack emitted the previously observed Windows asyncio cleanup `ResourceWarning`; all six Python tests passed. There were no unexpected browser page/console errors. Local validation does not claim a new remote Actions run or verified live Space update. No retraining was performed; approving publication does not approve the separate retraining proposal.
