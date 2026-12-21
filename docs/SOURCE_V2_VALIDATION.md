# Source-v2 implementation review and validation (before activation)

Validated locally on 2026-12-21 using the existing Python 3.11 environment, scikit-learn 1.6.1, Node 24 and headless Chrome. No model fitting, replacement, activation, commit, push or remote deployment was performed for this change.

## Result and cause

Automatic extraction for the original 14-feature forest remains unavailable because its original source-to-vector definitions were not included in the notebook, embedded numeric dataset, deployment files, model metadata or available history. The original 200-tree baseline is preserved. An independently versioned **16-feature source-v2 extractor** is now implemented for a future separately approved model. These are explicitly new formulas, never represented as recovered legacy formulas.

The notebook defaults to preparation-only execution. Current source findings still have null model probabilities, with a reason identifying the untrained source model. The dashboard reports candidate-preparation and model-prediction counts. Its source probabilities cannot become genuine without training and validating a new compatible model, or obtaining the missing original extractor.

## Implemented changes

- Machine-readable ordered formulas/registries and one JavaScript extractor used both by Python preparation through local stdin/stdout and by the browser worker.
- Strict annotated-source JSONL preparation, UTF-16 span validation, discovery coverage and complete-label checks; documented data rights and training permission gates.
- Eight fabricated schema examples across supported languages. They are marked **not approved for training**.
- New runnable notebook with training disabled by default; separate artifact paths, deterministic leakage-group splits, dataset digests, fixed model parameters, conditional export/parity and candidate/end-to-end metric reporting.
- Optional validated JSON-model activation and browser hybrid wiring: exact-span rule/model scores, distinct model-only positives, masked reports and uncalibrated probability labels. No compatible source-model artifact exists or is deployed.
- Existing manual lab, original notebook/Python files/model weights, HF metadata, static allowlist and deployment sync preserved. CI adds preprocessing tests, never model training.

## Executed checks

| Check | Actual result |
| --- | --- |
| `npm test` | 86/86 passed: original predictor, rules and 18 new source-v2 tests |
| Python unittest discovery | 13/13 passed, including 7 source-v2 tests |
| Independent feature oracle | 500 seeded Unicode values; first ten statistical features matched independent Python calculations to 1e-14 absolute tolerance |
| Explicit context/format fixtures | assignment, comparison, reverse equality, equality method, UI-metadata exclusion, runtime reference, authorization, provider/JWT, database and PEM flags passed |
| Dataset smoke fixture | 8 files, 16 candidate rows, 8 annotated positives matched, 0 missed annotations; deterministic four-way grouping |
| Notebook default execution | all code cells executed with fitting and weight writes mocked to fail; neither was called; approval remained false |
| Approval/activation guards | unauthorized training, unapproved example provenance, baseline output path and unauthorized activation rejected before fitting/writing |
| Optional inference arithmetic | hand-authored trees verified float32 conversion, averaging, class tie, incompatible model rejection and rule/model union/report wiring; **no training or learned accuracy claim** |
| Legacy Python/JS parity | 71,968 vectors, including 65,988 split-boundary probes; 786,400 per-tree leaf matches; max probability error 1.11e-16 |
| Baseline export/hash | all 200 JSON trees match the original pickle; original SHA-256 unchanged |
| Browser suite | offline paste/worker scanning; eight uploaded languages; masked JSON/CSV; filters/demos; limits/errors/cancel/clear; XSS-safe names; no storage; responsive layouts; original 14-field manual lab and predictions passed |
| Private-host regression | reproduced legacy imported-predictor 401, then verified bundled app while predictor/JSON endpoints remained unavailable |
| Privacy/browser errors | zero application page/console errors and zero external requests in browser checks; scanning/report downloads succeeded offline |
| Dependency/export/audit/bundle checks | `pip check`, original export check, recovery audit, evaluation snapshot checks and generated bundle check passed |

The Python suite emitted the pre-existing Windows asyncio unclosed-event-loop ResourceWarning during the legacy Gradio HTTP test. All assertions passed; this warning does not occur in the static browser app. PowerShell blocks `npm.ps1` on this machine, so checks used `npm.cmd` without changing execution policy.

Original model SHA-256: `8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c`.

## Source-scanning metrics, kept separate from classifier parity

The unchanged rule scanner's hand-authored challenge set has 20 files/examples: TP=10, FP=1, FN=3; precision=0.9091, recall=0.7692, F1=0.8333. Its existing regression set has 32 examples, TP=22/FP=0/FN=0, and development set 18 examples, TP=13/FP=0/FN=0. These small engineering fixtures are not independent statistical holdouts or evidence of real-world accuracy. Source-v2 preprocessing does not change those rule decisions while its model is absent.

**No learned source-v2 precision, recall, F1, accuracy or probability-parity result is available.** No new forest was trained. The future training/export/evaluation path is implemented but has not been empirically validated against a fitted source-v2 artifact. Current model-integration tests use hand-authored arithmetic trees only. Do not infer production readiness or training success from them.

## Requirements before training and release

Follow [SOURCE_V2_PIPELINE.md](SOURCE_V2_PIPELINE.md) for exact formulas, JSONL schema, source annotation offsets, leakage controls, limitations and commands. Supply an authorized, completely annotated source corpus with benign look-alikes, per-language/category diversity, project/template grouping and an independent holdout. Schema examples and the old numeric-only CSV are insufficient. Set a false-positive budget and acceptance criteria before inspecting holdout results.

Training requires explicit owner approval and approved provenance for every record. Activation requires a separate reviewed artifact and approval. Evaluate candidate classification and full-source discovery separately; assess errors, calibration, per-language/category performance, limits and browser cost. Current end-to-end metrics match occurrence start positions and do not implement category/exact-span/file-level evaluation. Probabilities remain raw and uncalibrated; no calibration implementation is claimed.

Candidate discovery is bounded lexical analysis, not a complete language parser: complex/assembled/encoded values and ambiguous syntax remain limitations. Any extractor change invalidates the future model digest and needs compatibility review. Free Static Spaces serving remains unchanged: inference runs inside the local browser worker using bundled weights and requires no API, paid service, GPU or server runtime.
