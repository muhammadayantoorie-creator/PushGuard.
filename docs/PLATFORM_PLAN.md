# PushGuard platform audit and implementation plan

Starting point: `6f3c599`. The static browser application already has a restrictive CSP, a disposable local worker, masked JSON/CSV reports, a responsive dashboard, and a separate manual lab. The Python app is a legacy reference. The static builder validates the 16-feature source-v2 contract and packages both 200-tree forests. The original 14-feature extractor was never recovered. Neither forest needs editing or fitting for this work.

| Phase | Change | Verification |
| --- | --- | --- |
| 1. Audit | Map runtime, training, CI, privacy boundaries and available test data. Capture baseline performance with generated inputs. | Compare model hashes and record gaps. |
| 2. Browser | Keep the pistachio design. Add local highlighting, theme control, real progress and severity filtering. | Browser tests at desktop and mobile widths, including offline use. |
| 3. Scanner | Extend file and rule coverage independently of the feature contract. Add safe replacement examples and masked report formats. | Provider/language fixtures, negative controls and report escaping. |
| 4. Local tooling | Share the existing scanner and model with a bounded directory/ZIP/staged-file CLI and configurable policy. | Temporary Git repository exercises index semantics, limits and exceptions. |
| 5. Integrations | Use local GitHub intake and a read-only PR check. Add a separately packaged VS Code adapter. | Check path restrictions, diagnostic masking and packaging. |
| 6. Evaluation | Use exact reviewed annotations and group-level holdout information. Run pinned comparator tools only with credential verification disabled. | Publish measured results with dataset scope, tool configuration and exclusions. |
| 7. Release prep | Document implementation and limits, rerun all suites and capture screenshots. | User reviews before commit, push or publish. |

The checkout contains synthetic schema fixtures and historical synthetic reports only. An independent authorized dataset and three comparison tool executables were absent at audit. Treat those as evaluation prerequisites. The browser keeps network access disabled. Repository acquisition belongs in separately invoked local tooling.

Security review priorities: untrusted filenames and source in HTML/SARIF, bounded archive parsing without extraction, symlinks and Git index paths, process argument isolation, reviewable exception policy, workflow trust boundaries, and gaps between exact Source-v2 spans and new rules. Performance measurements use identical generated dense and mixed workloads before/after. Keep the canonical extractor byte-for-byte intact.
