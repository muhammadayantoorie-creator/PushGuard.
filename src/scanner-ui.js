import { SCAN_LIMITS, supportedSourceFile, sourceLanguage, maskedScanReport, scanReportCSV } from './scanner.js';
import { replacementExample, scanReportHTML, scanReportSARIF } from './scan-reports.js';

export function mountScanner({ workerSource, demos }) {
  const sc = id => document.getElementById(id);
  let mode = 'paste', queuedFiles = [], demoFiles = [], result = null, worker = null, workerURL = null, revision = 0;
  const severityRank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const reportFormats = {
    json: ['application/json', data => JSON.stringify(maskedScanReport(data), null, 2)],
    csv: ['text/csv;charset=utf-8', scanReportCSV],
    html: ['text/html;charset=utf-8', scanReportHTML],
    sarif: ['application/sarif+json', data => JSON.stringify(scanReportSARIF(data), null, 2)],
  };
  sc('theme-toggle').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    sc('theme-toggle').setAttribute('aria-pressed', String(dark));
    sc('theme-toggle').textContent = dark ? 'Light mode' : 'Dark mode';
  });
  const editor = sc('source-code'), highlight = sc('source-highlight');
  function syncHighlight() {
    highlight.scrollTop = editor.scrollTop;
    highlight.scrollLeft = editor.scrollLeft;
  }
  editor.addEventListener('scroll', syncHighlight);
  function paintSource(value) {
    const enabled = value.length > 0 && value.length <= 60000;
    editor.classList.toggle('highlighted', enabled);
    highlight.hidden = !enabled;
    highlight.replaceChildren();
    if (!enabled) return;
    const tokens = /\/\/[^\r\n]*|#[^\r\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`[^`\r\n]*`|\b(?:const|let|var|class|def|function|return|import|from|if|else|public|private|new|true|false|null|fn|func|package|export)\b|\b\d+(?:\.\d+)?\b/g;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    for (const match of value.matchAll(tokens)) {
      fragment.append(value.slice(offset, match.index));
      const token = match[0];
      const kind = /^[#\/]/.test(token) ? 'comment' : /^["'`]/.test(token) ? 'string' : /^\d/.test(token) ? 'number' : 'keyword';
      fragment.append(element('span', 'syntax-' + kind, token));
      offset = match.index + token.length;
    }
    fragment.append(value.slice(offset) + '\n');
    highlight.append(fragment);
    syncHighlight();
  }
  const error = message => { sc('scan-error').textContent = message || ''; sc('scan-error').hidden = !message; };
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function stopWorker() {
    if (worker) worker.terminate();
    if (workerURL) URL.revokeObjectURL(workerURL);
    worker = null; workerURL = null;
    sc('scan-cancel').hidden = true;
    sc('scan-progress').hidden = true;
    sc('run-scan').disabled = false;
    sc('run-scan').textContent = 'Scan code →';
  }
  function invalidate(message = 'Ready to scan locally') {
    revision++;
    stopWorker();
    result = null;
    sc('scan-status').textContent = message;
    Object.keys(reportFormats).forEach(format => { sc('report-' + format).disabled = true; });
    sc('scan-results-list').replaceChildren();
    sc('scan-results-panel').hidden = true;
    sc('scan-empty').hidden = false;
    ['stat-files', 'stat-lines', 'stat-findings', 'stat-critical'].forEach(id => { sc(id).textContent = '—'; });
    error();
  }
  function setView(view) {
    const manual = view === 'manual';
    sc('scanner-view').hidden = manual;
    sc('manual-view').hidden = !manual;
    sc('view-scan').setAttribute('aria-pressed', String(!manual));
    sc('view-manual').setAttribute('aria-pressed', String(manual));
    sc('breadcrumb-view').textContent = manual ? 'Model lab' : 'Source scanner';
  }
  sc('view-scan').addEventListener('click', () => setView('scanner'));
  sc('view-manual').addEventListener('click', () => setView('manual'));
  sc('brand-home').addEventListener('click', () => setView('scanner'));
  sc('guide-nav').addEventListener('click', () => setView('scanner'));
  function setMode(next) {
    mode = next;
    ['paste', 'upload', 'demo'].forEach(name => {
      sc(`mode-${name}`).setAttribute('aria-selected', String(name === mode));
      sc(`mode-${name}`).tabIndex = name === mode ? 0 : -1;
      sc(`input-${name}`).hidden = name !== mode;
    });
    invalidate();
  }
  ['paste', 'upload', 'demo'].forEach((name, index, all) => {
    sc(`mode-${name}`).addEventListener('click', () => setMode(name));
    sc(`mode-${name}`).addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const i = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
      setMode(all[i]); sc(`mode-${all[i]}`).focus();
    });
  });
  function updateEditorMeta() {
    const value = sc('source-code').value;
    paintSource(value);
    if (value.length > SCAN_LIMITS.maxFileBytes) {
      sc('editor-lines').textContent = 'Size limit exceeded';
      sc('editor-size').textContent = 'Over 1 MiB';
      return;
    }
    sc('editor-lines').textContent = `${value ? value.split('\n').length : 0} lines`;
    sc('editor-size').textContent = `${(new TextEncoder().encode(value).length / 1024).toFixed(1)} KiB`;
  }
  ['source-code', 'source-name', 'source-language'].forEach(id => sc(id).addEventListener('input', () => { invalidate('Input changed · run a new scan'); updateEditorMeta(); }));
  function renderQueue() {
    sc('queued-files').replaceChildren();
    queuedFiles.forEach(file => {
      const row = element('div', 'queued-file');
      row.append(element('span', 'file-glyph', '⌘'), element('strong', '', file.webkitRelativePath || file.name),
        element('span', 'file-size', `${(file.size / 1024).toFixed(1)} KiB`));
      const remove = element('button', 'file-remove', '×');
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.addEventListener('click', () => { queuedFiles = queuedFiles.filter(f => f !== file); renderQueue(); invalidate(); });
      row.append(remove); sc('queued-files').append(row);
    });
    sc('upload-summary').textContent = `${queuedFiles.length} / 20 files selected · 1 MiB per file · 5 MiB total`;
  }
  function addFiles(files) {
    invalidate();
    const rejected = [];
    for (const file of files) {
      const displayName = file.webkitRelativePath || file.name;
      if (displayName.split('/').some(part => ['.git', 'node_modules', '.venv', 'vendor'].includes(part))) continue;
      if (!supportedSourceFile(file.name)) { rejected.push(`${file.name}: unsupported file type`); continue; }
      if (file.size > SCAN_LIMITS.maxFileBytes) { rejected.push(`${file.name}: exceeds 1 MiB`); continue; }
      if (queuedFiles.length >= SCAN_LIMITS.maxFiles) { rejected.push('Maximum 20 files per scan'); break; }
      if (queuedFiles.reduce((sum, f) => sum + f.size, file.size) > SCAN_LIMITS.maxTotalBytes) { rejected.push('Combined files exceed 5 MiB'); continue; }
      if (!queuedFiles.some(f => (f.webkitRelativePath || f.name) === displayName && f.size === file.size && f.lastModified === file.lastModified)) queuedFiles.push(file);
    }
    renderQueue(); error(rejected.join(' · '));
  }
  sc('source-files').addEventListener('change', event => { addFiles([...event.target.files]); event.target.value = ''; });
  sc('source-directory').addEventListener('change', event => { addFiles(event.target.files); event.target.value = ''; });
  sc('choose-directory').addEventListener('click', () => sc('source-directory').click());
  sc('choose-files').addEventListener('click', () => sc('source-files').click());
  const drop = sc('drop-zone');
  ['dragenter', 'dragover'].forEach(type => drop.addEventListener(type, event => { event.preventDefault(); drop.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach(type => drop.addEventListener(type, event => { event.preventDefault(); drop.classList.remove('dragging'); }));
  drop.addEventListener('drop', event => addFiles([...event.dataTransfer.files]));
  demos.forEach(demo => {
    const option = element('option', '', demo.label); option.value = demo.id; sc('demo-select').append(option);
  });
  function chooseDemo() {
    invalidate();
    demoFiles = demos.find(demo => demo.id === sc('demo-select').value)?.files || [];
    sc('demo-preview').textContent = demoFiles.map(file => `# ${file.name}\n${file.content}`).join('\n');
  }
  sc('demo-select').addEventListener('change', chooseDemo);
  chooseDemo();
  function populateFilters() {
    sc('finding-file').replaceChildren(element('option', '', 'All files'));
    sc('finding-file').firstChild.value = '';
    result.files.forEach(file => { const opt = element('option', '', file.name); opt.value = file.id; sc('finding-file').append(opt); });
    sc('finding-severity').value = ''; sc('finding-category').value = '';
  }
  function renderFindings() {
    if (!result) return;
    const findings = result.findings.filter(f => (!sc('finding-file').value || f.fileId === sc('finding-file').value)
      && (!sc('finding-severity').value || f.severity === sc('finding-severity').value)
      && (!sc('finding-category').value || f.category === sc('finding-category').value))
      .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || a.fileName.localeCompare(b.fileName) || a.line - b.line);
    sc('scan-results-list').replaceChildren();
    for (const button of sc('severity-chart').children) {
      button.setAttribute('aria-pressed', String(button.firstChild.textContent === sc('finding-severity').value));
    }
    sc('visible-findings').textContent = `${findings.length} of ${result.findings.length} findings`;
    if (!findings.length) {
      const noMatches = element('div', 'no-findings');
      noMatches.append(element('strong', '', result.findings.length ? 'No findings match these filters.' : 'No supported credential rules matched.'),
        element('p', '', 'This is not proof that the code is safe. Obfuscated, assembled or unsupported formats may be missed.'));
      sc('scan-results-list').append(noMatches);
    }
    findings.forEach(finding => {
      const card = element('article', 'finding-card');
      const top = element('div', 'finding-title');
      const label = element('span', `severity severity-${finding.severity.toLowerCase()}`, finding.severity);
      top.append(label, element('h3', '', finding.title), element('span', 'rule-label', finding.modelProbability === null ? 'RULE MATCH' : finding.detectionMethod === 'Source-v2 model' ? 'SOURCE-V2 MODEL' : 'RULE + MODEL'));
      const location = element('div', 'finding-location');
      location.append(element('span', '', finding.fileName), element('span', '', `Line ${finding.line}${finding.endLine !== finding.line ? `–${finding.endLine}` : ''} · column ${finding.column}`), element('span', '', finding.language));
      const masked = element('div', 'finding-value');
      masked.append(element('code', '', finding.maskedValue), element('span', '', `${finding.characterCount} characters · value masked`));
      const probability = element('p', 'unavailable-probability', finding.modelProbability === null
        ? 'Model probability unavailable for this finding.'
        : `Source-v2 model: ${(finding.modelProbability * 100).toFixed(2)}% credential probability · class ${finding.modelPrediction} · uncalibrated`);
      probability.title = finding.probabilityReason;
      const details = document.createElement('details');
      details.append(element('summary', '', 'Evidence & recommendation'), element('p', '', finding.evidence),
        element('p', '', `Context: ${finding.sourceContext.kind} · source lines ${finding.sourceContext.fromLine}–${finding.sourceContext.toLine}. Source text is not included in reports.`),
        element('p', 'recommendation', finding.recommendation));
      const example = element('pre', 'replacement-code', replacementExample(finding.language));
      details.append(element('p', '', 'Example runtime configuration'), example);
      card.append(top, location, masked, probability, details);
      sc('scan-results-list').append(card);
    });
  }
  ['finding-file', 'finding-severity', 'finding-category'].forEach(id => sc(id).addEventListener('change', renderFindings));
  function renderRisk() {
    const chart = sc('severity-chart');
    chart.replaceChildren();
    const ruleCount = result.findings.filter(f => f.detectionMethod !== 'Source-v2 model').length;
    const modelOnly = result.findings.length - ruleCount;
    const scored = result.sourcePreprocessing?.candidatesClassified ?? 0;
    sc('risk-description').textContent = `${ruleCount} rule findings, ${modelOnly} model-only findings, ${scored} candidates scored. Select a severity to filter.`;
    for (const level of Object.keys(severityRank)) {
      const count = result.severityCounts[level] || 0;
      const button = element('button', 'severity-row severity-' + level.toLowerCase());
      button.type = 'button';
      button.append(element('span', '', level));
      const bar = document.createElement('meter');
      bar.max = Math.max(result.findings.length, 1);
      bar.value = count;
      bar.setAttribute('aria-label', level + ' findings');
      button.append(bar, element('strong', '', String(count)));
      button.addEventListener('click', () => {
        const filter = sc('finding-severity');
        filter.value = filter.value === level ? '' : level;
        renderFindings();
      });
      chart.append(button);
    }
  }
  function renderResult(next, elapsed) {
    result = next;
    result.durationMs = Math.round(elapsed);
    renderRisk();
    sc('scan-empty').hidden = true; sc('scan-results-panel').hidden = false;
    sc('stat-files').textContent = result.files.length;
    sc('stat-lines').textContent = result.totalLines.toLocaleString();
    sc('stat-findings').textContent = result.findings.length;
    sc('stat-critical').textContent = result.severityCounts.Critical + result.severityCounts.High;
    const preprocessing = result.sourcePreprocessing;
    const featureStatus = preprocessing
      ? ` · ${preprocessing.candidatesPrepared} candidates prepared · ${preprocessing.candidatesClassified} model predictions` : '';
    sc('scan-status').textContent = `Scan complete · ${elapsed.toFixed(0)} ms · rules ${result.engine}${featureStatus}`;
    sc('scan-result-status').textContent = result.findings.length ? 'Review potential exposures' : 'No findings';
    sc('scan-truncated').hidden = !result.truncated;
    Object.keys(reportFormats).forEach(format => { sc('report-' + format).disabled = false; });
    populateFilters(); renderFindings();
    const recommendations = [...new Set(result.findings.map(f => f.recommendation))];
    sc('scan-recommendations').replaceChildren();
    for (const message of recommendations.length ? recommendations : ['Keep credentials in protected runtime configuration and review code changes. An empty scan does not prove safety.']) {
      sc('scan-recommendations').append(element('li', '', message));
    }
  }
  sc('run-scan').addEventListener('click', async () => {
    invalidate('Reading source locally…');
    const scanRevision = revision;
    sc('run-scan').disabled = true;
    sc('scan-cancel').hidden = false;
    try {
      let files;
      if (mode === 'paste') {
        const content = sc('source-code').value;
        if (content.length > SCAN_LIMITS.maxFileBytes || new TextEncoder().encode(content).length > SCAN_LIMITS.maxFileBytes) {
          throw new Error('Pasted source exceeds the 1 MiB limit.');
        }
        if (!content.trim()) throw new Error('Paste source code before starting a scan.');
        files = [{ name: sc('source-name').value.trim() || 'pasted-code', content, language: sc('source-language').value }];
      } else if (mode === 'upload') {
        if (!queuedFiles.length) throw new Error('Choose at least one supported source file.');
        files = await Promise.all(queuedFiles.map(async file => {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let content;
          try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
          catch { throw new Error(`${file.name}: use a UTF-8 text file.`); }
          if (content.includes('\0')) throw new Error(`${file.name}: binary files are not supported.`);
          return { name: file.webkitRelativePath || file.name, content, language: sourceLanguage(file.name) };
        }));
      } else {
        if (!demoFiles.length) throw new Error('Choose a synthetic demonstration.');
        files = demoFiles.map(file => ({ ...file }));
      }
      if (scanRevision !== revision) return;
      files.forEach((file, i) => { file.id = `file-${i + 1}`; });
      const start = performance.now();
      workerURL = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      worker = new Worker(workerURL);
      sc('scan-status').textContent = 'Scanning in an isolated local worker…';
      sc('run-scan').textContent = 'Scanning…';
      const progress = sc('scan-progress');
      progress.hidden = false;
      progress.removeAttribute('value');
      worker.onmessage = event => {
        if (scanRevision !== revision) return;
        if (event.data.progress) {
          progress.max = event.data.progress.total;
          progress.value = event.data.progress.done;
          return;
        }
        stopWorker();
        if (event.data.error) { error(event.data.error); sc('scan-status').textContent = 'Scan could not complete'; return; }
        renderResult(event.data.result, performance.now() - start);
      };
      worker.onerror = () => { if (scanRevision !== revision) return; stopWorker(); error('The local scan worker could not run. Enable JavaScript workers and retry. No code was uploaded.'); sc('scan-status').textContent = 'Scan could not complete'; };
      worker.postMessage({ files });
    } catch (problem) { stopWorker(); error(problem.message); sc('scan-status').textContent = 'Scan could not complete'; }
  });
  sc('scan-cancel').addEventListener('click', () => invalidate('Scan cancelled · no data transmitted'));
  sc('clear-scan').addEventListener('click', () => {
    invalidate('Source and results cleared from the interface');
    sc('source-code').value = ''; sc('source-name').value = 'pasted-code'; sc('source-language').value = 'Auto';
    queuedFiles = []; sc('source-files').value = ''; renderQueue(); updateEditorMeta();
    setMode('paste'); sc('scan-status').textContent = 'Source and results cleared from the interface';
  });
  function downloadMasked(format) {
    if (!result) return;
    const [type, serialize] = reportFormats[format];
    const url = URL.createObjectURL(new Blob([serialize(result)], { type }));
    const link = document.createElement('a'); link.href = url; link.download = `pushguard-report.${format}`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  for (const format of Object.keys(reportFormats)) {
    sc('report-' + format).addEventListener('click', () => downloadMasked(format));
  }
  renderQueue(); updateEditorMeta(); setView('scanner');
}
