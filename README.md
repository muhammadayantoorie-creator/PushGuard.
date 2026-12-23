---
title: PushGuard
emoji: 🛡️
colorFrom: green
colorTo: blue
sdk: static
app_file: index.html
fullWidth: true
short_description: AI-powered credential detection using machine learning
---

# PushGuard v1.0 · Prototype

PushGuard scans authorized source code for potential credential exposures. Paste code, select files or a folder, or try a synthetic demo. Scanning runs in a local browser worker. Findings and downloads mask credential values and attach source locations and remediation guidance.

- **Browser:** Open the static app and select **Source scanner**. Review findings or download JSON, CSV, HTML, or SARIF.
- **Local repository:** Run `node scripts/pushguard.mjs PATH`. The CLI also scans staged Git blobs and supports pre-commit protection.
- **VS Code:** Use **PushGuard: Scan Current File** or **PushGuard: Scan Workspace** after installing the local VSIX. [Installation and platform guide](docs/PLATFORM_GUIDE.md)

PushGuard v1.0 adds a bounded Python alias rule for literal passwords passed to login-like calls. The [release preparation report](docs/RELEASE_PREPARATION.md) covers tests, benchmark provenance, independent-review status, and deployment. The 112-file synthetic corpus still awaits independent review. Prior comparator results measure behavior on fabricated examples only. See the [security and privacy notes](docs/SECURITY_AND_PRIVACY.md) for operating limits.

