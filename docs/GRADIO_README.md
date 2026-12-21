---
title: PushGuard
emoji: 🛡️
colorFrom: blue
colorTo: green
sdk: gradio
sdk_version: 5.49.1
python_version: "3.11"
app_file: app.py
suggested_hardware: cpu-basic
---

# PushGuard

A Random Forest classifier for **precomputed numeric features of synthetic credential candidates**. Class 1 flags a potential credential; class 0 indicates likely benign. The supplied notebook reports 97.08% held-out candidate accuracy and 96.74% F1, on 753 examples out of 3,930 total. These are notebook results, not a guarantee of real-world or repository-wide performance.

## Try the demo
Choose an example in the interface and submit, or supply all 14 feature values. No raw source code or real credentials should be entered. The original extraction formulas and candidate discovery code were not supplied, so this version does not implement those steps. Scores are model probabilities, not calibrated certainty.

## Deploy
1. Create a Hugging Face **Gradio** Space. The root README metadata selects Python 3.11, Gradio 5.49.1 and `app.py`. CPU is sufficient for this inference app.
2. Upload these six files at the Space root: `README.md`, `app.py`, `features.py`, `examples.json`, `requirements.txt`, and `pushguard_model.pkl`. Do not upload your virtual environment or tokens.
3. For GitHub sync, configure Actions variable `HF_SPACE_ID` as `username/space-name` and Actions secret `HF_TOKEN` as a fine-grained token with write access to that Space. Never put a token in source files or repository variables.
4. The workflow tests Python 3.11 installation, dependency consistency, inference, input validation and the running Gradio HTTP API before syncing. Pull requests run tests only. Manual dispatch and pushes to `main` deploy when `HF_SPACE_ID` is set; otherwise deployment is skipped.
5. Sync uploads only the six runtime files and preserves target-only files (`delete_removed: false`). New Spaces are created private (`private: true`); verify the visibility of any existing Space separately. For a public demo, choose visibility in the Space settings after confirming publishing rights.
6. After the build, open the App tab, select each synthetic example, and submit. Live Hugging Face deployment requires the actual target and secret; local checks do not verify remote settings.

See the official [Spaces configuration reference](https://huggingface.co/docs/hub/spaces-config-reference) and [GitHub Actions sync documentation](https://huggingface.co/docs/hub/repositories-github-actions).

## Local environment and tests

Use Python 3.11. Python 3.14 is unsuitable for this pinned dependency set. From the project directory on Windows, with Python 3.11 installed:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe app.py
```

Alternatively, `uv venv --python 3.11 --seed .venv` can create an environment with a managed interpreter. Activation is optional when using the explicit executable path. On Linux, use `.venv/bin/python`. Tests start a temporary localhost server, exercise the Gradio API with both examples, then stop the server. They never run notebook training cells.

## Architecture and model contract

| File | Responsibility |
| --- | --- |
| `app.py` | Loads the trusted model bundle, checks scikit-learn version and feature schema, exposes inference through Gradio. |
| `features.py` | Lists the 14 ordered feature names and validates finite numeric inputs; creates a one-row pandas DataFrame. |
| `pushguard_model.pkl` | Existing joblib model bundle. Treat it as trusted executable content; do not accept uploaded replacements. |
| `examples.json` | Two synthetic numeric input vectors used by the UI and smoke tests. These are demonstrations, not an accuracy benchmark. |
| `PushGuard_Colab.ipynb` | Embedded numeric dataset and saved classifier comparison outputs. Running all cells trains models; this is unnecessary for inference. |
| `tests/test_app.py` | Artifact schema, inference, invalid input and running Gradio HTTP checks. |
| `.github/workflows/deploy.yml` | Test job and optional Hugging Face deployment using repository settings. |

Inference path: numeric inputs → finite-value validation → ordered DataFrame → existing Random Forest → class and two model probabilities → Gradio JSON output. No token or external model service is required for inference.

The ordered features are `length_log`, `diversity`, `entropy`, `digits`, `upper`, `lower`, `hex_fraction`, `dashes`, `spaces`, `placeholder`, `secret_hint`, `benign_hint`, `quoted`, and `assignment`.

## Missing original preprocessing

The notebook embeds 3,930 rows of already computed numeric features (plus `group`, `kind`, and `target`). It does not include source candidate discovery, original strings, extraction formulas, normalization rules, hint dictionaries, or context detection rules. Names alone do not establish these definitions. No compatible raw-code scanner can be reconstructed or validated from the supplied files alone.

Obtain the original extraction implementation and fixtures mapping synthetic strings and source contexts to expected vectors before adding raw input. Preserve exact feature order, definitions, grouping and preprocessing. The notebook also has no model serialization cell or training environment lock, so its saved scores cannot establish the pickle's exact training split or export provenance. Do not retrain or replace the existing artifact without permission.

The model uses scikit-learn 1.6.1. The other dependency versions are selected deployment pins, not confirmed original Colab environment versions. Never load pickle artifacts from unknown sources.

Training data provenance: see the supplied notebook; its embedded numeric dataset derives from labelled synthetic candidates in josh-hud/code-pii v3, according to that notebook. Verify applicable data and model rights before publishing.
