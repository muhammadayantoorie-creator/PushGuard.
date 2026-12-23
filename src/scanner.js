// Local credential discovery rules. These are NOT the missing RF feature extractor.
export const SCAN_LIMITS = Object.freeze({ maxFileBytes: 1048576, maxTotalBytes: 5242880,
  maxFiles: 20, maxFindingsPerFile: 500, maxFindings: 1000 });
export const SCANNER_VERSION = 'rules-1.2.0';
const SCAN_ENCODER = new TextEncoder();
const SCAN_EXTENSIONS = { py: 'Python', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript',
  cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', java: 'Java', cpp: 'C++', cc: 'C++',
  cxx: 'C++', h: 'C++', hpp: 'C++', hh: 'C++', c: 'C', cs: 'C#', php: 'PHP', go: 'Go', rs: 'Rust',
  rb: 'Ruby', sh: 'Shell', bash: 'Shell', zsh: 'Shell', ps1: 'Shell', json: 'JSON', yaml: 'YAML', yml: 'YAML',
  env: 'ENV', pem: 'PEM', key: 'PEM', toml: 'TOML', xml: 'XML', config: 'XML', ini: 'Config',
  cfg: 'Config', conf: 'Config', properties: 'Config' };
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
  if (['dockerfile', 'makefile', 'gemfile', 'rakefile'].includes(base)) return 'Config';
  const extension = base.split('.').pop();
  if (Object.hasOwn(SCAN_EXTENSIONS, extension)) return SCAN_EXTENSIONS[extension];
  if (/^\s*(?:export\s+)?[A-Z][A-Z0-9_]*\s*=/m.test(text)) return 'ENV';
  if (/^\s*[\w.-]+:\s+[^\s]/m.test(text)) return 'YAML';
  return 'Code';
}

export function supportedSourceFile(name) {
  return sourceLanguage(name) !== 'Code';
}

function scanPlaceholder(value, allowWeakPassword = false) {
  const text = value.trim();
  const semanticPlaceholder = /^(?:secret|password|token|api[_-]?key|example|sample|test|dummy|changeme|replace[_ -]?me)$/i.test(text);
  return !text || /^(?:null|none|undefined|true|false|redacted)$/i.test(text)
    || semanticPlaceholder && !allowWeakPassword
    || /^(?:your[_ -]|<[^>]+>|\*{3,}|x{4,}|\.{3,}|\[?redacted\]?)/i.test(text)
    || /\$\{|\{\{|%\([^)]+\)s/.test(text)
    || /^(?:process\.env\b|import\.meta\.env\b|os\.(?:getenv|environ)\b|System\.getenv\b|Deno\.env\b|getenv\b|(?:vault|secrets?|secretManager)\.|!Ref\b|!Sub\b)/i.test(text);
}

function scanCategory(key, context) {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/);
  // UI labels and policy metadata are not password literals.
  if (/^(?:label|hint|message|prompt|caption|description|placeholder|length|count|policy|required|visible|enabled)$/.test(words.at(-1))) return null;
  const name = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (words.some(word => /^(?:password|passwd|pwd|pass)$/.test(word)) || /(?:password|passwd|pwd|dbpass)$/.test(name)) {
    return /database|db|mysql|postgres|mongo|redis|sql/.test(name)
      || /server=|database=|data source=/i.test(context.split('\n').at(-1)) ? 'Database credential' : 'Password';
  }
  if (/apikey|apisecret|clientsecret|secretkey|accesskey|signingkey|encryptionkey/.test(name) || name === 'secret') return 'API key';
  if (/^(?:authorization|auth|jwt|bearer)$/.test(name) || /(?:token|authkey)$/.test(name)) return 'Authentication token';
  return null;
}

// Restrict this contextual exclusion to a generic token variable with an
// identifier-like label and a nearby explicit lexer/parser use.
export function scanIsLexicalTokenLabel(text, start, end, value) {
  if (!/^[A-Za-z][A-Za-z0-9_]{11,80}$/.test(value)
      || !/(?:^|_)(?:identifier|syntax|lexer|parser|grammar)(?:_|$)/i.test(value)) return false;
  const prefix = text.slice(Math.max(0, start - 100), start);
  const suffix = text.slice(end, end + 180);
  return /(?:^|[\s;])token[ \t]*=[ \t]*["'`]$/i.test(prefix)
    && /\b(?:parse(?:Syntax)?Token|emitToken|lexToken|readSyntaxToken)[ \t]*\([ \t]*token[ \t]*[,)]/i.test(suffix);
}

function scanStaticPassword(text, offset, language) {
  const window = text.slice(offset, offset + 2048);
  if (['JavaScript', 'TypeScript', 'Java', 'C#'].includes(language)) {
    const match = /^([ \t]*)("(?:[^"\\\r\n]{1,80})"|'(?:[^'\\\r\n]{1,80})')((?:[ \t]*\+[ \t]*(?:"[^"\\\r\n]{1,80}"|'[^'\\\r\n]{1,80}')){1,5})(?=[ \t]*(?:[;\r\n}]|$))/.exec(window);
    if (match && !/^\s*\+/.test(window.slice(match[0].length))) {
      const chunks = (match[2] + match[3]).match(/"[^"\\\r\n]*"|'[^'\\\r\n]*'/g);
      if (['Java', 'C#'].includes(language) && chunks.some(chunk => chunk[0] !== '"')) return null;
      const value = chunks.map(chunk => chunk.slice(1, -1)).join('');
      if (!scanPlaceholder(value, true)) {
        const start = offset + match[1].length + 1, end = offset + match[0].length - 1;
        return { start, end, value: text.slice(start, end) };
      }
    }
  }
  if (['Java', 'C', 'C++'].includes(language)) {
    const match = /^[ \t]*\{[ \t]*('[A-Za-z0-9_!@#%&*+.,:;=?~-]'(?:[ \t]*,[ \t]*'[A-Za-z0-9_!@#%&*+.,:;=?~-]'){3,63})[ \t]*\}(?=[ \t]*(?:[;\r\n}]|$))/.exec(window);
    if (match) {
      const start = offset + match[0].indexOf(match[1]);
      return { start, end: start + match[1].length, value: match[1] };
    }
  }
  return null;
}

