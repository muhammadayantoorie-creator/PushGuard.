const vscode = require('vscode');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

function activate(context) {
  if (vscode.env.remoteName) return;
  const collection = vscode.languages.createDiagnosticCollection('PushGuard');
  const live = new Set();
  const sequence = new Map();
  const ranks = ['Low', 'Medium', 'High', 'Critical'];

  async function scan(document, worker) {
    const id = document.uri.toString();
    const ticket = Symbol();
    sequence.set(id, ticket);
    const version = document.version;
    try {
      const stat = document.uri.scheme === 'file' ? await vscode.workspace.fs.stat(document.uri) : null;
      if (stat && stat.size > 1048576) return false;
      if (document.uri.scheme !== 'file' && !document.isUntitled) return false;
      const content = document.getText();
      if (Buffer.byteLength(content, 'utf8') > 1048576 || content.includes('\0')) return false;
      const payload = { name: path.basename(document.fileName), content };
      const findings = await new Promise((resolve, reject) => {
        const fail = () => { worker.removeListener('message', respond); reject(new Error('PushGuard scan unavailable')); };
        const respond = result => {
          worker.removeListener('exit', fail);
          worker.removeListener('error', fail);
          if (result.ok) resolve(result.findings);
          else reject(new Error('PushGuard scan unavailable'));
        };
        worker.once('exit', fail);
        worker.once('error', fail);
        worker.once('message', respond);
        worker.postMessage(payload);
      });
      if (document.isClosed || sequence.get(id) !== ticket || version !== document.version) return false;
      const min = ranks.indexOf(vscode.workspace.getConfiguration('pushguard', document.uri).get('minimumSeverity', 'Medium'));
      const diagnostics = findings.filter(finding => ranks.indexOf(finding.severity) >= min).map(finding => {
        const start = document.validatePosition(new vscode.Position(finding.line - 1, finding.column - 1));
        const end = document.validatePosition(new vscode.Position(start.line, start.character + 1));
        const level = ranks.indexOf(finding.severity) >= 2 ? vscode.DiagnosticSeverity.Error
          : finding.severity === 'Medium' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
        const diagnostic = new vscode.Diagnostic(new vscode.Range(start, end),
          `${finding.severity} ${finding.category} (${finding.detectionMethod}). ${finding.recommendation}`, level);
        diagnostic.source = 'PushGuard';
        diagnostic.code = finding.ruleId;
        return diagnostic;
      });
      collection.set(document.uri, diagnostics);
      return true;
    } finally {
      if (sequence.get(id) === ticket) sequence.delete(id);
    }
  }
  async function withWorker(operation) {
    if (live.size >= 2) throw new Error('PushGuard is busy');
    const worker = new Worker(context.asAbsolutePath('worker.mjs'));
    live.add(worker);
    try { return await operation(worker); }
    finally { live.delete(worker); await worker.terminate(); }
  }
  const reportError = () => vscode.window.showWarningMessage('PushGuard could not complete this scan.');
  context.subscriptions.push(collection,
    { dispose: () => { for (const worker of live) void worker.terminate(); } },
    vscode.commands.registerCommand('pushguard.scanFile', async () => {
      const document = vscode.window.activeTextEditor?.document;
      if (!document) return;
      try {
        if (await withWorker(worker => scan(document, worker))) void vscode.window.showInformationMessage('PushGuard scan complete. See Problems for findings.');
      } catch { void reportError(); }
    }),
    vscode.commands.registerCommand('pushguard.scanWorkspace', () => vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification, title: 'PushGuard workspace scan', cancellable: true,
    }, async (progress, cancellation) => {
      const settings = vscode.workspace.getConfiguration('pushguard');
      const max = Math.min(1000, Math.max(1, settings.get('maxFiles', 200)));
      let count = 0;
      try {
        const { supportedSourceFile } = await import('./runtime/src/scanner.js');
        const paths = await vscode.workspace.findFiles('**/*', settings.get('exclude'), max + 1, cancellation);
        await withWorker(async worker => {
          const stop = cancellation.onCancellationRequested(() => { void worker.terminate(); });
          try {
            for (const uri of paths.slice(0, max)) {
              if (cancellation.isCancellationRequested) break;
              if (uri.scheme !== 'file' || !supportedSourceFile(uri.fsPath)) continue;
              const stat = await vscode.workspace.fs.stat(uri);
              if (stat.size > 1048576 || stat.type !== vscode.FileType.File) continue;
              const document = await vscode.workspace.openTextDocument(uri);
              if (await scan(document, worker)) count++;
              progress.report({ increment: 100 / Math.min(paths.length, max) });
            }
          } finally { stop.dispose(); }
        });
        if (!cancellation.isCancellationRequested) void vscode.window.showInformationMessage(
          `PushGuard scanned ${count} supported files${paths.length > max ? ' (file limit reached)' : ''}. See Problems for findings.`);
      } catch { if (!cancellation.isCancellationRequested) void reportError(); }
    })),
    vscode.workspace.onDidSaveTextDocument(document => {
      if (vscode.workspace.getConfiguration('pushguard', document.uri).get('scanOnSave', false)) {
        void withWorker(worker => scan(document, worker)).catch(reportError);
      }
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      sequence.delete(event.document.uri.toString());
      collection.delete(event.document.uri);
    }),
    vscode.workspace.onDidCloseTextDocument(document => {
      sequence.delete(document.uri.toString());
      collection.delete(document.uri);
    }),
  );
}

module.exports = { activate };
