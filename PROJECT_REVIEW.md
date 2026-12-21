# PushGuard project review

## Scope and architecture

This is an inference demo for already computed numeric candidate features. It is not yet a source repository scanner or a Git push interception service. `app.py` loads a local joblib bundle, validates its scikit-learn version and schema, and exposes a Gradio interface. `features.py` validates and orders inputs. `examples.json` supplies two synthetic vectors. No external model endpoint or access token is needed for inference.

The model consumes 14 numeric features in the exact order recorded in `features.FEATURES`. Outputs are a binary class, a human-readable label, and model probabilities for both classes. Probabilities are not independently calibrated confidence estimates.

## Changes made

- Added feature-name/order validation against the fitted estimator, in addition to the existing bundle metadata checks.
- Handled numeric conversion overflow and finite values beyond the tree estimator's float32 input representation as normal validation errors. These are numeric representation checks, not invented feature ranges or extraction formulas.
- Made the examples file encoding explicit.
- Added inference, schema, invalid input and live Gradio HTTP/API tests. These load the existing model and never call `fit`.
- Added a Python 3.11 test job before optional Hugging Face sync. Pull requests test without deployment secrets.
- Limited the workflow token to read-only repository contents and disabled checkout credential persistence.
- Restricted Space uploads to the six runtime files, enabled private creation, disabled deletion of target-only files, and added an explicit missing-secret diagnostic.
- Excluded local Python installations, package caches, virtual environments and notebook-generated artifacts from Git.
- Expanded the README with architecture, environment setup, tests, deployment and preprocessing limitations.

## Original preprocessing is missing

The notebook contains 3,930 precomputed numeric rows: 2,202 class-0 and 1,728 class-1 candidates. Columns comprise `group`, `kind`, `target` and the same 14 features expected by the app. Its saved outputs show a grouped split of 3,177 training and 753 test candidates, with Random Forest selected by training cross-validation.

It does not contain candidate discovery code, the raw strings and contexts, feature extraction formulas, hint dictionaries, normalization details, or a model export cell. Feature names do not uniquely define their formulas. These gaps prevent implementing a compatible raw-code input path or independently establishing the supplied pickle's precise training/export history. Recover the original extractor, export metadata, and synthetic string/context-to-vector fixtures before expanding this app into a scanner.

The saved notebook results report 97.08% Random Forest accuracy and 96.74% precision/recall/F1 on the 753-candidate test split. Those saved results were inspected, not regenerated. Notebook execution and plot reproduction are separate from inference validation; no training cells were executed. Replacing the deployed model requires separate permission.

## Hugging Face and GitHub Actions

The root README uses the supported Gradio Space metadata fields and matches the deployment dependency pins. The official `huggingface/hub-sync@v0.4.0` action source was checked for its supported inputs. Its defaults allow public creation and deletion of target-only files; the revised workflow explicitly chooses private creation and no deletion. Existing Space visibility must be checked in its settings because creation flags do not establish the visibility of an existing repository.

Configure Actions variable `HF_SPACE_ID` and secret `HF_TOKEN` on GitHub. Scope the token to write access to the target Space. No credential value belongs in a tracked file. The workflow does not deploy unless the target variable is present, and it never deploys from pull requests. Only runtime files are uploaded; the model notebook and test files remain on GitHub.

No remote Space build or Actions execution is claimed by local tests. Publishing requires a configured target and secret. Relevant references: [Space metadata](https://huggingface.co/docs/hub/spaces-config-reference), [dependency handling](https://huggingface.co/docs/hub/spaces-dependencies), and [official sync action](https://github.com/huggingface/hub-sync/tree/v0.4.0).

## Model preservation

The supplied model was not retrained or replaced. Original SHA-256:

```text
8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c
```

Pickle/joblib files can execute Python code while loading. The app loads only this project's supplied artifact and offers no model-upload interface.

## Validation results

- Created `.venv` using workspace-local CPython 3.11.15 and installed all six pinned direct dependencies plus their resolved dependencies. The system Python 3.14 was not used for inference.
- `python -m pip check`: no broken requirements.
- `python -m unittest discover -s tests -v`: all four tests passed in 8.24 seconds, covering artifact schema, expected synthetic predictions, invalid inputs without numeric overflow warnings, and a temporary live Gradio server with HTTP/API requests.
- Successfully loaded the existing bundle with scikit-learn 1.6.1. It contains `model`, `features`, and `sklearn_version`; the estimator is a fitted `RandomForestClassifier` with 200 trees, 14 named features and classes `[0, 1]`.
- Example 1: class 0, **Likely benign**, credential probability **0.005**, benign probability **0.995**.
- Example 2: class 1, **Potential credential**, credential probability **1.0**, benign probability **0.0**.
- Matched the two examples against embedded dataset rows to verify reference labels (`not_secret`, target 0; `api_key`, target 1). The examples are not an independent evaluation dataset.
- Parsed the workflow YAML, checked that the upload allowlist names real files, and verified the Space metadata matches Python 3.11, Gradio 5.49.1 and `app.py`.
- Scanned project source, notebook and documentation for common access-token/private-key patterns: no matches. No tokens were added to the project.

The runtime checks were performed on Windows. The workflow prepares equivalent Python 3.11 checks on GitHub's Linux runner; that remote run and a live Hugging Face build remain unverified until deployment is configured and the changes are pushed. Local tests exercise the running HTTP app and Gradio client API, not a manual browser rendering review.
