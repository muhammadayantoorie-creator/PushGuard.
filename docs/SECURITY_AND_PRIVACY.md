# Security, privacy and contribution notes

Scan only repositories and files you are authorized to review. Source and credential values stay in the current browser tab, local CLI or trusted desktop VS Code worker. Browser requests use the existing restrictive CSP. The separately invoked public GitHub command downloads a repository snapshot. No component automatically verifies credentials with providers.

The scanner avoids source previews in results, sends masked worker results, and renders browser text with DOM text nodes. Downloads and Problems entries carry masked findings and location metadata. Reports can contain proprietary path names or file metadata. Avoid entering actual secrets as filenames or exception reasons. Theme state stays in memory.

The security review checked HTML escaping, spreadsheet formula prefix protection, SARIF relative paths, filename prototype handling, prevention of ZIP path traversal and symlink extraction, compressed/expanded limits, safe process arguments, Git index reads and deployment token boundaries. ZIP inspection never extracts entries to disk. Directory scans are bounded and skip symlinks. Scan a stable copy of an untrusted local checkout if another process can modify it concurrently. Git hooks and Actions do not make a compromised runner or untrusted build safe.

Report a suspected vulnerability privately to the repository owner through GitHub's private reporting facility if enabled, or through an agreed private channel. Include affected version, impact and a sanitized minimal example. Do not paste live credentials or private source into public issues.

For contributions, keep scanner behavior accompanied by a focused synthetic regression, keep source-v2 feature and model artifacts intact, and regenerate the static bundle. Add only sanitized fixtures with clear provenance. Before release, run the browser, Node and Python suites, model/export checks and the rule evaluation snapshots. Review the [platform plan](PLATFORM_PLAN.md) before expanding formats or runtime dependencies.
