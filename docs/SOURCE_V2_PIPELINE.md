# Source-v2 preparation and training contract

Status: the approved source-v2 prototype is active. See the [activation report](SOURCE_V2_ACTIVATION_REPORT.md). The existing 14-input, 200-tree Random Forest remains untouched. This contract intentionally has 16 differently named inputs and cannot supply compatible inputs to that baseline.

## Why the old probability is unavailable

The original notebook contains an embedded 3,930-row numeric dataset and classifier evaluation, but no source strings, surrounding context or feature-construction functions. Deployment `features.py` validates numeric inputs; it does not extract them. The pickle includes weights, ordered feature names and the scikit-learn version, not an extractor. Available Git history and the original deployment ZIP add no missing definitions. See `training-audit.json` and `FEATURE_EXTRACTION_AND_VALIDATION.md` for the recovery audit. Feature names and tree thresholds cannot uniquely recover preprocessing semantics.

## One executable definition for training and inference

`contracts/source-v2.json` freezes the feature order, formulas, lexical registries and limits. `src/source-v2.js` is the canonical extractor. Python calls that exact implementation through local Node stdin/stdout, not a separate approximation. The static builder embeds it in the browser's existing Blob worker. No source is sent to a service. A digest covering the contract and extractor binds future exported weights to this implementation; changing either requires a separately versioned/reviewed model. Digest checks detect drift, not model provenance/authenticity.

Input is UTF-8 text; uploads are decoded strictly. Normalize CRLF/CR to LF. Values are exact raw source slices without quote delimiters, unescaping, execution, concatenation or decoding. Positions are UTF-16 code-unit offsets in normalized source. Statistics count Unicode code points. Let L be the code-point count and D=max(1,L).

| Ordered feature | Formula |
| --- | --- |
| v2_log_codepoint_length | log1p(L) |
| v2_distinct_codepoint_fraction | distinct code points / D |
| v2_ascii_digit_fraction | ASCII 0..9 count / D |
| v2_ascii_upper_fraction | ASCII A..Z count / D |
| v2_ascii_lower_fraction | ASCII a..z count / D |
| v2_ascii_symbol_fraction | printable ASCII U+0021..007E excluding letters/digits / D |
| v2_horizontal_space_fraction | space or tab count / D |
| v2_non_ascii_fraction | code points above U+007F / D |
| v2_longest_run_fraction | longest consecutive identical-code-point run / D |
| v2_contains_line_feed | raw slice contains LF |
| v2_credential_assignment | frozen sensitive identifier and supported lexical assignment/config syntax |
| v2_credential_comparison | sensitive identifier and supported equality/inequality/method syntax |
| v2_provider_format | entire value matches a frozen provider pattern |
| v2_database_userinfo | supported URI scheme with nonempty username:password authority |
| v2_complete_private_marker | matched complete private-key marker pair; not cryptographic validation |
| v2_runtime_reference | frozen runtime-reference pattern or supported context call |

All six flags are numeric 0/1. The JSON registry and executable JS, rather than informal feature names, define exact matching. Context takes the nearest two physical lines plus the current partial line on each side, capped at 2,048 UTF-16 units per side. It is never exported in reports.

Candidate discovery enumerates raw quoted/backtick/triple-quoted literals (including comments), bare ENV/YAML scalars, sensitive numeric fields, provider formats, authorization values, database URIs and PEM markers. Quoted configuration keys are excluded. Overlap priority is PEM, database, authorization, provider, bare/numeric, literal. Discovery is a bounded lexical implementation across the eight UI language families, **not eight complete language parsers**. Escaped/assembled/obfuscated strings, complex declarations, YAML block scalars, ambiguous quotes and unsupported syntax can be missed or interpreted incorrectly. Do not claim full semantic coverage. Maximum candidate length is 65,536 UTF-16 units; maximum candidates per file is 2,000; truncation is reported and blocks training. Existing source/file-size limits also apply.

## Dataset requirements

Use a local JSONL corpus: one complete, authorized source file per line. `data/examples/source-v2.jsonl` provides eight fabricated schema examples covering the UI languages. They contain 16 candidate rows and eight annotated positives; they are explicitly **not approved training data** and do not establish accuracy. Keep real datasets under ignored `data/private/`, outside the deployment allowlist.

Each record requires:

