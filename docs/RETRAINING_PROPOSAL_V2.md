# Proposal for approval: separately versioned source model

**Status: proposed, not approved, not implemented or trained.** This does not recover the original formulas and must never be used to supply inputs to `pushguard_model.pkl`. The existing 14-input, 200-tree model and manual lab remain unchanged.

## Preferred route

Recover the original dataset-preparation code or earlier Colab revision and paired synthetic string/context-to-vector fixtures. Verify all 14 feature definitions and their exact order in both Python and JavaScript before applying the current forest to code. Neither the original ZIP nor the available notebook, numeric dataset, validator, model bundle or Git history supplies that contract. Current content evidence is in `training-audit.json`.

## Alternative reproducible v2 contract

If exact recovery remains impossible and this proposal is approved, create **a new 16-input schema** named `pushguard-source-v2`. Using a different feature count and names prevents accidental compatibility with the legacy 14-input model. These are proposed definitions for a future model, not claims about legacy training.

### Canonical representation and candidate context

- Decode authorized UTF-8 text strictly, normalize CRLF/CR to LF, and preserve source positions. Never execute source code or contact providers.
- Candidate values are the exact raw source slices inside literal delimiters, bare configuration scalars, credential-context numeric literals, URI user-info expressions or complete PEM marker pairs. Do not silently decode escapes or join expressions; represent unresolved assembly as unsupported until explicitly specified.
- Use versioned, reviewed language tokenizers for all eight supported language families. Candidate discovery should enumerate literals/config scalars, not just positive rule matches, so the classifier sees benign look-alikes. Freeze tokenizer versions and all candidate-discovery fixtures before training.
- Record assignment/comparison kind, associated identifier and up to two surrounding physical lines on each side for authorized annotation and lexical context. Cap context at 4,096 Unicode code points, taking the nearest 2,048 before and after the candidate. Do not export raw values or context in runtime reports.
- Let `V` be the candidate's Unicode code points, `L = len(V)`, `D = max(1, L)`. Fractions below are zero for an empty value. Python and JavaScript must use code points consistently, not mixed byte/UTF-16 lengths.

| Ordered proposed feature | Definition |
| --- | --- |
| `v2_log_codepoint_length` | `log1p(L)` in float64. |
| `v2_distinct_codepoint_fraction` | Number of distinct code points in `V` divided by `D`. |
| `v2_ascii_digit_fraction` | Count of ASCII `0` through `9` divided by `D`. |
| `v2_ascii_upper_fraction` | Count of ASCII `A` through `Z` divided by `D`. |
| `v2_ascii_lower_fraction` | Count of ASCII `a` through `z` divided by `D`. |
| `v2_ascii_symbol_fraction` | Count in printable ASCII U+0021–U+007E excluding ASCII letters/digits, divided by `D`. |
| `v2_horizontal_space_fraction` | Count of U+0020 and U+0009 divided by `D`. |
| `v2_non_ascii_fraction` | Count of code points above U+007F divided by `D`. |
| `v2_longest_run_fraction` | Length of the longest consecutive run of an identical code point divided by `D`. |
| `v2_contains_line_feed` | 1 iff the raw candidate contains LF; otherwise 0. |
| `v2_credential_assignment` | 1 iff the reviewed tokenizer associates this literal with a sensitive identifier in an assignment/default/configuration field. |
| `v2_credential_comparison` | 1 iff the reviewed tokenizer associates it with a sensitive identifier in an equality/inequality or approved equality-method expression. |
| `v2_provider_format` | 1 iff a frozen, versioned provider-format registry matches the entire candidate. |
| `v2_database_userinfo` | 1 iff a frozen supported URI grammar contains nonempty username/password authority. |
| `v2_complete_private_marker` | 1 iff a complete approved private-key marker pair is present. This is not key validation. |
| `v2_runtime_reference` | 1 iff a reviewed runtime-reference grammar identifies environment/secret-manager/template substitution. |

The last six features require **reviewed lexical definitions**, not informal names. Before any training, freeze the current explicit credential-identifier suffixes, ignored UI-metadata suffixes, approved comparison methods, provider regexes, URI schemes and reference patterns into a versioned machine-readable registry. Add independent Python/JavaScript vector fixtures, including normalization, Unicode and boundary cases. Approval of the overall proposal is not evidence that these implementations already exist.

## Data, splitting and training

1. Use fabricated credentials and authorized code with real values replaced locally. Label exact spans, categories, source files and benign look-alikes. Record project/template/value-family groups and data rights. Do not collect, test or train on live credentials.
2. Freeze a corpus manifest and seed 42 before tuning. Deduplicate repeated values and near-identical templates across groups. Split by project/template group, approximately 60% training, 15% model selection, 10% probability calibration and 15% untouched final source-level holdout. Record exact group membership; never split candidate rows from the same source family across partitions.
3. Compare the current rule baseline against a separate CPU-trained Random Forest, initially 200 trees with seed 42 and at most two jobs. Select hyperparameters on grouped training/model-selection partitions only. Do not overwrite or refit the legacy estimator.
4. If exposing probabilities, assess reliability/calibration on the reserved calibration partition using an established scikit-learn calibration method only if justified. Verify the full calibrated export in JavaScript; do not assume averaging raw trees reproduces a calibrated ensemble.
5. Evaluate once on the untouched source holdout. Report exact-span/category and file-level TP, FP, FN, precision, recall and F1, false positives per file/KLOC, per-language/category results, coverage/truncation, and browser runtime/memory. Publish both errors and uncertainty. The current hand-authored challenge set is an engineering regression set, not this future holdout.
6. Agree on acceptance criteria and a false-positive budget before looking at final results. No metric threshold is claimed to have been achieved by this proposal.

## Release and preservation

Release a separate `pushguard_source_v2` model, extractor, schema, dependency lock, group/split manifest, seeds, evaluation and exporter. Verify Python/JavaScript feature vectors, per-tree leaves and probabilities on independent examples and split boundaries before enabling it. The source UI must distinguish rule findings, v2 model results and unsupported candidates. Keep the original pickle, all 200 original trees, original training files and manual lab intact.

Runtime inference stays local inside the existing static bundle/worker. No paid APIs, external inference, GPU or source uploads are required. Training and model activation require explicit user approval; neither has occurred.
