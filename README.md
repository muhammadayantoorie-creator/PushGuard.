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

# PushGuard · Static edition

A responsive credential candidate classifier that runs **entirely in your browser** using the original **200-tree Random Forest**. The deployed app needs no Python server, GPU, paid inference service, API key, external API, CDN, or build step on Hugging Face. It uses plain HTML, CSS and JavaScript with embedded model data.

The original Python app, notebook, dependencies and `pushguard_model.pkl` are preserved. The model was **not retrained or replaced**. The canonical tree export remains in `model/forest.json`. Its complete data, the prediction engine and both examples are packaged into **one classic browser script**, `static/pushguard.js`. There are no runtime module imports or separate model/example JSON requests. Feature inputs are never sent to an inference server or saved by this app.

## Use the classifier

1. Wait for **Original model loaded**.
2. Choose **Benign candidate** or **Credential candidate**, or enter all 14 precomputed numeric features.
3. Select **Classify candidate**. The result includes both class probabilities and the number of trees evaluated. Optionally download the result as JSON.

The UI accepts numeric features, not source code or credentials. It does not scan repositories, intercept pushes, or verify secrets. Model probabilities are not calibrated certainty. The original feature extractor was not supplied; no replacement formulas have been invented.

| # | Feature | # | Feature |
| --- | --- | --- | --- |
| 1 | `length_log` | 8 | `dashes` |
| 2 | `diversity` | 9 | `spaces` |
| 3 | `entropy` | 10 | `placeholder` |
| 4 | `digits` | 11 | `secret_hint` |
| 5 | `upper` | 12 | `benign_hint` |
| 6 | `lower` | 13 | `quoted` |
| 7 | `hex_fraction` | 14 | `assignment` |

No feature-specific ranges or normalization rules are assumed. Validation requires 14 finite numbers representable as float32, matching the original tree estimator's input representation.

## Free static deployment on Hugging Face

