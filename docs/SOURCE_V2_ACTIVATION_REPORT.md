# Source-v2 prototype activation

PushGuard now runs the approved source-v2 Random Forest in the browser worker. It scores compatible source candidates, attaches probabilities to matching rule findings, and labels model-only findings separately. The interface and downloaded reports identify the probabilities as uncalibrated. Rule findings remain visible even when the model predicts benign or a compatible span is unavailable. Source values stay masked.

## Artifact verification

- Verified the five entries in the supplied ZIP against their ZIP checksums and recorded SHA-256 checksums locally.
- Verified the ordered 16 features, schema version, schema SHA-256, extractor SHA-256 and all 200 trees against the current contract. Extractor SHA-256 is `c3c365d11d772f7ea46f92e08424aaac1e807cecfaae886615c0037c5c697f56`.
- Activated the export via `source_v2.activation`. The source archive's JSON SHA-256 is `3e89df6ea9421929163657b39d9be6f7810d7597c8ffb1b373d12e7920948c32`. Activation stores a compact JSON serialization of the same model.
- Kept the imported PKL, training manifest, evaluation files and archive outside Git and the static deployment. The supplied PKL was fingerprinted and was not deserialized. The supplied parity report records 900 comparisons with zero probability error. Local tests independently compared the deployed JSON with a Python tree evaluator.
- Verified the original pickle checksum and its matching 200-tree export. The original 14-input model remains in the manual lab.

## Tests

| Check | Result |
| --- | --- |
| JavaScript | 86 tests passed |
| Python | 14 tests passed |
| Source-v2 JSON prediction parity | 616 vectors, including float32 root-boundary probes, with matching classes and zero observed probability error |
| Original model parity | 71,968 vectors and 786,400 per-tree leaf matches |
| Browser integration | Offline source scanning, synthetic passwords and benign source, uncalibrated scores, masked JSON and CSV, eight file types, responsive layout, and private-host asset regression passed |
| Build and dependencies | Generated bundle, model export, dependency check, legacy extractor audit and rule evaluation snapshots passed |

The hosted scanner serves the existing static allowlist. Both forests are embedded in the bundle, and source inference requires no runtime request or server. The local browser suite tests the static package and a private-host simulation. It does not measure live hosting availability.

The examples and supplied evaluation exercise synthetic data. They establish functional behavior on those inputs. Real-world performance and probability calibration remain unmeasured. This activation is for prototype use.
