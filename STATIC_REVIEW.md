# Static conversion review

## Result

PushGuard now has a browser-only HTML/CSS/JavaScript frontend and a deterministic JSON export of its existing fitted Random Forest. There is no frontend framework, CDN, external font, analytics library, inference server, external inference API, GPU requirement or paid-service integration. The current deployed runtime is one generated classic script, containing the engine, all model data and examples; a dependency-free Node packager prepares it before commit. No imports or model/example downloads are needed at runtime. Earlier module-based designs and their tests are documented below as review history.

All original Python files, requirements, synthetic examples, notebook and model artifact are preserved. The previous README is archived verbatim at `docs/GRADIO_README.md`; `PROJECT_REVIEW.md` describes the earlier Python review. Neither notebook training cells nor any estimator's `fit` method were run.

## Model export and equivalence

The JSON contains every node of all **200 trees**: **66,188 total nodes**, including **32,994 splits**. It stores feature indices, both child indices, full-precision split thresholds and both class values at every node. Export size: **2,709,543 bytes**.

The original `pushguard_model.pkl` SHA-256 remains:

```text
8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c
```

The exporter validates the original feature order, classes, estimator count and scikit-learn 1.6.1 version. `--check` compares the complete deterministic export against the supplied pickle. The JavaScript engine uses float32 inputs, sklearn's `<=` split direction, original leaf probabilities, the forest's arithmetic mean, and the first class on a tie. It does not apply display rounding during inference.

### Python versus JavaScript

| Test vectors | Count |
| --- | ---: |
| Provided synthetic examples | 2 |
| All embedded numeric dataset rows, decoded without executing the notebook | 3,930 |
| Deterministic random feature vectors | 2,048 |
| Adjacent float32 probes on both sides of every original split, constrained to the path reaching that split | 65,988 |
| **Total vectors** | **71,968** |

All predicted classes matched. Maximum observed absolute probability difference was **1.11e-16**, below the test tolerance of **1e-12**. All **786,400** checked individual tree leaf selections matched on the examples and embedded dataset rows. The small probability difference is consistent with floating-point accumulation order; sklearn can accumulate trees in parallel while JavaScript traverses them in order. This verifies numerical conversion on the stated corpus, not all possible inputs or new model accuracy.

The examples preserve their original results:

| Example | Class | Credential probability | Benign probability |
| --- | ---: | ---: | ---: |
| Benign candidate | 0 | 0.005 | 0.995 |
| Credential candidate | 1 | 1.0 | 0.0 |

JavaScript unit tests also exercise missing/invalid inputs, nonfinite values, numeric overflow, float32 rounding, equality at a split, mean probabilities, tie behavior, schema mismatch and corrupt/cyclic tree rejection.

## Interface and scope

The responsive interface includes all 14 original features, both synthetic examples, clear required-input errors, prediction and probability panels, result JSON download, reset, loading/error/retry states, keyboard focus, accessible result announcements and reduced-motion support. Editing a feature invalidates the previous prediction so stale output cannot be downloaded as a current result.

There is no raw-string input, code scanner, credential verification or invented preprocessing. The missing original extraction formulas, normalization rules, hint dictionaries and candidate discovery logic remain documented. Numeric checks enforce finite float32-representable inputs rather than guessed feature-specific ranges.

## Local test results

- Python 3.11.15 / scikit-learn 1.6.1: **6 tests passed**, including the original Gradio HTTP/API checks and the full Python/JavaScript parity suite.
- Node 24: **4 JavaScript test groups passed**.
- `scripts/export_model.py --check`: all 200 trees match the trusted original pickle.
- `pip check`: no broken dependencies. JavaScript syntax, README static metadata and the eight-file deployment allowlist also passed checks.
- Headless Google Chrome: both examples, 14 required fields, invalid/overflow inputs, stale-result clearing, reset, downloaded JSON contents, keyboard skip-link focus, missing-model error/retry and the completed probability bar passed. No horizontal overflow at **320, 390, 768, 1024 or 1440 pixels**.
- Browser checks observed **zero uncaught page errors**, **zero unexpected console errors** and **zero external network requests**. The intentionally aborted model-asset request was handled by the app and successfully retried.
- Desktop and mobile screenshots were generated and visually inspected. They are available locally at `artifacts/static-desktop.png` and `artifacts/static-mobile.png`, and the workflow saves browser artifacts in GitHub Actions.
- Original Python files, model weights, examples, notebook and inference requirements show no changes relative to the preceding Git commit. Source and documentation credential-pattern checks found no matches.

The preserved Gradio dependency stack emitted a Windows asyncio event-loop cleanup `ResourceWarning` during one combined test run; all six tests passed. This did not occur in the static browser application, which has no Python runtime. Local browser tests use installed Chrome with GPU disabled; CI installs Chromium. Remote Actions and live Space hosting must still be verified in their respective services.

## Follow-up: browser startup compatibility