Create a **Static HTML** Space using the standard free static hosting option. Choose Static rather than Gradio or Docker; do not provision GPU, upgraded CPU, persistent storage or paid services. The root metadata uses `sdk: static` and `app_file: index.html`, as specified in the [Static HTML Space guide](https://huggingface.co/docs/hub/spaces-sdks-static) and [configuration reference](https://huggingface.co/docs/hub/spaces-config-reference).

Upload these files while preserving their paths:

```text
README.md
index.html
static/pushguard.js
static/styles.css
static/shield.svg
```

No `requirements.txt`, Python process, Node build or external inference endpoint is used by the deployed static app. Python files, the pickle, source JavaScript and canonical JSON remain in GitHub for preservation and verification; they are excluded from the Space sync allowlist. The generated browser bundle already contains every original tree parameter and both examples. It is committed, so Hugging Face only needs to serve static files.

### GitHub Actions

Set repository Actions variable **`HF_SPACE_ID`** to the intended Static Space (`username/space-name`) and repository Actions secret **`HF_TOKEN`** to a fine-grained write token scoped to that Space. Never put tokens in code or ordinary repository variables. Tokens are used only by the deployment workflow, never in the static application. See [Hugging Face's official sync documentation](https://huggingface.co/docs/hub/repositories-github-actions).

The workflow verifies the original export and deterministic browser bundle, runs JavaScript tests, compares the exact shipped bundle against Python and checks the preserved Gradio app, then tests the actual static page in Chromium. Deployment requires these checks to pass. Pull requests test only; pushes to `main` and manual dispatch can deploy when the Space variable is configured.

Sync specifies `space_sdk: static`, public creation (`private: false`), no deletion of target-only files, and an explicit static-asset allowlist. The action's SDK/visibility creation flags apply to **new** Spaces; for an existing target, verify its SDK and visibility in Hugging Face settings. Prefer a new Static Space when migrating an existing Gradio deployment. Actual Space creation, existing account configuration and remote deployment are not established by local tests.

## Preview locally

From the project root, serve the static assets using any HTTP server, for example:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000`. Serving over HTTP matches the Static Space environment and browser security policies. No package installation is needed to use the static page.

### If the deployed page shows empty feature sections

The HTML must load `static/pushguard.js` successfully. This is a classic deferred script containing the engine, all trees and examples; there is no imported predictor to authenticate separately. The browser test server enables `X-Content-Type-Options: nosniff` and verifies startup even when predictor and JSON endpoints return 401.

After deployment completes, hard-refresh the Space with **Ctrl+Shift+R**. If the 14 inputs remain missing, inspect the browser Console and Network tabs for the failed script request and its response type. Do not paste credentials or access tokens when sharing diagnostics.

A **401 Unauthorized** response is an authentication failure, not a MIME error. Private Space hosting still depends on your signed-in browser session. The app does not embed tokens or change visibility. Bundling removes the secondary module and JSON requests that were failing; it does not grant access to an unauthenticated visitor. The regression test first reproduces a failing predictor import, then verifies that the bundled app works while that endpoint and the separate JSON endpoints remain unavailable.

If the console still requests `predictor.mjs`, `predictor.js` or `app.js`, the older deployment or cached HTML is active. Current HTML loads only `static/pushguard.js`. Wait for successful GitHub Actions synchronization before refreshing. If the private host blocks even this entry script because its cookies are unavailable, open the Space app directly in a new tab and sign in. The app never asks for an access token.

## Export and verify the preserved model

Use the existing Python 3.11 `.venv`, or create one with the pinned original requirements. Node 24 is used for verification only.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts/export_model.py --check
npm run check:bundle
node --test tests/predictor.test.mjs
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

To regenerate only the JSON from the unchanged trusted artifact, run `scripts/export_model.py` without `--check`. The exporter never calls `fit`, never writes the pickle, and requires scikit-learn 1.6.1. It retains all **66,188 nodes**, including all **32,994 split nodes**, across all 200 estimators, with full-precision thresholds and node probabilities. It records the source artifact's SHA-256. After changing JavaScript source or regenerating the export, run **`npm run build`** and commit the updated `static/pushguard.js`. The builder uses only Node built-ins and does not require `npm install`; `npm run check:bundle` rejects stale generated files.

JavaScript uses `Math.fround` to match sklearn's float32 input conversion, `<=` for left branches, the original leaf probabilities, an average across 200 trees, and first-class selection on an exact probability tie. No rounding is applied during inference. Displayed percentages are rounded for readability; downloaded probabilities retain JavaScript double precision.

The parity suite checks **71,968 vectors**: two examples, all 3,930 embedded dataset rows, 2,048 deterministic random vectors and 65,988 boundary probes (both sides of every original split). It also compares **786,400 individual tree leaf selections** on the examples and embedded dataset. These are conversion-correctness tests, not new accuracy or generalization measurements.

For browser UI checks:

```powershell
npm ci --ignore-scripts
# Windows tests use installed Google Chrome. On Linux/CI install Chromium:
npx playwright install chromium
npm run test:browser
```

Tests cover desktop/mobile layouts, expected example outputs, required inputs, numeric overflow, stale-result clearing, reset, keyboard access, JSON download, corrupt bundled-model rejection/reload, absence of external network requests, and startup while secondary assets return 401. Screenshots go to ignored `artifacts/`. Tests do not execute notebook training cells.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html`, `static/styles.css`, `static/pushguard.js` | Deployed page, styles and generated self-contained browser runtime. |
| `src/app.js` | Maintainable source for form and result handling, packaged into the runtime. |
| `static/predictor.js` | Canonical inference engine source, independent of DOM and dependencies. Not imported at runtime. |
| `model/forest.json` | Complete export of the original 200 fitted trees. |
| `scripts/export_model.py` | Deterministic export and source-JSON consistency check. |
| `scripts/build_static.mjs` | Dependency-free deterministic packager and stale-bundle check. |
| `tests/test_static.py`, `tests/parity_runner.mjs`, `tests/predictor.test.mjs` | Python/JS probabilities, classes, leaves, boundaries, validation and tie behavior. |
| `scripts/test_browser.mjs` | Actual Chromium UI checks, same-origin-only network and screenshots. |
| `app.py`, `features.py`, `requirements.txt`, `tests/test_app.py` | Preserved original Python/Gradio inference and tests. |
| `pushguard_model.pkl`, `PushGuard_Colab.ipynb`, `examples.json` | Preserved model, notebook and two synthetic examples. |
| `docs/GRADIO_README.md`, `PROJECT_REVIEW.md` | Archived Python deployment documentation and prior review. |
| `STATIC_REVIEW.md` | Static conversion validation results and limitations. |

To run the preserved Python app: `.\.venv\Scripts\python.exe app.py`. Its Python 3.11 and scikit-learn 1.6.1 requirements are unchanged.

## Data and preprocessing limitations

The notebook reports 97.08% accuracy and 96.74% F1 on 753 held-out candidates out of 3,930 total, derived from labelled synthetic candidates in josh-hud/code-pii v3 according to its provenance note. These saved results were not regenerated and are not a guarantee of repository-scanning performance. Verify applicable dataset/model publishing rights.

Candidate discovery code, raw strings/contexts, normalization formulas and hint dictionaries are missing. Obtain the original extractor and synthetic string/context-to-vector fixtures before adding raw input. The notebook also lacks a serialization cell establishing the pickle's precise export history. Never load unknown pickle artifacts; the static site loads only JSON, not Python pickle files.
