# PushGuard platform guide

## Browser

Use **Source scanner** to paste code, load individual files or choose a folder, or try synthetic demos. The editor highlights common lexical forms in local pasted text up to 60,000 characters. Larger input stays editable as plain text. Select **Scan code**, watch file progress, or cancel the worker. Choose a severity in the findings chart to filter the list. Expand **Evidence & recommendation** for an explanation and a generic runtime-configuration example. Never put a server credential in browser JavaScript or client-side environment variables.

Use **Dark mode** to switch palettes for the current session. **Model lab** still accepts the original 14 ordered values. Source-v2 uses its unchanged 16-feature contract. JSON, CSV, HTML and SARIF reports are masked. To make a PDF, open the downloaded HTML report and choose **Print → Save as PDF**. Report filenames and relative paths can contain sensitive metadata, so review them before sharing.

## Local CLI and GitHub

Use Node 24. ZIP intake requires Python 3.11 or newer with its standard library. These commands run from a trusted PushGuard checkout. Browser scanning and local-directory scanning require no network access.

```text
node scripts/pushguard.mjs --help
node scripts/pushguard.mjs /path/to/your/project --exclude '**/fixtures/**' --format sarif > pushguard.sarif
node scripts/pushguard.mjs repository.zip --format html > report.html
node scripts/pushguard.mjs https://github.com/OWNER/REPO --format json > report.json
node scripts/pushguard.mjs /path/to/checkout --staged --fail-on high
node scripts/pushguard.mjs /path/to/checkout --base FULL_BASE_COMMIT_SHA --format sarif
```

The explicit HTTPS command downloads only a public default-branch snapshot from GitHub's archive host, then scans it locally. It sends no token, follows no redirects and stops when access fails. For authorized private code, scan a clone you already have. The browser accepts files and directories. ZIP and URL intake use the separate CLI. Repositories are snapshots, with no Git history, submodule inspection, or branch enumeration.

Options include repeatable glob exclusions, maximum files and total MiB, and an explicit Python executable for ZIPs. Directory scans skip links and common dependency directories. ZIP scanning reads entries without extracting them and rejects unsafe paths, duplicate paths, symlinks, encryption and oversized inputs. The single-entry limit is 1 MiB. Archives with large vendored data may need to be reduced before scanning. Results are bounded per file and batch. Policy exit codes are **0** for no blocking finding, **1** for a policy violation, and **2** for an incomplete or failed scan. Read the masked report when a scan is partial.

### Pre-commit

Install Git and Node 24 on Windows, Linux or macOS. From your target repository, locate the Git hook directory with `git rev-parse --git-path hooks` or inspect your configured `core.hooksPath`. Copy `integrations/git/pre-commit` into that directory as `pre-commit`, preserving any existing hook by chaining it manually. With Git Bash on Windows or a POSIX shell on Linux/macOS, use `chmod +x PATH_TO_HOOK` and set `PUSHGUARD_HOME` to the absolute path of your trusted PushGuard checkout. Add that variable to your normal terminal environment so Git can inherit it. Test with `node PATH_TO_PUSHGUARD/scripts/pushguard.mjs --staged`.

The scanner reads staged blobs from Git's index, including partially staged files. It reviews each entire staged file. The default policy blocks High/Critical. Set `PUSHGUARD_POLICY` to an absolute JSON file if your team has reviewed exceptions. Example:

```json
{
  "failOn": "high",
  "exceptions": [
    {"file": "fixtures/example.py", "line": 10, "rule": "credential-assignment",
     "reason": "Reviewed synthetic fixture", "expires": "2027-01-01"}
  ]
}
```

Exceptions are exact file/line/rule matches and findings stay visible in reports. Keep the policy in a trusted location. Git hooks are a local convenience. Configure the separate GitHub PR job as a required check if your policy needs server-side enforcement. Its repository-specific exclusions cover deliberately synthetic test assets and generated bundle files.

## VS Code

Build the installable package with `python scripts/build_vscode_package.py` or install the supplied local VSIX. See [extension instructions](../integrations/vscode/README.md). Commands provide current-file and workspace scans. Settings control on-save scanning, exclusions, severity and file count. Source runs inside a local worker, and findings appear in Problems. Official installation guidance is available in the [VS Code VSIX documentation](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix).

## Architecture and deployment

```mermaid
flowchart LR
  B[Browser files or editor] --> W[Local browser worker]
  C[CLI, Git index, archive or VS Code] --> S[Shared scanner]
  W --> S
  S --> R[Credential rules]
  S --> E[Canonical 16-feature extractor]
  E --> M[Source-v2 Random Forest]
  R --> H[Masked hybrid findings]
  M --> H
  H --> D[Dashboard, Problems and reports]
  O[Manual 14-feature model lab] --> P[Original Random Forest]
```

Run `npm ci --ignore-scripts`, install the pinned Python requirements, run `npm run build`, then run `npm test`, Python unittest discovery, and `npm run test:browser`. On Windows run `npm.cmd` if PowerShell blocks `npm.ps1`. Set `PUSHGUARD_TEST_PYTHON` to your Python executable for the ZIP integration tests. Keep the generated bundle in sync with source. Deployment uses the existing six-file Static Space allowlist. GitHub Actions retains read-only checks and uses the existing `HF_SPACE_ID` variable and `HF_TOKEN` deployment secret for approved pushes to main.

## Model and data limits

Each forest has 200 trained trees. The source model produces raw, uncalibrated scores and only scores compatible candidates. Rule-only findings may use newer patterns without changing either forest. Scanner support is lexical across Python, JS/TS, Java, C/C++, C#, PHP, Go, Rust, Ruby, shell, JSON, YAML, TOML, XML, ENV and key/value configuration. XML support covers simple literal elements. Complex language constructs, escaping, concatenation, interpolation, generated code, encrypted values and absent candidate spans can be missed. Findings do not establish whether a credential is live.

The original notebook used numeric columns with missing original preprocessing. Its model is the manual baseline. The Source-v2 model came from a separately supplied export and is enabled for prototype use. The bundled schema examples are fabricated and marked unapproved for training. See the [source-v2 contract and dataset requirements](SOURCE_V2_PIPELINE.md) and [activation report](SOURCE_V2_ACTIVATION_REPORT.md). Use the existing guarded notebook for optional future training after approval.

For reviewed independent evaluation, use `python -m source_v2.evaluate HOLDOUT.jsonl --training-data ORIGINAL_TRAINING.jsonl --training-manifest split-manifest.json`. It requires explicit evaluation provenance and the complete matching original training dataset and manifest, checks IDs, projects, templates, exact sources and repeated candidate values, then emits candidate metrics and end-to-end results. Review near-duplicate and label leakage separately. The private inputs and outputs belong under ignored paths or outside the checkout.