- `schema: "pushguard-source-dataset-v2"`, unique nonempty `id`, `filename`, `source`, and preferably `language` matching the UI language names.
- `group_id` for the originating project and `template_family` for related generated or copied examples. Group near-duplicates manually before splitting.
- `annotation_complete: true`: a reviewer has annotated **every credential occurrence**; unannotated extracted candidates become negatives. Incomplete labels would teach false negatives.
- `annotations`: positive spans `{start,end,label:1,category}`. End is exclusive; offsets use UTF-16 units after LF normalization, exclude literal quotes, and cannot split a surrogate pair or overlap. Categories: API key, Password, Authentication token, Database credential, Private key. Annotate complete URI/PEM candidates as enumerated. Missed/mismatched discovery spans are reported and block training instead of silently becoming negatives.
- `provenance`: `kind` is `synthetic` or `authorized_sanitized`, `rights` documents authorization, and `approved_for_training:true` is required independently of the run-level approval.

Include authorized, locally sanitized source and fabricated credentials; benign identifiers, labels, placeholders, runtime secret references, public identifiers and high-entropy nonsecrets; weak passwords; every supported language/category; Unicode, multiline, comments and challenging syntax. Review exact annotations and discovery errors. No live credential validation is needed. Dataset size must support useful per-language/category holdouts and uncertainty estimates; the eight-group code minimum is only a structural check, not a statistically sufficient dataset recommendation.

Project groups, template families and exact repeated extracted values are joined into leakage components before splitting. This is conservative: common repeated benign values may join many projects and prevent a valid split. Review this rather than splitting related rows to force a result. Near-duplicates are not automatically detected. The fixed seed-42 split is approximately 60% train, 15% validation, 10% reserved calibration, 15% test; every partition needs both candidate classes and at least eight independent components overall. Freeze the split and acceptance criteria before evaluating. Keep an additional independent project-held-out corpus for final deployment decisions.

## Notebook and approval gates

Open `PushGuard_Source_V2_Training.ipynb` locally using Python 3.11, existing pinned requirements (scikit-learn 1.6.1), and Node 24. Jupyter is an optional local notebook editor, not a Space dependency. Default execution validates the schema fixture, prepares features and plans a split; `APPROVE_NEW_MODEL_TRAINING=False` skips fitting and artifact writes.

Only after explicit owner approval and an approved dataset should the notebook flag be changed. The guarded function creates a **new** CPU Random Forest with 200 trees, seed 42, two jobs and balanced class weights. It cannot write outside `artifacts/source-v2/` and refuses a nonempty destination. Baseline paths are forbidden. Outputs are a separate pickle, JSON trees, exact split/data-digest/parameter manifest and evaluation report. Do not commit raw datasets or sensitive artifacts.

Candidate precision/recall/F1/TP/FP/FN/TN are separate from end-to-end rule/model-union occurrence precision/recall/F1/TP/FP/FN. End-to-end matching currently uses exact occurrence start location, independent of category; it is not an exact-span/category or file-level metric. Truncation is reported. Further per-language/category, exact-span, file-level, false-positive-budget and uncertainty analyses are needed for release acceptance. See the activation report for the scope of the supplied evaluation. The calibration partition is reserved and unused; raw forest probabilities must be labelled **uncalibrated**. No calibrated export is implemented.

After approved training, Python/JS probabilities and classes are compared on actual vectors and adjacent float32 tree-root probes before export is marked ready. The supplied archive includes training-side parity reports. The repository also compares the deployed JSON forest with an independent Python traversal.

## Separate activation and free static hosting

After evaluation review and separate activation approval:

```powershell
python -m source_v2.activation artifacts/source-v2/review-run/model.json --approve-activation
npm run build
npm test
python -m unittest discover -s tests -v
npm run test:browser
```

Activation validates the artifact's schema, extractor digest, approval metadata, tree shape and probability distributions. It stages only `model/source-v2.json`; it refuses to overwrite an existing staged model. Flags are software guardrails, not a substitute for owner review. The builder embeds a compatible staged model in the same static worker. No runtime model fetch, import, Python server, GPU, external API or paid service is required. The six-file Hugging Face Static deployment allowlist and automatic sync remain intact; CI adds preparation tests and never trains.

The active model scores compatible candidates, attaches scores to exact rule-span matches and can add distinct model-only findings. Reports expose `sourcePreprocessing` counts and status. Rule findings are retained even if the model predicts benign. Values stay masked; no source/context/feature vectors are returned from the browser worker. Unsupported rule spans keep an explicit unavailable reason. Manual baseline inference remains unchanged.