const SCAN_FLOW_MAX_UNITS = 32768;
const SCAN_FLOW_MAX_LINES = 256;
const SCAN_FLOW_MAX_BINDINGS = 64;
const SCAN_FLOW_MAX_COPIES = 8;
const SCAN_FLOW_NAME = '[A-Za-z_][A-Za-z0-9_]{0,63}';
const SCAN_FLOW_QUOTED = String.raw`(?:"[^"\\]{0,128}"|'[^'\\]{0,128}')`;
const SCAN_FLOW_ATOM = `(?:${SCAN_FLOW_NAME}|${SCAN_FLOW_QUOTED})`;
const SCAN_FLOW_ASSIGN = new RegExp(
  `^(${SCAN_FLOW_NAME})[ \\t]*=[ \\t]*(${SCAN_FLOW_ATOM}(?:[ \\t]*\\+[ \\t]*${SCAN_FLOW_ATOM}){0,5})[ \\t]*(?:#.*)?$`
);
const SCAN_FLOW_SINK = new RegExp(
  `^(?:login|authenticate)[ \\t]*\\([ \\t]*(?:username[ \\t]*=[ \\t]*)?(${SCAN_FLOW_ATOM})[ \\t]*,[ \\t]*`
    + `(password[ \\t]*=[ \\t]*)?(${SCAN_FLOW_NAME})[ \\t]*,?[ \\t]*\\)[ \\t]*(?:#.*)?$`
);
const SCAN_FLOW_LITERAL_SEQUENCE = new RegExp(
  `^${SCAN_FLOW_QUOTED}(?:[ \\t]*\\+[ \\t]*${SCAN_FLOW_QUOTED}){0,5}$`
);
const SCAN_FLOW_IDENTIFIER = new RegExp(`^${SCAN_FLOW_NAME}$`);