A deployed screenshot showed styled HTML with empty feature sections and disabled example buttons, consistent with the entry module not executing. The private Space's live network headers could not be inspected, so the precise remote failure is not independently confirmed. Browser modules are sensitive to response content types; the initial test server explicitly mapped `.mjs` to JavaScript and could therefore hide a hosting MIME mismatch.

Browser-facing `app.mjs` and `predictor.mjs` were renamed to `app.js` and `predictor.js`, and all HTML, imports, tests and README paths were updated. Development-only Node scripts retain `.mjs`. The browser test server now serves `.js` as JavaScript, uses `X-Content-Type-Options: nosniff`, and treats unknown extensions as binary rather than supplying a special `.mjs` mapping.

After this change, all four JavaScript test groups, both export/parity tests, and the complete desktop/mobile browser checks passed. All 71,968 class predictions and 786,400 checked tree leaves matched; maximum observed probability difference on this rerun was 2.22e-16 (parallel accumulation can vary at machine precision). Original Python files, pickle weights, exported JSON and README Space configuration were unchanged. The live private Space still requires deployment and a refreshed browser to confirm resolution.

## Confirmed follow-up: private asset authentication

A subsequent console screenshot identified **401 Unauthorized** on the imported `predictor.mjs` resource. This confirms an access/authentication failure; the earlier MIME hypothesis did not explain that response. The screenshot still referenced the older asset filename. The application now explicitly requests credentialed module loading using `crossorigin="use-credentials"`, which applies to imported modules, and credentialed model/example fetches. JSON 401/403 responses produce an actionable sign-in/cookie message. No bearer token, access token, credential value or visibility change was added.

The browser suite now uses a second localhost origin serving assets behind an ephemeral, HttpOnly test-session cookie. A negative control removes `use-credentials`, reproducing a 401 and empty feature inputs. With the actual entry HTML, both JavaScript modules and both JSON assets authenticate successfully, all 14 fields render, and both synthetic predictions match their expected labels. This is a controlled authentication regression test rather than a claim that the private production host was inspected. The rest of the desktop/mobile, error/retry and download browser checks also passed.

## Current resolution: remove protected secondary requests

A further screenshot confirmed that the production private Space still returned 401 for `predictor.js`, despite the credentialed-module change. The earlier cookie fixture did not cover this observed restriction. The current implementation removes the failing request entirely:

- `index.html` loads a single deferred classic script, `static/pushguard.js`.
- The bundle contains the unchanged inference engine, all 200 original trees and both synthetic examples. It performs **no module imports and no model/example JSON fetches**.
- `src/app.js` remains readable UI source, `static/predictor.js` remains the canonical engine source, and `model/forest.json` remains the preserved canonical export in GitHub.
- `scripts/build_static.mjs` deterministically packages these sources and data without training or external tools. `npm run check:bundle` verifies the committed artifact before CI deployment.
- The deployment allowlist now contains README, HTML, the complete bundle, CSS and the shield SVG. No Python process or Space build step is required. Existing Space visibility is unchanged.

The browser test now reproduces the **exact failure shape**: the legacy entry loads but its imported predictor returns 401, leaving zero input fields. With the new bundle, the predictor and both JSON endpoints remain blocked, yet all 14 fields appear and both predictions succeed. Tests assert that none of those secondary endpoints are requested by the bundled app. Desktop/mobile layouts, validation, reset, stale-output clearing, download, and corrupt embedded-model rejection/reload all pass, with no unexpected page/console errors or external requests.

The parity runner now executes the **exact committed browser bundle** in an isolated JavaScript context, intercepting only UI mounting. Its embedded parameters match the canonical JSON numerically. Across 71,968 vectors, all classes and 786,400 checked tree leaves match Python; the maximum observed probability difference was 2.22e-16. Four JavaScript unit groups, both Python parity/export tests, deterministic bundle checks and browser tests passed. No original Python files, examples, notebook, pickle weights or canonical JSON were modified.

This addresses application dependence on the blocked asset; it does not change private-host access permissions or claim a verified production deployment. If the running Space still requests `predictor.js`, `predictor.mjs` or the old `app.js`, its deployment/cache is stale: current HTML references `static/pushguard.js` only.

## Static deployment

The root README selects `sdk: static` and `app_file: index.html`. The workflow sets the Space SDK to static for new Spaces, creates new targets as public, allows only runtime static assets, and preserves target-only files. The original pickle and Python development environment are excluded from uploads. The JSON tree parameters are intentionally downloadable by browsers.

CI checks the deterministic export, JavaScript unit tests, Python/JS parity, preserved Gradio behavior and real Chromium UI before deployment. Pull requests cannot deploy. Repository variable `HF_SPACE_ID` and secret `HF_TOKEN` configure optional sync. The token is consumed only by the CI deployment action and never embedded in the frontend.

The site itself uses no external API or secret. Deploying files to Hugging Face still requires its hosting upload mechanism. No paid account settings, compute upgrades or GPU resources were requested or configured.

For migration, point `HF_SPACE_ID` to a Static HTML Space; the sync action's `space_sdk` creation flag does not by itself reconfigure an existing Gradio Space. No live Hugging Face build or remote GitHub Actions result is implied by the local tests.