[Open the Hugging Face Space](https://huggingface.co/spaces/muhammadayantoorie/pushguard-static) with an authorized account. For the local desktop extension, see [VS Code installation](integrations/vscode/README.md).

**The source-v2 prototype is active.** The scanner keeps rule matches and runs a separate 16-feature Random Forest locally. Compatible findings show uncalibrated probabilities, and rule findings without a compatible span report an unavailable probability. Model-only findings are labeled separately. The original 14-feature Random Forest is available in the manual lab.

## Use the scanner

1. Open **Source scanner** and choose **Paste code**, **Upload files**, or **Synthetic demos**.
2. Paste authorized source text or select UTF-8 files. Supported families: Python, JavaScript, TypeScript, Java, C++, JSON, YAML and ENV. Common headers, JSX/TSX, `.env.local`/`.env.production` and PEM/key text files are accepted.
3. Select **Scan code**. Review masked occurrences, file names, one-based line/column locations, rule severity and recommendations. Filter by file, category or severity.
4. Download **JSON**, **CSV**, **HTML**, or **SARIF**. Reports omit source contents and raw detected values. Filenames remain metadata. CSV filenames receive formula-injection protection.
5. Use **Cancel scan** to stop a worker or **Clear all** to clear the interface. Input edits invalidate stale results and disable report download until the next completed scan.

Rules recognize common credential formats, password assignments and comparisons, literal authorization values, database connection credentials, private-key markers, and a narrow set of Python alias flows. Scan output reports potential exposures and never verifies credentials against a provider. Static rule severity describes the type of finding. The forest's separate score is uncalibrated. See the [rule contract and limitations](docs/SCANNER_RULES.md).

Limits: **20 files**, **1 MiB per file**, **5 MiB combined**, **500 reported findings per file**, **1,000 per scan**. Binary/NUL and invalid UTF-8 uploads are rejected. Truncated results are explicitly labelled. Source analysis is lexical, not a complete AST/parser or general vulnerability analyzer. It can miss obfuscated, encoded, concatenated and unsupported forms and can flag synthetic or inactive credentials.

## Preserved Random Forest lab

Choose **Model lab** or **Random Forest lab** in navigation. It loads the original 200 estimators, accepts all 14 ordered features, and preserves both original numerical examples, prediction probabilities, validation, reset and result download.

| # | Feature | # | Feature |
| --- | --- | --- | --- |
| 1 | `length_log` | 8 | `dashes` |
| 2 | `diversity` | 9 | `spaces` |
| 3 | `entropy` | 10 | `placeholder` |
| 4 | `digits` | 11 | `secret_hint` |
| 5 | `upper` | 12 | `benign_hint` |
| 6 | `lower` | 13 | `quoted` |
| 7 | `hex_fraction` | 14 | `assignment` |

The exact formulas, hint vocabularies and source-context rules cannot be recovered from names and numeric rows alone. The available notebook contains precomputed rows and classifier comparison cells, not the original extractor or model serialization cell. Source scanning never feeds invented vectors into this model. A separate preprocessing/training pipeline is prepared below; fitting and activation require approval. The legacy artifact remains unchanged.

## Reproducible source-model preparation

The original extractor could not be recovered. A **new, incompatible 16-feature source-v2 contract** is now implemented, shared by browser JavaScript and local Python preparation through Node. The new [training notebook](PushGuard_Source_V2_Training.ipynb) defaults to **training disabled**; it validates eight fabricated schema examples without fitting or writing weights. The current prototype uses the separately supplied and verified source-v2 export. The original model and manual lab remain available.

See [pipeline, exact formulas, dataset requirements and approval gates](docs/SOURCE_V2_PIPELINE.md) and [prototype activation and validation report](docs/SOURCE_V2_ACTIVATION_REPORT.md). Training needs an approved, fully annotated source corpus with project/template leakage groups; the old numeric-only CSV cannot supply this. Future source-model activation is separate from training and keeps the existing free static deployment.

## Local preview

From the project directory:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open **http://127.0.0.1:8000**. No Python packages, Node server, API key or external inference endpoint are needed to use the static page. Once assets have loaded, scanning and report generation work offline in a browser with JavaScript workers enabled.

The page loads one deferred classic script, `static/pushguard.js`, containing the scanner, worker source, demos, model lab and all 200 trees. It performs no runtime imports or model JSON requests. This preserves the previous private-Space startup fix. If the browser still requests `predictor.js`, `predictor.mjs` or the old `app.js`, an older deployment or cached HTML is active.

## Privacy and reports

The application does not use browser storage, analytics, a backend, provider APIs or external services. A Blob worker processes source locally and returns only masked findings and metadata. The CSP blocks connections with `connect-src 'none'` and permits local Blob workers. Source is never evaluated as JavaScript or rendered as HTML. Input values and uploaded file handles remain local; explicit report downloads contain no raw source or credential values.

Your browser and hosting provider still load the initial static assets. Private Space access requires an authorized browser session; no access token is embedded in the app. Clear removes interface state and terminates workers; JavaScript cannot promise physical memory erasure. Files and report names may themselves be sensitive metadata.

## Free Hugging Face Static Space

The root metadata remains `sdk: static`, `app_file: index.html`. Serve these committed files:

```text
README.md
index.html
static/pushguard.js
static/styles.css
static/scanner.css
static/shield.svg
```

No server inference, Space build, paid API, GPU or compute upgrade is required. The canonical `model/forest.json`, original `pushguard_model.pkl`, Python app/notebook and development sources remain in GitHub; their data are packaged into the browser bundle as needed. Use a Static HTML Space, as described in the [official guide](https://huggingface.co/docs/hub/spaces-sdks-static).

GitHub Actions tests pull requests, pushes to `main`, and manual dispatch. After sync, it compares all six deployment files at the published Hugging Face revision with the checkout. Chromium then tests the verified files over loopback, covering both model paths, synthetic scans, uploads, masked reports and mobile layout. A separate hosted browser check runs automatically for public Spaces and can be enabled for private Spaces when dispatching the workflow. Configure the Actions variable `HF_SPACE_ID` and secret `HF_TOKEN`. Sync preserves target-only files and the existing Space visibility.

## Development and verification

Use Node 24 and the existing Python 3.11 environment with scikit-learn 1.6.1:

```powershell
npm test
npm run evaluate:scanner
npm run evaluate:pipeline
npm run audit:training
npm run check:bundle
.\.venv\Scripts\python.exe scripts/export_model.py --check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
npm ci --ignore-scripts
# Windows browser checks use installed Google Chrome; Linux/CI uses Chromium:
npx playwright install chromium
npm run test:browser
```

The browser dependency is development-only. The page has no package dependencies. After changing source JavaScript or canonical model data, run **`npm run build`** and review the regenerated `static/pushguard.js`. The dependency-free builder never trains or writes model weights. CI verifies the generated file and evaluation results before deployment.

The model parity suite compares the exact committed bundle against Python on **71,968 vectors**, including both examples, all 3,930 embedded numeric rows, 2,048 deterministic random vectors and 65,988 split-boundary probes. It also compares **786,400 tree leaf selections**. These are numerical conversion checks, not source-scanner accuracy.

The separate source-scanner corpus has **32 hand-authored synthetic cases**. Current measured counts are **22 expected findings, 0 false positives, 0 false negatives on those fixtures**. The fixtures were authored with the rules and are not an independent or real-world benchmark. No repository-wide accuracy or recall is claimed. See [machine-readable evaluation](docs/scanner-evaluation.json) and [implementation/test review](SCANNER_REVIEW.md).

The rule suite also checks **18 password-development cases** and a **20-file historical challenge**. The release candidate detects all 13 annotated occurrences in that historical challenge, including the remaining Python alias case. The cases guided development, so this is regression evidence. The 112-file synthetic draft awaits independent label review before final evaluation. See the [current rule evaluation](docs/source-pipeline-evaluation.json) and [release preparation report](docs/RELEASE_PREPARATION.md).

Reproduce the historical rule baseline with `node scripts/evaluate_source_pipeline.mjs --against 7c1b1b4 --baseline` (requires that Git commit locally). Normal CI checks current tracked results with `node scripts/evaluate_source_pipeline.mjs --check`. `npm run audit:training` independently verifies the supplied numeric schema and preserved artifact; it does not invent original formulas. If those cannot be recovered, review the [separate v2 preprocessing/retraining proposal](docs/RETRAINING_PROPOSAL_V2.md) before approving any training.

## Architecture

| File | Responsibility |
| --- | --- |
| `src/scanner.js` | Pure discovery rules, source locations, limits, masking and report serialization. |
| `src/scanner-ui.js` | Paste/upload/demo workflows, local worker lifecycle, cancellation, filters and report download. |
| `src/scan-demos.js` | Fabricated, non-operational demo fixtures. |
| `src/app.js`, `static/predictor.js` | Preserved numerical interface and exact forest inference engine. |
| `scripts/build_static.mjs` | Deterministically embeds both interfaces, worker code, demos and original model into one runtime. |
| `model/forest.json`, `pushguard_model.pkl` | Canonical 200-tree export and preserved original scikit-learn artifact. |
| `tests/scanner.test.mjs`, `tests/fixtures/scanner-corpus.mjs` | Source-rule regression/privacy/limit checks and labelled source fixtures. |
| `scripts/evaluate_scanner.mjs` | Separate, reproducible source-fixture evaluation. |
| `scripts/evaluate_source_pipeline.mjs`, `scripts/lib/source-metrics.mjs` | Versioned source-only TP/FP/FN, precision, recall and F1, including exact annotated spans and retained challenge failures. |
| `scripts/audit_training.mjs`, `docs/training-audit.json` | Reproducible artifact/schema audit; original feature formulas remain unverified. |
| `scripts/test_browser.mjs`, `scripts/test_scanner_browser.mjs` | Actual desktop/mobile, offline, upload, masking, report, worker and private-host browser checks. |
| `app.py`, `features.py`, `requirements.txt`, `tests/test_app.py` | Unchanged original Python inference and tests. |
| `docs/FEATURE_EXTRACTION_AND_VALIDATION.md` | Recovery evidence, required integration validation and proposed separately versioned retraining strategy. |

Original artifact SHA-256: `8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c`. Never load untrusted pickle artifacts. The browser loads only generated JavaScript data, not Python pickle files. The notebook's historical candidate-classifier scores are not source-scanning metrics and were not regenerated.
