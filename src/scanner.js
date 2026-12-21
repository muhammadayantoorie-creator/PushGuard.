// Local credential discovery rules. These are NOT the missing RF feature extractor.
export const SCAN_LIMITS = Object.freeze({ maxFileBytes: 1048576, maxTotalBytes: 5242880,
  maxFiles: 20, maxFindingsPerFile: 500, maxFindings: 1000 });
export const SCANNER_VERSION = 'rules-1.0.0';
const SCAN_ENCODER = new TextEncoder();
const SCAN_EXTENSIONS = { py: 'Python', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript',
  cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', java: 'Java', cpp: 'C++', cc: 'C++',
  cxx: 'C++', h: 'C++', hpp: 'C++', hh: 'C++', json: 'JSON', yaml: 'YAML', yml: 'YAML', env: 'ENV', pem: 'PEM', key: 'PEM' };
export const SCAN_RECOMMENDATIONS = Object.freeze({
  'API key': 'Revoke or rotate the key with its issuer. Load its replacement from an environment variable or a secret manager; review repository history and access logs.',
  'Password': 'Change the exposed password and any reused password. Remove hardcoded values and load secrets from protected runtime configuration.',
  'Authentication token': 'Revoke the token or session with its issuer, audit its use, and replace it with a short-lived, least-privilege credential.',
  'Database credential': 'Rotate the database password, review database access and network restrictions, and keep connection credentials out of source code.',
  'Private key': 'Treat the key as potentially exposed. Replace the key pair and revoke or reissue dependent certificates or access registrations; remove the old key from repository history.',
});

export function sourceLanguage(name, text = '') {
  const base = String(name).split(/[\\/]/).pop().toLowerCase();
  if (/^(?:\.env(?:\..+)?|.+\.env(?:\..+)?)$/.test(base)) return 'ENV';
  const known = SCAN_EXTENSIONS[base.split('.').pop()];
  if (known) return known;
  if (/^\s*(?:export\s+)?[A-Z][A-Z0-9_]*\s*=/m.test(text)) return 'ENV';
  if (/^\s*[\w.-]+:\s+[^\s]/m.test(text)) return 'YAML';
  return 'Code';
}

export function supportedSourceFile(name) {
  return sourceLanguage(name) !== 'Code';
}

