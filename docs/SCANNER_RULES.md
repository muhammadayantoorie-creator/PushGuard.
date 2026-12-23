# Browser source-scanner contract

The engine is `rules-1.2.0`. It identifies potential credential exposures. The scoped Python alias heuristic and its safety bounds are described in the [release preparation report](RELEASE_PREPARATION.md).

## Supported inputs

Paste authorized text or select UTF-8 files from eight language families: Python, JavaScript (including JSX/MJS/CJS), TypeScript (including TSX), Java, C++ (including common headers), JSON, YAML and ENV (including `.env.local` and `.env.production`). PEM and `.key` text files are also accepted for private-key marker checks. Syntax-aware literal handling is deliberately limited; rules are lexical and do not build complete language ASTs. Comments are inspected because secrets can appear in comments. Code is never executed or imported.

Limits are 20 files, 1 MiB per file, 5 MiB combined, 500 reported findings per file and 1,000 per scan. Binary/NUL and invalid UTF-8 uploads are rejected. Limit truncation is visible in the interface and reports. Sources are processed in a Blob worker, with cancellation and stale-result invalidation when input changes.

## Rule families

| Family | Discovery behavior | Caveat |
| --- | --- | --- |
| Provider formats | Recognizes AWS access-key identifiers; GitHub, GitLab, Slack and npm tokens; Stripe, Google and `sk-` key formats. | Matching a format does not prove issuance or validity. An AWS identifier alone is not the secret access key. |
| Authorization | Looks for literal Bearer/Basic values and JWT-like three-part strings. | Does not decode, authenticate, validate signatures or contact a provider. |
| Credential context | Extracts quoted/numeric password literals in assignments, bracket properties, equality/inequality and approved equality-method expressions, plus bare ENV/YAML values and database connection-string passwords. Supports common Python/TS annotations and whitespace/parenthesized literals. | Requires recognized names. API/token assignment candidates need at least 12 characters; password candidates may be shorter. This is a rule threshold, not a recovered model formula. |
| Database URI | Detects supported connection schemes with a username/password authority. | Does not connect, decode all escaping variants or determine access privileges. |
| Private-key markers | Recognizes complete private-key PEM marker pairs with a nontrivial body. | Does not parse cryptographic material, decrypt keys, verify key validity or detect every truncated/encoded form. |

Explicit redaction/placeholder markers and runtime references (`os.getenv`, `process.env`, `${...}`, `!Ref`, etc.) are excluded. Weak words such as `password`, `secret`, `test` and `changeme` are now flagged when hardcoded in password context rather than silently suppressed. UI-metadata suffixes such as `password_label`, `passwordHint` and `passwordPolicy` are excluded as non-credential fields. This is a lexical tradeoff, not semantic proof. Recognizable-format matches take priority over overlapping generic findings. Repeated occurrences on different lines are retained. Concatenated literals are not resolved; partial components are not reported as complete credentials.

Locations are one-based lines and UTF-16 code-unit columns after CRLF/CR normalization. Multiline findings include an end line. A file is scanned as text regardless of which supported language originally produced it; this is not a guarantee of grammar-complete parsing.

Findings additionally carry safe `sourceContext` metadata (rule syntax kind and a nearby line range), not raw source context and not the original model's `quoted`/`assignment` feature values. No verified 14-value vector is created.

## Output, masking and recommendations

All matched values are completely masked in findings and downloaded reports; no raw prefix/suffix, source excerpt or credential fingerprint is exported. Private-key blocks use `[PRIVATE KEY REDACTED]`; other findings use `[REDACTED]`. File names are preserved as requested and must be treated as sensitive metadata by the report owner. The pasted editor and uploaded files are the user's input, not sanitized copies; they remain local. The synthetic demo preview intentionally shows only fabricated values.

Static Critical/High/Medium severity is a review priority, not a probability or proof of exposure. `modelProbability` is always null for source findings. Recommendations are fixed, category-specific advice about rotation/revocation, protected runtime configuration and reviewing historical exposure. No remediation commands are executed.

JSON/CSV reports contain whitelisted file metadata, counts, masked findings, recommendations and limitations, never source contents. CSV cells are quoted and formula-like user-controlled file names receive a protective prefix. DOM rendering uses text nodes, not HTML interpolation.

## Locality and remaining limits

The deployed script embeds the scanner, local worker source, demos and the unchanged Random Forest. Worker creation uses a local Blob; it does not request a worker module or upload source code. The CSP sets `connect-src 'none'` and `worker-src blob:`. No analytics, browser storage, source persistence, provider API, backend, payment, GPU or external inference service is used. Report downloads are explicit user actions. Clear removes interface state and terminates the worker; JavaScript does not guarantee physical memory erasure. The hosting platform still serves the initial page/assets and controls access to private Spaces.

Known misses include unknown credential formats, nonstandard identifiers, concatenated or dynamically built strings, encoded/obfuscated values, incomplete PEM blocks and language/parser edge cases. Known false positives include non-operational fixtures, examples, inactive values and values with credential-like names but no actual sensitivity. An empty scan is not evidence that a repository is safe.

The original extractor is absent. See [recovery and validated replacement strategy](FEATURE_EXTRACTION_AND_VALIDATION.md). Synthetic source-scanner results are tracked separately in [scanner-evaluation.json](scanner-evaluation.json). They are regression evidence, not real-world accuracy.

Credential lifecycle recommendations are consistent with the [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html). A rule match still requires human review; the app does not determine whether a value is operational or perform remediation.
