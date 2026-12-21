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
1. Extract the ZIP. Upload its contents (not the ZIP or enclosing folder) to a private GitHub repository.
2. On Hugging Face create a Gradio Space and choose the appropriate visibility and hardware. Compute Spaces may require an eligible paid plan.
3. Upload the contents to its root, accepting replacement of the generated README/app where needed. Wait for the build, open App, select an example and submit.
4. Optional GitHub sync: set repository Actions variable HF_SPACE_ID to your actual username/space-name, and secret HF_TOKEN to a scoped write token. The included workflow runs on manual dispatch and future main-branch pushes when configured. Keep the target Space private if the source is private; the sync mirrors files and can delete target-only files.
5. For local use, create a Python 3.11 environment, run `pip install -r requirements.txt`, then `python app.py`.

The model uses scikit-learn 1.6.1. The other dependency versions are selected deployment pins, not confirmed original Colab environment versions. Never load pickle artifacts from unknown sources.

Training data provenance: see the supplied notebook; its embedded numeric dataset derives from labelled synthetic candidates in josh-hud/code-pii v3, according to that notebook. Verify applicable data and model rights before publishing.