function scanPlaceholder(value) {
  const text = value.trim();
  return !text || /^(?:null|none|undefined|true|false|secret|password|token|api[_-]?key|example|sample|test|dummy|changeme|replace[_ -]?me|redacted)$/i.test(text)
    || /^(?:your[_ -]|<[^>]+>|\*{3,}|x{4,}|\.{3,}|\[?redacted\]?)/i.test(text)
    || /\$\{|\{\{|%\([^)]+\)s/.test(text)
    || /^(?:process\.env\b|import\.meta\.env\b|os\.(?:getenv|environ)\b|System\.getenv\b|Deno\.env\b|getenv\b|(?:vault|secrets?|secretManager)\.|!Ref\b|!Sub\b)/i.test(text);
}

function scanCategory(key, context) {
  const name = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (/password|passwd/.test(name) || /^(?:pwd|pass|dbpass|dbpwd)$/.test(name)) {
    return /database|db|mysql|postgres|mongo|redis|sql/.test(name)
      || /server=|database=|data source=/i.test(context) ? 'Database credential' : 'Password';
  }
  if (/apikey|apisecret|clientsecret|secretkey|accesskey|signingkey|encryptionkey/.test(name) || name === 'secret') return 'API key';
  if (/^(?:authorization|auth|jwt|bearer)$/.test(name) || /(?:token|authkey)$/.test(name)) return 'Authentication token';
  return null;
}

function scanLiteral(text, start, allowBare) {
  let position = start;
  const prefix = /^[rbuRfBuF]{1,3}(?=['"])/.exec(text.slice(position, position + 5));
  if (prefix) position += prefix[0].length;
  const quote = text[position];
  if ('\'"`'.includes(quote || '\0')) {
    const delimiter = text.slice(position, position + 3) === quote.repeat(3) ? quote.repeat(3) : quote;
    const valueStart = position + delimiter.length;
    position = valueStart;
    const stop = Math.min(text.length, valueStart + 65536);
    while (position < stop) {
      if (text[position] === '\\') { position += 2; continue; }
      if (text.startsWith(delimiter, position)) {
        const value = text.slice(valueStart, position);
        if (prefix && /f/i.test(prefix[0]) && /[{}]/.test(value)) return null;
        return { start: valueStart, end: position, value };
      }
      if (delimiter.length === 1 && quote !== '`' && /[\r\n]/.test(text[position])) return null;
      position++;
    }
    return null;
  }
  if (!allowBare) return null;
  const tail = text.slice(position, Math.min(text.length, position + 4096));
  const value = tail.split(/[\r\n;,}"']/, 1)[0].replace(/[ \t]+#.*/, '').trimEnd();
  return value ? { start: position, end: position + value.length, value } : null;
}

function scanLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function scanLocation(starts, offset) {
  let low = 0, high = starts.length;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (starts[mid] <= offset) low = mid; else high = mid;
  }
  return { line: low + 1, column: offset - starts[low] + 1 };
}

export function scanSource(file, options = {}) {
  if (!file || typeof file.content !== 'string') throw new Error('Each source file must contain text.');
  const bytes = SCAN_ENCODER.encode(file.content).length;
  if (bytes > SCAN_LIMITS.maxFileBytes) throw new Error('A source file exceeds the 1 MiB scan limit.');
  if (file.content.includes('\0')) throw new Error('Binary files are not supported.');
  const text = file.content.replace(/\r\n?/g, '\n');
  const name = String(file.name || 'pasted-code').slice(0, 240);
  const language = file.language && file.language !== 'Auto' ? file.language : sourceLanguage(name, text);
  const candidates = [];
  const cap = Math.min(options.maxFindings || SCAN_LIMITS.maxFindingsPerFile, SCAN_LIMITS.maxFindingsPerFile);
  let truncated = false;
  const collect = (start, end, value, ruleId, title, category, severity, priority, evidence) => {
    if (candidates.length >= cap * 4) { truncated = true; return; }
    if (scanPlaceholder(value)) return;
    candidates.push({ start, end, value, ruleId, title, category, severity, priority, evidence });
  };

  // PEM markers are detected as text. No key parsing, decryption or validity check.
  const pem = /-----BEGIN ((?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED) )?PRIVATE KEY)-----/g;
  for (const match of text.matchAll(pem)) {
    const bodyStart = match.index + match[0].length;
    const marker = `-----END ${match[1]}-----`;
    const end = text.indexOf(marker, bodyStart);
    if (end < 0 || end - bodyStart > 65536) continue;
    const body = text.slice(bodyStart, end).trim();
    if (body.length < 16 || scanPlaceholder(body)) continue;
    collect(match.index, end + marker.length, text.slice(match.index, end + marker.length),
      'private-key-block', 'Private key block', 'Private key', 'Critical', 100, 'A complete private-key PEM marker pair is present. Key validity was not checked.');
    if (candidates.length >= cap * 4) break;
  }

  const providers = [
    ['aws-access-id', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, 'AWS access key identifier', 'API key', 'High'],
    ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_[A-Za-z0-9_]{40,255})\b/g, 'GitHub token format', 'Authentication token', 'High'],
    ['gitlab-token', /\bglpat-[A-Za-z0-9_-]{20,200}\b/g, 'GitLab token format', 'Authentication token', 'High'],
    ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{20,250}\b/g, 'Slack token format', 'Authentication token', 'High'],
    ['stripe-key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,200}\b/g, 'Stripe key format', 'API key', 'High'],
    ['google-key', /\bAIza[A-Za-z0-9_-]{35}\b/g, 'Google API key format', 'API key', 'High'],
    ['prefixed-api-key', /\bsk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{20,200}\b/g, 'Prefixed API key format', 'API key', 'High'],
    ['npm-token', /\bnpm_[A-Za-z0-9]{30,200}\b/g, 'npm token format', 'Authentication token', 'High'],
    ['jwt-format', /\beyJ[A-Za-z0-9_-]{8,2048}\.[A-Za-z0-9_-]{8,4096}\.[A-Za-z0-9_-]{8,2048}\b/g, 'JWT-like token', 'Authentication token', 'High'],
  ];
  for (const [id, pattern, title, category, severity] of providers) {
    for (const match of text.matchAll(pattern)) {
      collect(match.index, match.index + match[0].length, match[0], id, title, category,
        id === 'stripe-key' && match[0].includes('_test_') ? 'Medium' : severity, 90,
        'The text matches a recognizable credential format. Issuance and validity were not checked.');
      if (candidates.length >= cap * 4) { truncated = true; break; }
    }
    if (truncated) break;
  }

  const database = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql|sqlserver):\/\/[^\s"'`<>]{1,4096}/gi;
  for (const match of text.matchAll(database)) {
    const authority = match[0].split('://')[1].split(/[/?#]/, 1)[0];
    const at = authority.lastIndexOf('@');
    const userInfo = authority.slice(0, at);
    const colon = userInfo.indexOf(':');
    if (at < 0 || colon < 0 || scanPlaceholder(userInfo.slice(colon + 1))) continue;
    collect(match.index, match.index + match[0].length, match[0], 'database-uri', 'Database connection credential',
      'Database credential', 'High', 95, 'A connection URI contains a username/password authority. No connection was attempted.');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }

  const headers = /\b(Bearer|Basic)[ \t]+([A-Za-z0-9._~+\/-]{12,2048}={0,2})/gi;
  for (const match of text.matchAll(headers)) {
    const start = match.index + match[0].indexOf(match[2]);
    collect(start, start + match[2].length, match[2], 'authorization-literal', `${match[1].toLowerCase() === 'basic' ? 'Basic' : 'Bearer'} authorization literal`,
      'Authentication token', 'High', 85, 'A literal authorization value is present. It was not decoded or verified.');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }

  const assignments = /["']?([A-Za-z_$][A-Za-z0-9_$.-]{0,99})["']?[ \t]*(?::[ \t]*(?:str|string|String|char|Optional\[[\w .|]+\])[ \t]*)?[=:][ \t]*/g;
  for (const match of text.matchAll(assignments)) {
    const context = text.slice(Math.max(0, match.index - 120), match.index);
    const category = scanCategory(match[1], context);
    if (!category) continue;
    const literal = scanLiteral(text, match.index + match[0].length, language === 'ENV' || language === 'YAML'
      || category === 'Database credential' && /server=|database=|data source=/i.test(context));
    if (!literal || scanPlaceholder(literal.value)) continue;
    const minimum = /Password|Database/.test(category) ? 1 : 12;
    if (literal.value.trim().length < minimum) continue;
    collect(literal.start, literal.end, literal.value, 'credential-assignment', `Hardcoded ${category.toLowerCase()}`,
      category, category === 'Password' || category === 'Database credential' ? 'High' : 'Medium', 30,
      'A literal value is assigned to a credential-like identifier. This is a contextual rule, not model inference.');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }

  // Prefer the most specific rule at an overlapping occurrence, not duplicate alerts.
  const chosen = [];
  for (const candidate of candidates.sort((a, b) => b.priority - a.priority || a.start - b.start)) {
    if (chosen.some(other => candidate.start < other.end && other.start < candidate.end)) continue;
    if (chosen.length >= cap) { truncated = true; break; }
    chosen.push(candidate);
  }
  const starts = scanLineStarts(text);
  const findings = chosen.sort((a, b) => a.start - b.start).map((candidate, index) => {
    const location = scanLocation(starts, candidate.start);
    return { id: `${file.id || name}:${location.line}:${location.column}:${index}`, fileId: String(file.id || name),
      fileName: name, language, ...location, endLine: scanLocation(starts, candidate.end - 1).line,
      ruleId: candidate.ruleId, title: candidate.title, category: candidate.category, severity: candidate.severity,
      maskedValue: candidate.category === 'Private key' ? '[PRIVATE KEY REDACTED]' : '[REDACTED]',
      characterCount: candidate.value.length, evidence: candidate.evidence,
      recommendation: SCAN_RECOMMENDATIONS[candidate.category], detectionMethod: 'Rule match',
      modelProbability: null, probabilityReason: 'Original 14-feature extractor is unavailable; the Random Forest was not applied to source code.' };
  });
  return { file: { id: String(file.id || name), name, language, bytes,
    lineCount: text ? starts.length - (text.endsWith('\n') ? 1 : 0) : 0, findingCount: findings.length }, findings, truncated };
}

export function scanSources(files) {
  if (!Array.isArray(files) || !files.length) throw new Error('Add source code or at least one supported file.');
  if (files.length > SCAN_LIMITS.maxFiles) throw new Error('Scan at most 20 files at a time.');
  const totalBytes = files.reduce((sum, file) => sum + SCAN_ENCODER.encode(file.content || '').length, 0);
  if (totalBytes > SCAN_LIMITS.maxTotalBytes) throw new Error('The combined source exceeds the 5 MiB scan limit.');
  const results = files.map((file, i) => scanSource({ ...file, id: file.id || `file-${i + 1}` }));
  const allFindings = results.flatMap(result => result.findings);
  const findings = allFindings.slice(0, SCAN_LIMITS.maxFindings);
  const severityCounts = Object.fromEntries(['Critical', 'High', 'Medium'].map(s => [s, findings.filter(f => f.severity === s).length]));
  return { engine: SCANNER_VERSION, modelAppliedToSource: false, modelProbability: null,
    files: results.map(result => ({ ...result.file, findingCount: findings.filter(f => f.fileId === result.file.id).length,
      findingsTruncated: result.truncated || findings.filter(f => f.fileId === result.file.id).length < result.findings.length })), findings, severityCounts, totalBytes,
    totalLines: results.reduce((sum, result) => sum + result.file.lineCount, 0),
    truncated: results.some(result => result.truncated) || allFindings.length > findings.length,
    limitations: ['Source detection uses explicit rules, not the preserved Random Forest.',
      'The original feature extractor is missing; source-code model probabilities are unavailable.',
      'Matches are potential exposures, not verified live credentials. No match is not proof of safety.',
      'Obfuscated, assembled, encrypted or unsupported credential formats may be missed.'] };
}

export function maskedScanReport(result) {
  if (!result || !Array.isArray(result.findings)) throw new Error('Run a scan before creating a report.');
  // Explicit allowlist: never serialize input code, candidate values, or editor state.
  return { formatVersion: 1, tool: 'PushGuard', generatedAt: new Date().toISOString(), engine: result.engine,
    modelAppliedToSource: false, modelProbability: null,
    files: result.files.map(file => ({ name: file.name, language: file.language, bytes: file.bytes,
      lineCount: file.lineCount, findingCount: file.findingCount, findingsTruncated: file.findingsTruncated })),
    statistics: { filesScanned: result.files.length, linesScanned: result.totalLines, bytesScanned: result.totalBytes,
      findings: result.findings.length, severities: result.severityCounts, truncated: result.truncated },
    findings: result.findings.map(f => ({ fileName: f.fileName, line: f.line, endLine: f.endLine, column: f.column,
      category: f.category, severity: f.severity, ruleId: f.ruleId, maskedValue: f.maskedValue,
      detectionMethod: f.detectionMethod, modelProbability: null, probabilityReason: f.probabilityReason,
      evidence: f.evidence, recommendation: f.recommendation })), limitations: result.limitations };
}

export function scanReportCSV(result) {
  const report = maskedScanReport(result);
  const cell = value => {
    let text = String(value ?? 'Unavailable');
    if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [['File', 'Line', 'End line', 'Column', 'Category', 'Severity', 'Rule', 'Masked value', 'Model probability', 'Recommendation'],
    ...report.findings.map(f => [f.fileName, f.line, f.endLine, f.column, f.category, f.severity,
      f.ruleId, f.maskedValue, 'Unavailable: original extractor missing', f.recommendation])]
    .map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
