# Original extractor recovery and model integration

## What was actually found

The workspace and every available Git commit were inspected. A read-only remote branch listing found only `main`, at the same base commit as the local review. The first commit already contains the prepared deployment files; no earlier extractor implementation is present in the available history.

`PushGuard_Colab.ipynb` embeds a gzip/base64 **numeric CSV** with 3,930 rows. Its columns are `group`, `kind`, `target` and these 14 ordered model inputs:

| Input | Exact original formula recovered? |
| --- | --- |
| `length_log` | No |
| `diversity` | No |
| `entropy` | No |
| `digits` | No |
| `upper` | No |
| `lower` | No |
| `hex_fraction` | No |
| `dashes` | No |
| `spaces` | No |
| `placeholder` | No |
| `secret_hint` | No |
| `benign_hint` | No |
| `quoted` | No |
| `assignment` | No |

The notebook decodes these already computed rows and compares five classifiers. Its only defined Python function is `folds`; no source-candidate discovery, string feature extractor, hint dictionaries or normalization implementation is present. The notebook has no model serialization cell. `features.py` validates finite numeric values and orders a DataFrame; it does not implement extraction. The pickle contains only `features`, `model`, and `sklearn_version`.

A second audit also inspected the original sibling `PushGuard_Deployment.zip`: it contains the same deployment files, the same 13-cell numeric notebook, and only `predict`/`feature_frame` functions in its two Python files. The sibling original model matches the current artifact hash. The live remote still has only `main`. A reproducible tracked-content audit (`npm run audit:training`) now records all 14 names in order, artifact hashes, dataset columns/row count and unresolved formula status in `training-audit.json`; CI checks it without relying on sibling files or full Git history.

The supplied CSV does not include original strings and source contexts paired with those vectors. Names and numeric values alone do not uniquely specify formulas, denominators, encodings, string lengths, smoothing, clipping, boolean context rules, or hint vocabularies. Guessing common definitions would not establish compatibility with this fitted forest.

## Current application behavior

The original Random Forest remains available **only in the numerical model lab**. Its pickle, original Python app, feature validator and canonical 200-tree JSON export are unchanged. Source discovery is a separately versioned local rules engine. It does **not** create 14 guessed inputs or invoke the forest. Source findings carry `modelProbability: null`, a visible explanation and `modelAppliedToSource: false` in reports.

Source rules extract candidate occurrences, source locations and categories for review. They are not presented as the original training formulas. Static severity describes rule priority, not a calibrated likelihood that a credential is live. No provider or database is contacted.

## Recovery path before using the original model on source

1. Obtain the original candidate-preparation script or earlier notebook revision that produced `PushGuard_features.csv`, including dependencies, tokenization, encodings, hint lists, source-context construction and deduplication/grouping logic. The notebook's upstream dataset provenance note is not an extractor implementation.
2. Obtain authorized synthetic fixtures pairing **raw strings and complete source contexts** with expected 14-value vectors, labels and groups. Include empty strings, Unicode, quoting, assignments, placeholder rules, fractions and context edges. Do not use real production secrets.
3. Reimplement that exact contract in a versioned module. Compare Python and JavaScript vectors **before** comparing predictions. Establish tolerances from the documented original numeric operations, not by tuning formulas to the forest's decisions. Preserve input order.
4. Match all available paired original examples, then test independent authorized source files. Measure candidate discovery recall separately from candidate classification. A numerically compatible extractor does not prove useful repository-scanning performance.
5. Enable source-to-Random-Forest inference only after the contract and end-to-end evaluation are reviewed. Keep a regression test that rejects an unknown schema/extractor version.

## Proposed retraining strategy if exact recovery is impossible

This is a strategy for review, **not training performed by this implementation**. It requires explicit approval and creates a separate model version; it never overwrites the existing artifact.

The separate 16-input contract, executable preprocessing and default-disabled training notebook are now prepared: see [SOURCE_V2_PIPELINE.md](SOURCE_V2_PIPELINE.md). These deliberately different inputs cannot be mistaken for a compatible legacy extractor. No new feature is supplied to the existing model and no new model has been trained. The strategy below remains subject to data review and training approval.

1. **Define a new contract first.** Select a documented candidate-discovery process and a versioned feature specification with explicit formulas, types, ranges, missing-value handling, context rules and test fixtures. A new contract must not claim to be the original 14-feature extractor. Retain the legacy model and manual interface independently.
2. **Build an approved source-level corpus.** Use fabricated credentials and authorized code with labelled files, exact spans, categories and benign look-alikes across Python, JS, TS, Java, C++, JSON, YAML and ENV. Include runtime configuration, documentation examples, public identifiers, minified/generated files and split/encoded values. Record provenance and publishing rights. Do not collect or validate live secrets.
3. **Split before tuning.** Group by repository/project, template family and repeated candidate value, deduplicate across splits, and reserve an untouched source-level holdout. Avoid selecting a model or threshold using that holdout. Keep adversarial/parser edge fixtures separate from the statistical evaluation.
4. **Evaluate the full pipeline.** Report file/span-level TP, FP, FN, precision, recall, F1, false positives per file or thousand lines, per-language/category results, scan completeness under limits and browser latency/memory. Separately measure extractor coverage and classifier performance on candidates that discovery found. Compare against the current rule baseline on the same holdout. Record uncertainty and errors; do not reuse the notebook's candidate accuracy as source-scanner accuracy.
5. **Validate probabilities before exposing them as confidence.** If probabilities will guide users, evaluate calibration on a separate validation partition, use an established calibration method if justified, and recheck calibration/performance on the untouched holdout. Document the target population and operational decision threshold. Ranking scores and static severities must not be labelled probabilities.
6. **Release alongside the legacy model.** Save the approved new model under a distinct name/version with its exact extractor, dependencies, training configuration, grouped-split manifest, evaluation and export metadata. Export all estimator parameters for local inference and verify feature vectors, tree leaves, probabilities and decisions against Python, including split boundaries. Keep the original model hash and UI unchanged, and require review before enabling the new integration.

Until either recovery or an approved new model passes this process, source-code Random Forest probabilities remain unavailable. This prevents a polished UI from implying unsupported model capability.

The preprocessing/split safeguards follow scikit-learn's [guidance on inconsistent preprocessing and data leakage](https://scikit-learn.org/1.6/common_pitfalls.html). The proposed probability review follows its [calibration guidance](https://scikit-learn.org/1.6/modules/calibration.html); no calibration or retraining was performed here.
