import { maskedScanReport } from './scanner.js';

export function replacementExample(language) {
  const examples = {
    Python: 'import os\ncredential = os.environ["APP_CREDENTIAL"]',
    JavaScript: 'const credential = process.env.APP_CREDENTIAL; // Node.js server',
    TypeScript: 'const credential = process.env.APP_CREDENTIAL; // Node.js server',
    Java: 'String credential = System.getenv("APP_CREDENTIAL");',
    'C#': 'var credential = Environment.GetEnvironmentVariable("APP_CREDENTIAL");',
    PHP: "$credential = getenv('APP_CREDENTIAL');",
    Go: 'credential, ok := os.LookupEnv("APP_CREDENTIAL")',
    Rust: 'let credential = std::env::var("APP_CREDENTIAL")?;',
    Ruby: 'credential = ENV["APP_CREDENTIAL"] or raise "Missing APP_CREDENTIAL"',
    Shell: ': "${APP_CREDENTIAL:?Set APP_CREDENTIAL in protected configuration}"',
    C: 'const char *credential = getenv("APP_CREDENTIAL"); // include <stdlib.h>',
    'C++': 'const char* credential = std::getenv("APP_CREDENTIAL"); // include <cstdlib>',
  };
  return Object.hasOwn(examples, language) ? examples[language]
    : 'APP_CREDENTIAL=<inject at runtime from protected configuration>';
}

export function scanReportHTML(result) {
  const report = maskedScanReport(result);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const findings = report.findings.map(finding => `<article>
<h2>${escape(finding.severity)}: ${escape(finding.category)}</h2>
<p>${escape(finding.fileName)} · line ${finding.line}, column ${finding.column}</p>
<p>${escape(finding.maskedValue)} · ${escape(finding.detectionMethod)}</p>
<p>${finding.modelProbability == null ? 'Model probability unavailable' : escape(finding.modelProbability) + ' (uncalibrated)'}</p>
<p>${escape(finding.recommendation)}</p></article>`).join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'">
<title>PushGuard masked report</title><main><h1>PushGuard masked report</h1>
<p>${report.statistics.filesScanned} files · ${report.statistics.linesScanned} lines · ${report.statistics.findings} findings</p>
<p>Rules: ${escape(report.engine)}. Model: ${escape(report.sourcePreprocessing?.schemaId || 'unavailable')}.</p>
${report.statistics.truncated ? '<p>Results are partial.</p>' : ''}
${findings}<h2>Limitations</h2><ul>${report.limitations.map(item => `<li>${escape(item)}</li>`).join('')}</ul>
</main></html>\n`;
}

export function scanReportSARIF(result) {
  const report = maskedScanReport(result);
  const rules = [...new Set(report.findings.map(finding => finding.ruleId))].sort();
  // Always emit a relative, encoded path. Source and snippets are omitted.
  const toUri = path => path.split(/[\\/]/).filter(part => part && part !== '.' && part !== '..')
    .map(part => encodeURIComponent(part.toWellFormed())).join('/') || 'source';
  return { version: '2.1.0', runs: [{
    columnKind: 'utf16CodeUnits',
    tool: { driver: { name: 'PushGuard', version: report.engine, rules: rules.map(id => ({ id })) } },
    properties: { statistics: report.statistics, limitations: report.limitations, sourceModel: report.sourcePreprocessing },
    results: report.findings.map(finding => ({
      ruleId: finding.ruleId,
      level: ['Critical', 'High'].includes(finding.severity) ? 'error' : finding.severity === 'Medium' ? 'warning' : 'note',
      message: { text: `${finding.category}: ${finding.recommendation}` },
      locations: [{ physicalLocation: { artifactLocation: { uri: toUri(finding.fileName) },
        region: { startLine: finding.line, startColumn: finding.column } } }],
      properties: { severity: finding.severity, detectionMethod: finding.detectionMethod, maskedValue: finding.maskedValue,
        modelProbability: finding.modelProbability, calibrated: false },
    })),
  }] };
}