// Deliberately interprets only a flat, contiguous Python module prefix. An
// unrecognized statement is a barrier: it may affect names, scope, or control flow.
function scanPythonAlias(text) {
  const prefix = text.slice(0, SCAN_FLOW_MAX_UNITS);
  const lines = prefix.split('\n');
  if (prefix.length < text.length && !prefix.endsWith('\n')) lines.pop();
  const bindings = new Map();
  let offset = 0;
  let started = false;
  for (const line of lines.slice(0, SCAN_FLOW_MAX_LINES)) {
    const lineOffset = offset;
    offset += line.length + 1;
    if (line.length > 1024) return null;
    if (/^[ \t]*(?:#.*)?$/.test(line)) continue;
    if (!started && /^import[ \t]+[A-Za-z_][\w.]*[ \t]*(?:#.*)?$/.test(line)
        && !/^import[ \t]+(?:login|authenticate)\b/.test(line)) continue;
    started = true;
    const sink = SCAN_FLOW_SINK.exec(line);
    if (sink) {
      // A keyword username needs a keyword password in valid Python syntax.
      if (/^[^(]*\([ \t]*username[ \t]*=/.test(line) && !sink[2]) return null;
      return bindings.get(sink[3]) ?? null;
    }
    const assignment = SCAN_FLOW_ASSIGN.exec(line);
    if (!assignment) return null;
    const [, name, expression] = assignment;
    if (name === 'login' || name === 'authenticate') return null;
    if (SCAN_FLOW_IDENTIFIER.test(expression)) {
      const origin = bindings.get(expression);
      bindings.delete(name);
      if (origin && origin.copies < SCAN_FLOW_MAX_COPIES) {
        if (bindings.size >= SCAN_FLOW_MAX_BINDINGS) return null;
        bindings.set(name, { ...origin, copies: origin.copies + 1 });
      }
      continue;
    }
    if (!SCAN_FLOW_LITERAL_SEQUENCE.test(expression)) return null;
    bindings.delete(name);
    const literal = [...expression.matchAll(new RegExp(SCAN_FLOW_QUOTED, 'g'))]
      .map(match => match[0].slice(1, -1)).join('');
    if (scanPlaceholder(literal, true)) continue;
    if (bindings.size >= SCAN_FLOW_MAX_BINDINGS) return null;
    const start = lineOffset + line.indexOf(expression, line.indexOf('=') + 1) + 1;
    bindings.set(name, { start, end: start + expression.length - 2, copies: 0 });
  }
  return null;
}

function scanLiteral(text, start, allowBare, allowNumeric = false) {
  let position = start;
  while (/\s/.test(text[position] || '\0')) position++;
  const crossedLine = /[\r\n]/.test(text.slice(start, position));
  const wrapped = text[position] === '(';
  if (wrapped) {
    position++;
    while (/\s/.test(text[position] || '\0')) position++;
  }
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
        const following = text.slice(position + delimiter.length).trimStart();
        if (/^(?:\+|['"`])/.test(following) || wrapped && !following.startsWith(')')) return null;
        return { start: valueStart, end: position, value };
      }
      if (delimiter.length === 1 && quote !== '`' && /[\r\n]/.test(text[position])) return null;
      position++;
    }
    return null;
  }
  if (allowNumeric) {
    const numeric = /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?(?=$|[\s,;)}\]])/.exec(text.slice(position, position + 4096));
    const following = numeric ? text.slice(position + numeric[0].length).trimStart() : '';
    if (numeric && !/^[+*/%\-]/.test(following) && (!wrapped || following.startsWith(')'))) {
      return { start: position, end: position + numeric[0].length, value: numeric[0] };
    }
  }
  if (!allowBare || crossedLine || wrapped) return null;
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
  const collect = (start, end, value, ruleId, title, category, severity, priority, evidence, settings = {}) => {
    if (candidates.length >= cap * 4) { truncated = true; return; }
    if (scanPlaceholder(value, settings.allowWeakPassword)) return;
    candidates.push({ start, end, value, ruleId, title, category, severity, priority, evidence,
      contextKind: settings.contextKind || 'Recognizable text format' });
  };

  // PEM markers are detected as text. No key parsing, decryption or validity check.
  const pem = /-----BEGIN ((?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED) )?PRIVATE KEY)-----/g;
  for (const match of text.matchAll(pem)) {
    const bodyStart = match.index + match[0].length;
    const marker = `-----END ${match[1]}-----`;
    const relativeEnd = text.slice(bodyStart, bodyStart + 65536 + marker.length).indexOf(marker);
    if (relativeEnd < 0) continue;
    const end = bodyStart + relativeEnd;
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
    ['hugging-face-token', /\bhf_[A-Za-z0-9]{30,64}\b/g, 'Hugging Face token format', 'Authentication token', 'High'],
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
  const azureKeys = /\bAccountKey=([A-Za-z0-9+/]{40,128}={0,2})(?=;|["'\s]|$)/gi;
  for (const match of text.matchAll(azureKeys)) {
    const prefix = text.slice(Math.max(0, match.index - 512), match.index).split('\n').at(-1);
    const suffix = text.slice(match.index + match[0].length, match.index + match[0].length + 512).split('\n')[0];
    if (!/\bAccountName=[a-z0-9]{3,24};/i.test(prefix + ' ' + suffix)) continue;
    const start = match.index + 'AccountKey='.length;
    collect(start, start + match[1].length, match[1], 'azure-storage-account-key', 'Azure Storage account key',
      'API key', 'High', 92, 'An Azure Storage connection string contains a literal account key.');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }
  for (const match of text.matchAll(headers)) {
    const start = match.index + match[0].indexOf(match[2]);
    collect(start, start + match[2].length, match[2], 'authorization-literal', `${match[1].toLowerCase() === 'basic' ? 'Basic' : 'Bearer'} authorization literal`,
      'Authentication token', 'High', 85, 'A literal authorization value is present. It was not decoded or verified.');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }

  function inspectCredential(key, valueStart, contextStart, kind) {
    const context = text.slice(Math.max(0, contextStart - 120), contextStart);
    const category = scanCategory(key, context);
    if (!category) return;
    const weakPassword = category === 'Password' || category === 'Database credential';
    if (weakPassword && kind === 'assignment') {
      const assembly = scanStaticPassword(text, valueStart, language);
      if (assembly) {
        collect(assembly.start, assembly.end, assembly.value, 'credential-static-assembly',
          'Hardcoded credential assembled from literals', category, 'High', 40,
          'A credential-like field is assigned a bounded sequence of static literals.',
          { allowWeakPassword: true, contextKind: 'Static literal assembly' });
        return;
      }
    }
    const literal = scanLiteral(text, valueStart, kind === 'assignment' && (['ENV', 'YAML', 'Config'].includes(language)
      || category === 'Database credential' && /server=|database=|data source=/i.test(context.split('\n').at(-1))), weakPassword);
    if (!literal || scanPlaceholder(literal.value, weakPassword)) return;
    if (scanIsLexicalTokenLabel(text, literal.start, literal.end, literal.value)) return;
    const minimum = /Password|Database/.test(category) ? 1 : 12;
    if (literal.value.trim().length < minimum) return;
    collect(literal.start, literal.end, literal.value, kind === 'assignment' ? 'credential-assignment' : 'credential-comparison',
      `Hardcoded ${category.toLowerCase()}`, category, weakPassword ? 'High' : 'Medium', 30,
      kind === 'assignment' ? 'A literal value is assigned to a credential-like identifier. This is a contextual rule, not model inference.'
        : 'A literal value is compared with a credential-like identifier. This is a contextual rule, not model inference.',
      { allowWeakPassword: weakPassword, contextKind: kind === 'assignment' ? 'Literal assignment' : 'Literal comparison' });
  }
  const assignments = /["']?([A-Za-z_$][A-Za-z0-9_$.-]{0,99})["']?(?:[ \t]*\])?[ \t]*(?::[ \t]*(?:str|string|String|char|Optional\[[\w .|]+\])[ \t]*)?(?:=(?!=)|:(?!=))[ \t]*/g;
  for (const match of text.matchAll(assignments)) {
    inspectCredential(match[1], match.index + match[0].length, match.index, 'assignment');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }
  if (language === 'XML') {
    const tags = /<([A-Za-z_][\w.-]{0,99})>([^<>\r\n]{1,4096})<\/\1>/g;
    for (const match of text.matchAll(tags)) {
      const category = scanCategory(match[1], '');
      if (!category) continue;
      const value = match[2].trim();
      const weak = category === 'Password' || category === 'Database credential';
      if (scanPlaceholder(value, weak) || value.length < (weak ? 1 : 12)) continue;
      const start = match.index + match[1].length + 2 + match[2].indexOf(value);
      collect(start, start + value.length, value, 'xml-credential-element', `Hardcoded ${category.toLowerCase()}`,
        category, weak ? 'High' : 'Medium', 30, 'An XML element with a credential-like name contains literal text.',
        { allowWeakPassword: weak, contextKind: 'XML text element' });
      if (candidates.length >= cap * 4) { truncated = true; break; }
    }
  }
  const comparisons = /["']?([A-Za-z_$][A-Za-z0-9_$.-]{0,99})["']?(?:[ \t]*\])?[ \t]*(?:===|!==|==|!=)[ \t]*/g;
  for (const match of text.matchAll(comparisons)) {
    inspectCredential(match[1], match.index + match[0].length, match.index, 'comparison');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }
  const equalsCalls = /\b([A-Za-z_$][A-Za-z0-9_$.-]{0,99})\.(?:equals|equalsIgnoreCase)[ \t]*\([ \t]*/g;
  for (const match of text.matchAll(equalsCalls)) {
    inspectCredential(match[1], match.index + match[0].length, match.index, 'comparison');
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }
  const reverseComparisons = /(["'])([^"'\\\r\n]{1,4096})\1[ \t]*(?:===|!==|==|!=)[ \t]*([A-Za-z_$][A-Za-z0-9_$.-]{0,99})/g;
  for (const match of text.matchAll(reverseComparisons)) {
    const category = scanCategory(match[3], '');
    if (!category) continue;
    const weak = category === 'Password' || category === 'Database credential';
    if (match[2].length < (weak ? 1 : 12)) continue;
    collect(match.index + 1, match.index + 1 + match[2].length, match[2], 'credential-comparison',
      `Hardcoded ${category.toLowerCase()}`, category, weak ? 'High' : 'Medium', 30,
      'A literal value is compared with a credential-like identifier. This is a contextual rule, not model inference.',
      { allowWeakPassword: weak, contextKind: 'Literal comparison' });
    if (candidates.length >= cap * 4) { truncated = true; break; }
  }

  if (language === 'Python') {
    const origin = scanPythonAlias(text);
    if (origin) collect(origin.start, origin.end, text.slice(origin.start, origin.end),
      'python-password-alias', 'Hardcoded password flows to an authentication-like call', 'Password',
      'Medium', 25, 'A bounded Python trace connects a literal to the password argument of a login-like call.',
      { allowWeakPassword: true, contextKind: 'Python literal alias' });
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
      sourceContext: { kind: candidate.contextKind, fromLine: Math.max(1, location.line - 2),
        toLine: Math.min(starts.length, scanLocation(starts, candidate.end - 1).line + 2) },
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
    modelAppliedToSource: result.modelAppliedToSource === true, modelProbability: null,
    sourcePreprocessing: result.sourcePreprocessing || null,
    files: result.files.map(file => ({ name: file.name, language: file.language, bytes: file.bytes,
      lineCount: file.lineCount, findingCount: file.findingCount, findingsTruncated: file.findingsTruncated })),
    statistics: { filesScanned: result.files.length, linesScanned: result.totalLines, bytesScanned: result.totalBytes,
      durationMs: Number.isFinite(result.durationMs) ? result.durationMs : null,
      findings: result.findings.length, severities: result.severityCounts, truncated: result.truncated },
    findings: result.findings.map(f => ({ fileName: f.fileName, line: f.line, endLine: f.endLine, column: f.column,
      category: f.category, severity: f.severity, ruleId: f.ruleId, maskedValue: f.maskedValue,
      detectionMethod: f.detectionMethod, modelProbability: f.modelProbability, modelPrediction: f.modelPrediction,
      modelSchema: f.modelSchema, probabilityReason: f.probabilityReason,
      sourceContext: f.sourceContext,
      evidence: f.evidence, recommendation: f.recommendation })), limitations: result.limitations };
}

export function scanReportCSV(result) {
  const report = maskedScanReport(result);
  const cell = value => {
    let text = String(value ?? 'Unavailable');
    if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [['File', 'Line', 'End line', 'Column', 'Category', 'Severity', 'Rule', 'Masked value', 'Model probability', 'Probability calibration', 'Recommendation'],
    ...report.findings.map(f => [f.fileName, f.line, f.endLine, f.column, f.category, f.severity,
      f.ruleId, f.maskedValue, f.modelProbability === null ? 'Unavailable for this finding' : f.modelProbability, f.modelProbability === null ? '' : 'Uncalibrated', f.recommendation])]
    .map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
