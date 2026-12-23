# PushGuard Local for VS Code

Install the packaged VSIX through **Extensions → Install from VSIX**, or run `code --install-extension PushGuard_Local.vsix`. Trust only workspaces you are authorized to scan.

- Run **PushGuard: Scan Current File** or **PushGuard: Scan Workspace** from the Command Palette. Findings appear inline and in **Problems** with their severity and remediation.
- Enable **PushGuard: Scan On Save** in Settings if desired. Configure minimum severity, workspace exclude glob and workspace file count there as well.
- Workspace scans are cancellable and limited to local, supported UTF-8 text documents. They can stop at the configured search limit before all supported files are visited.

The desktop extension uses a local Node worker and the bundled source-v2 JSON forest. It has no service account, telemetry, network inference or external model download. Diagnostics are masked and use one-character ranges instead of selecting detected values. It is designed for trusted local workspaces. Publishing is separate from packaging.
