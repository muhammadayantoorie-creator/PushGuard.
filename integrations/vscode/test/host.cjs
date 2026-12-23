const assert = require('node:assert/strict');
const vscode = require('vscode');

async function waitFor(check, description) {
  const stop = Date.now() + 12000;
  while (Date.now() < stop) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(description);
}

async function run() {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  assert.ok(root && root.scheme === 'file', 'Use an isolated local fixture folder.');
  const extension = vscode.extensions.getExtension('pushguard-local.pushguard-local');
  assert.ok(extension, 'Development extension should be loaded.');
  await extension.activate();
  const file = vscode.Uri.joinPath(root, 'synthetic.py');
  const workspaceFile = vscode.Uri.joinPath(root, 'workspace.py');
  const fixture = 'SyntheticOnlyVsCode!748';
  await vscode.workspace.fs.writeFile(file, Buffer.from(`password = "${fixture}"\n`));
  await vscode.workspace.fs.writeFile(workspaceFile,
    Buffer.from('p = "AnotherFabricatedTest!987"\nq = p\nlogin("demo", q)\n'));
  const document = await vscode.workspace.openTextDocument(file);
  const editor = await vscode.window.showTextDocument(document);
  const diagnostics = uri => vscode.languages.getDiagnostics(uri).filter(item => item.source === 'PushGuard');

  await vscode.commands.executeCommand('pushguard.scanFile');
  await waitFor(() => diagnostics(file).length === 1, 'Current file should have one Problems diagnostic.');
  const [first] = diagnostics(file);
  assert.equal(first.severity, vscode.DiagnosticSeverity.Error);
  assert.equal(first.range.start.line, 0);
  assert.equal(first.range.start.character, 12);
  assert.equal(first.range.end.character - first.range.start.character, 1);
  assert.ok(!first.message.includes(fixture));
  assert.match(first.message, /protected runtime/);

  await vscode.commands.executeCommand('pushguard.scanWorkspace');
  await waitFor(() => diagnostics(workspaceFile).length === 1, 'Workspace scan should report the second file.');
  const [alias] = diagnostics(workspaceFile);
  assert.equal(alias.severity, vscode.DiagnosticSeverity.Warning);
  assert.equal(alias.code, 'python-password-alias');
  assert.equal(alias.range.start.line, 0);
  assert.ok(!alias.message.includes('AnotherFabricatedTest!987'));

  const config = vscode.workspace.getConfiguration('pushguard');
  await config.update('scanOnSave', true, vscode.ConfigurationTarget.Workspace);
  try {
    await editor.edit(edit => edit.replace(new vscode.Range(0, 0, 0, document.lineAt(0).text.length), 'name = "benign"'));
    await document.save();
    await waitFor(() => diagnostics(file).length === 0, 'Editing should clear stale diagnostics.');
    await editor.edit(edit => edit.replace(new vscode.Range(0, 0, 0, document.lineAt(0).text.length),
      'password = "SyntheticSaveCase!927"'));
    await document.save();
    await waitFor(() => diagnostics(file).length === 1, 'On-save scanning should restore a masked diagnostic.');
    await config.update('minimumSeverity', 'Critical', vscode.ConfigurationTarget.Workspace);
    await vscode.commands.executeCommand('pushguard.scanFile');
    await waitFor(() => diagnostics(file).length === 0, 'Severity filtering should clear High diagnostics.');
  } finally {
    await config.update('scanOnSave', undefined, vscode.ConfigurationTarget.Workspace);
    await config.update('minimumSeverity', undefined, vscode.ConfigurationTarget.Workspace);
  }
  await vscode.commands.executeCommand('workbench.actions.view.problems');
  console.log('PushGuard VS Code host checks passed: editor, Problems diagnostics, scan file/workspace, save, and severity settings.');
}

module.exports = { run };
