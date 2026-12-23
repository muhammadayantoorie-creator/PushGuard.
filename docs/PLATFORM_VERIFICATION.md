# Platform implementation and verification

This report records the initial platform pass. The subsequent [final source evaluation](FINAL_SOURCE_EVALUATION.md) includes the updated scanner, tool comparisons, and desktop extension-host results.

## What is ready

- The static dashboard adds local lexical highlighting, a light/dark toggle, file progress, interactive severity counts, folder selection, and generic runtime-configuration examples. JSON/CSV remain available alongside masked HTML and SARIF. Print the HTML report to PDF if needed.
- The rule layer adds more file types, a Hugging Face token rule, Azure Storage connection-string context and basic XML elements. The canonical extractor and both models are byte-identical. Findings still distinguish rules, model-only predictions and combined results.
- The local CLI can scan files, directories, ZIPs, staged Git blobs and changed files in a commit comparison. It accepts an explicit public GitHub snapshot URL, plus configurable limits, exclusions and expiring reviewed exceptions. The Git pre-commit wrapper and read-only PR check use that CLI.
- The separate VS Code extension supports manual and on-save scans, Problems diagnostics, severity settings and cancellable workspace scans. The installable VSIX bundles the existing source model.
- Evaluation tools prepare independent-source model metrics and score normalized external-tool receipts without copying credential values into the comparison.

## Verification results

| Check | Local result |
| --- | --- |
| JavaScript | 90 passed, including provider/language examples, escaped HTML/SARIF, real staged-index behavior, expiry policy, and safe/unsafe ZIP cases |
| Python | 14 passed, including 616 Source-v2 parity vectors and 71,968 original-model parity vectors |
| Browser | Passed offline scanning, theme control, syntax highlighting, severity filtering, masked downloads in all four formats, mobile widths, cancellation, and original lab predictions |
| Build | Bundle check, original model export, dependency check, extractor audit and evaluation snapshot checks passed |
| VS Code | VSIX installed in an isolated Windows profile. Installed worker scored a synthetic password and returned only a masked value. Full interactive Problems, on-save and workspace command testing was not run. |
| Evaluation tools | Known-matrix arithmetic and rejection of unreviewed evaluation data passed. No independent corpus run occurred. |

The legacy Gradio test passed with its existing Windows asyncio cleanup warning. No live Hugging Face deployment or hosted PR workflow run was performed. The public GitHub downloader has no live-network test in this run. ZIP and local repository processing were tested without external connectivity. The VSIX was not published.

## Measured runtime

Windows, Node 24.15.0, existing local model, synthetic source only. Ten measured calls after two warmups per case, scanner compute time only, including structural model validation. Compare the same input using `node scripts/benchmark_runtime.mjs`. Before measurements used the same workload with the original hybrid scanner implementation at `6f3c599`.

| Workload | Candidates | Median before | Median after | p90 before | p90 after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense password assignments | 1,400 | 124.08 ms | 111.66 ms | 142.35 ms | 124.16 ms |
| Ten mixed files | 2,750 | 176.15 ms | 164.08 ms | 182.86 ms | 170.10 ms |

Indexed exact spans and file-scoped rule lookups reduce repeated searching. The dense case reached the existing 500-finding cap before and after. The mixed case returned 750 findings both times. These timings exclude page load, disk I/O, ZIP download and VS Code startup. Browser memory and network performance were not measured.

## Model and comparators

The existing 20 hand-authored challenge cases yielded the following exact occurrence counts. They are synthetic regression results, with uncertain overlap against original training, and must not be interpreted as external validation.

| Mode | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rules | 10 | 1 | 3 | 0.909 | 0.769 | 0.833 |
| Hybrid | 10 | 2 | 3 | 0.833 | 0.769 | 0.800 |

The hybrid added a false positive without improving recall on this fixture. The user-supplied evaluation archive is historical and synthetic. The original training corpus and an independent reviewed test set were not available. Independent ROC, calibration, per-language and feature-importance results therefore remain unavailable. See the [platform guide](PLATFORM_GUIDE.md) for how to run the evaluation.

Gitleaks, TruffleHog and detect-secrets were unavailable as installed executables, and no approved shared benchmark corpus was present. There are no comparative detection or speed results. To reproduce a comparison once available:

1. Freeze a reviewed dataset with a SHA-256 manifest, stable anonymized file IDs and one-based positive lines. Use identical files, exclusions and environment for every tool.
2. Record executable version, exact invocation and detector settings. Use filesystem scans with network disabled, never credential verification. Treat any external tool's native report as sensitive and normalize it locally before retention.
3. Produce one JSON receipt per completed run with `tool`, `version`, `configuration`, `corpus_sha256`, `completed: true`, `verification_disabled: true`, measured `elapsed_ms` and `findings: [{"file_id":"example","line":12}]`. Record capabilities from the pinned tools and configurations separately.
4. Score them with `python scripts/score_benchmark.py GOLD.json RECEIPT1.json RECEIPT2.json ...`. Gold needs `reviewed: true`, the same `corpus_sha256` and `findings` array. Compare at the same line granularity since comparator tools may omit columns.

## Files and release status

- Browser and rule changes: `index.html`, `src/scanner-ui.js`, `src/scanner.js`, `src/source-v2-hybrid.js`, `src/scan-reports.js`, `static/styles.css`, `static/scanner.css`, and the rebuilt bundle.
- Integrations: `scripts/pushguard.mjs`, `scripts/lib/local-engine.mjs`, `scripts/lib/zip_source.py`, `integrations/git/`, `integrations/vscode/`, `scripts/build_vscode_package.py`, and GitHub Actions.
- Measurement and tests: `source_v2/evaluate.py`, `scripts/score_benchmark.py`, `scripts/benchmark_runtime.mjs`, `tests/platform.test.mjs`, and the browser harness.
- Docs: platform plan, usage guide, security and privacy notes, and this report. Screenshots and VSIX are local review artifacts.

This is a stronger prototype for authorized development use. It is not qualified as a production enforcement gate without a representative independent evaluation, measured limits on target workloads and review of the host integrations. Keep the deterministic rules and reviewer judgment in the loop. No training, publication, commit, or push was performed.
