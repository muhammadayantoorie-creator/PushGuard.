# Source-scanner implementation for review

Prepared against base commit `e2c2af2`. This report records the implementation and local validation completed before the user approved publishing. The live Space version depends on successful GitHub Actions synchronization; local results do not establish a verified remote deployment.

## Delivered application

- Responsive source-scanner workspace with paste, multi-file selection, drag/drop, synthetic scenarios and a preserved numerical Random Forest lab.
- Browser-local discovery of common API-key formats, password/token literals, authorization values, database credentials and private-key markers in Python, JavaScript, TypeScript, Java, C++, JSON, YAML and ENV. PEM/key text files are also accepted.
- Fully masked findings, file names, one-based line/column and multiline locations, static severity, rule evidence, per-category recommendations, file/severity/category filters and scan statistics.
- Downloadable masked JSON and CSV reports. Raw candidate values, source excerpts and complete source inputs are not included. CSV formula-like file names are escaped.
- Local Blob-worker execution, cancellation, stale-result invalidation, explicit size/finding limits, truncation notices, UTF-8/binary validation, clear controls, offline operation and no browser storage.
- The existing single-file runtime strategy is preserved: scanner, worker source, demos, lab and original model are embedded in `static/pushguard.js`. There are no runtime model/example/module downloads.
- Existing GitHub Actions automatic triggers and deployment secret/target configuration are preserved. Source tests, evaluation consistency and the new CSS asset are added to the existing workflow.

## Essential model limitation

The exact original **14-feature extractor is absent** from the supplied files, available Git history and remote branches. The notebook embeds numeric feature rows, not paired raw strings/contexts or extraction formulas. No formulas were guessed or substituted.

Consequently, **source scanning is rule-based in this build**. It does not apply the existing Random Forest to raw source. Every source finding explicitly shows model probability unavailable, and reports contain `modelProbability: null` and `modelAppliedToSource: false`. Static severity is not a substitute probability. The model lab continues to provide the original model's genuine probabilities for precomputed feature vectors.

Evidence, a feature-by-feature recovery status and a validated recovery/retraining strategy are in [FEATURE_EXTRACTION_AND_VALIDATION.md](docs/FEATURE_EXTRACTION_AND_VALIDATION.md). Any future replacement model needs a separate approved contract, grouped holdout evaluation and versioned artifact. No model was trained, calibrated or replaced for this implementation.

## Preservation

`app.py`, `features.py`, `requirements.txt`, `tests/test_app.py`, the notebook, original numerical examples, `pushguard_model.pkl` and canonical `model/forest.json` have no diff against the base commit. The original fitted model still contains **200 trees / 66,188 nodes**, with the same 14 ordered inputs. Original artifact SHA-256:

```text
8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c
```

The README's Hugging Face metadata, including its exact 54-character short description, is unchanged. Workflow events, target/secret names, sync conditions and existing Space creation settings are retained. No access token was added to frontend code.

## Test results

| Check | Observed result |
| --- | --- |
| JavaScript tests | **45 passed**, covering the original predictor plus source fixtures, every provider rule, deduplication, limits, masking and safe CSV output. |
| Source-scanner fixture evaluation | **32 synthetic cases; 22 TP, 0 FP, 0 FN** against explicit category/line expectations. These fixtures were written with the rules and are not independent or representative of real repositories. |
| Python suite | **6 passed**, including original Gradio HTTP inference and original model schema/input checks. |
| Exact deployed bundle vs Python | **71,968 vectors** matched classes; **786,400** checked tree leaf selections matched; final-run max absolute probability difference **1.11e-16**, within the 1e-12 numerical tolerance. |
| Export/bundle checks | All original trees match the pickle; committed-runtime content matches the deterministic builder. |
| Dependencies | `pip check`: no broken requirements. No new runtime package dependencies. |
| Actual browser scans | Offline worker scans, pasted code, all eight uploaded language families, masked JSON/CSV downloads, filters, demos, empty results, input edits, invalid/binary/oversize files, cancellation, cap truncation and clear all passed. |
| Browser security/privacy | Source results/reports contain no fixture credential; hostile file names render as text; no local/session storage; no scan/report HTTP requests while offline; zero unexpected page/console errors or external requests. |
| Responsive checks | No horizontal overflow at 320, 390, 768, 1024 or 1440 px. Desktop/mobile screenshots were generated and visually reviewed. |
| Private-host regression | Reproduced the legacy imported-predictor 401. Both model examples and a source-worker scan succeed with the current bundle while secondary predictor/JSON endpoints remain unavailable. |

The preserved Gradio dependency stack emitted its previously observed Windows asyncio cleanup `ResourceWarning` in the combined Python run; all six assertions/tests passed. The static scanner/model lab had no unexpected browser errors. Local tests do not establish a new remote Actions run or live Hugging Face deployment.

## How to review

Start `python -m http.server 8000 --bind 127.0.0.1` in the project root, then open `http://127.0.0.1:8000`.

1. Try each **Synthetic demos** scenario and inspect masked findings, file/line locations, filters and recommendations.
2. Paste authorized code or select UTF-8 source files, then download both masked report formats.
3. Change an input or clear all to confirm previous results cannot be downloaded as current.
4. Switch to **Model lab**. The original benign example returns credential probability 0.005; the credential example returns 1.0.

Local screenshots: `artifacts/scanner-desktop.png`, `artifacts/scanner-mobile.png`. Test report examples are also under ignored `artifacts/`. Review the full [rule contract](docs/SCANNER_RULES.md), [source-only evaluation](docs/scanner-evaluation.json), and [model integration strategy](docs/FEATURE_EXTRACTION_AND_VALIDATION.md).

No real-world source-scanner accuracy, repository-wide recall, credential validity, complete parser coverage, or source-level Random Forest probabilities are claimed. No-match results are not a safety guarantee. The corpus is synthetic, the browser only scans supported local text, and the original model's notebook scores remain separate historical candidate-classification results.
