// New, explicit v2 contract. Never use these vectors with the legacy 14-input model.
export function validateV2Spec(spec) {
  if (spec?.schema_id !== 'pushguard-source-v2' || spec.version !== '2.0.0'
      || spec.legacy_compatible !== false || spec.features?.length !== 16
      || new Set(spec.features).size !== 16 || spec.features.some(name => !name.startsWith('v2_'))) {
    throw new Error('Unsupported source-v2 preprocessing contract.');
  }
  return spec;
}

export function normalizeV2Source(source) {
  if (typeof source !== 'string' || source.includes('\0')) throw new Error('Source-v2 requires text without NUL bytes.');
  return source.replace(/\r\n?/g, '\n');
}

function v2Sensitive(identifier, spec) {
  const words = identifier.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  if (new RegExp(spec.ignored_identifier_suffix, 'i').test(words)) return false;
  return new RegExp(spec.sensitive_identifier, 'i').test(words.replace(/[^a-z0-9]/g, ''));
}

function v2LiteralContext(source, start, end, spec) {
  const prefix = source.slice(Math.max(0, start - spec.limits.context_units_each_side), start)
    .split('\n').slice(-(spec.limits.context_lines + 1)).join('\n');
  const suffix = source.slice(end, end + spec.limits.context_units_each_side)
    .split('\n').slice(0, spec.limits.context_lines + 1).join('\n');
  const before = prefix.replace(/(?:[rbuRfBuF]{1,3})?["'`]{1,3}$/, '');
  const after = suffix.replace(/^["'`]{1,3}/, '');
  const assignment = /["']?([A-Za-z_$][\w$.-]{0,99})["']?(?:\s*\])?\s*(?::\s*(?:str|string|String|Optional\[[\w .|]+\])\s*)?(?:=(?!=)|:)\s*\(?\s*$/.exec(before);
  const comparison = /["']?([A-Za-z_$][\w$.-]{0,99})["']?(?:\s*\])?\s*(?:===|!==|==|!=)\s*$/.exec(before);
  const method = /\b([A-Za-z_$][\w$.-]{0,99})\.(equals|equalsIgnoreCase)\s*\(\s*$/.exec(before);
  const reverse = /^\s*(?:===|!==|==|!=)\s*([A-Za-z_$][\w$.-]{0,99})/.exec(after);
  const identifier = assignment?.[1] || comparison?.[1] || method?.[1] || reverse?.[1] || '';
  const authorizationLiteral = /\bAuthorization["']?\s*[:=]\s*["']?(?:Bearer|Basic)\s+$/i.test(prefix);
  const sensitive = v2Sensitive(identifier, spec);
  return { identifier, credentialAssignment: Boolean(assignment && sensitive || authorizationLiteral),
    credentialComparison: Boolean((comparison || method && spec.comparison_methods.includes(method[2]) || reverse) && sensitive),
    runtimeReference: new RegExp(spec.runtime_call_pattern, 'i').test(before),
    prefix, suffix };
}

export function extractV2Features(value, context, spec) {
  validateV2Spec(spec);
  if (typeof value !== 'string') throw new Error('Candidate value must be a string.');
  const points = Array.from(value), length = points.length, d = Math.max(1, length);
  let digits = 0, upper = 0, lower = 0, symbols = 0, spaces = 0, nonAscii = 0, longest = 0, run = 0, previous;
  for (const point of points) {
    const cp = point.codePointAt(0);
    digits += cp >= 48 && cp <= 57; upper += cp >= 65 && cp <= 90; lower += cp >= 97 && cp <= 122;
    symbols += cp >= 33 && cp <= 126 && !/[A-Za-z0-9]/.test(point);
    spaces += cp === 32 || cp === 9; nonAscii += cp > 127;
    run = point === previous ? run + 1 : 1; longest = Math.max(longest, run); previous = point;
  }
  const provider = spec.provider_patterns.some(pattern => new RegExp(`^(?:${pattern})$`).test(value));
  const uri = /^([a-z][a-z0-9+]*):\/\/([^/?#\s]+)/i.exec(value);
  const authority = uri?.[2] || '', at = authority.lastIndexOf('@'), userInfo = authority.slice(0, at), colon = userInfo.indexOf(':');
  const database = Boolean(uri && spec.database_schemes.includes(uri[1].toLowerCase()) && at >= 0 && colon > 0 && colon < userInfo.length - 1);
  const key = /^-----BEGIN ((?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED) )?PRIVATE KEY)-----[\s\S]+-----END \1-----$/.test(value);
  const runtime = Boolean(context?.runtimeReference || new RegExp(spec.runtime_value_pattern, 'i').test(value));
  const features = [Math.log1p(length), new Set(points).size / d, digits / d, upper / d, lower / d,
    symbols / d, spaces / d, nonAscii / d, longest / d, Number(value.includes('\n')),
    Number(Boolean(context?.credentialAssignment)), Number(Boolean(context?.credentialComparison)),
    Number(provider), Number(database), Number(key), Number(runtime)];
  if (!features.every(Number.isFinite)) throw new Error('Nonfinite v2 feature.');
  return features;
}

export function extractV2Candidates(file, spec) {
  validateV2Spec(spec);
  const source = normalizeV2Source(file.content);
  if (new TextEncoder().encode(source).length > spec.limits.max_file_bytes) throw new Error('Source-v2 file exceeds 1 MiB.');
  const candidates = [], valueLimit = spec.limits.max_value_units;
  let truncated = false;
  const add = (start, end, priority, kind) => {
    if (end <= start) return;
    if (end - start > valueLimit) { truncated = true; return; }
    if (candidates.length >= spec.limits.max_candidates_per_file * 3) { truncated = true; return; }
    const value = source.slice(start, end);
    const context = v2LiteralContext(source, start, end, spec);
    candidates.push({ start, end, value, context, kind, priority });
  };
  // Enumerate raw literals, including comments: this is a bounded lexical contract,
  // not an AST or an evaluator. Never execute or decode supplied source.
  for (let i = 0; i < source.length; i++) {
    const quote = source[i];
    if (!'\'"`'.includes(quote)) continue;
    const delimiter = source.slice(i, i + 3) === quote.repeat(3) ? quote.repeat(3) : quote;
    const start = i + delimiter.length;
    let j = start, found = false;
    while (j < source.length && j - start <= valueLimit) {
      if (source[j] === '\\') { j += 2; continue; }
      if (source.startsWith(delimiter, j)) { found = true; break; }
      if (delimiter.length === 1 && quote !== '`' && source[j] === '\n') break;
      j++;
    }
    if (!found) { if (j - start > valueLimit) truncated = true; continue; }
    // Quoted JSON/YAML keys are metadata, not value candidates.
    if (!/^\s*:/.test(source.slice(j + delimiter.length, j + delimiter.length + 32))) add(start, j, 10, 'literal');
    i = j + delimiter.length - 1;
    if (truncated) break;
  }
  // Bare scalars are enumerated for configuration files, without name-based positive filtering.
  if (file.language === 'ENV' || file.language === 'YAML' || /(?:\.env(?:\.|$)|\.ya?ml$)/i.test(file.name || '')) {
    const bare = /^(?:[ \t]*export[ \t]+)?[ \t]*[A-Za-z_][\w.-]*[ \t]*[=:][ \t]*([^\r\n"'`][^\r\n]*)/gm;
    for (const match of source.matchAll(bare)) {
      const value = match[1].replace(/[ \t]+#.*/, '').trim();
      if (!value || /^["'`]/.test(value)) continue;
      const start = match.index + match[0].lastIndexOf(match[1]) + match[1].indexOf(value);
      add(start, start + value.length, 15, 'config-scalar');
      if (truncated) break;
    }
  }
  const numeric = /\b([A-Za-z_][\w.-]*)\s*(?:=|:)\s*([-+]?\d+(?:\.\d+)?)(?=$|[\s,;)}\]])/g;
  for (const match of source.matchAll(numeric)) {
    if (v2Sensitive(match[1], spec)) {
      const start = match.index + match[0].lastIndexOf(match[2]); add(start, start + match[2].length, 15, 'numeric');
    }
  }
  for (const pattern of spec.provider_patterns) {
    for (const match of source.matchAll(new RegExp(`\\b(?:${pattern})\\b`, 'g'))) {
      add(match.index, match.index + match[0].length, 60, 'provider-format');
      if (truncated) break;
    }
  }
  for (const match of source.matchAll(/\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver):\/\/[^\s"'`<>]{1,4096}/gi)) {
    add(match.index, match.index + match[0].length, 70, 'database-uri');
  }
  for (const match of source.matchAll(/\b(?:Bearer|Basic)[ \t]+([A-Za-z0-9._~+\/-]{12,2048}={0,2})/gi)) {
    const start = match.index + match[0].indexOf(match[1]); add(start, start + match[1].length, 65, 'authorization-value');
  }
  for (const match of source.matchAll(/-----BEGIN ((?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED) )?PRIVATE KEY)-----/g)) {
    const marker = `-----END ${match[1]}-----`, body = match.index + match[0].length;
    const end = source.slice(body, body + valueLimit).indexOf(marker);
    if (end >= 0) add(match.index, body + end + marker.length, 80, 'private-marker');
  }
  const selected = [];
  for (const candidate of candidates.sort((a, b) => b.priority - a.priority || a.start - b.start)) {
    if (selected.some(other => candidate.start < other.end && other.start < candidate.end)) continue;
    if (selected.length >= spec.limits.max_candidates_per_file) { truncated = true; break; }
    selected.push(candidate);
  }
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1);
  return { truncated, candidates: selected.sort((a, b) => a.start - b.start).map(candidate => {
    let line = 0;
    while (line + 1 < starts.length && starts[line + 1] <= candidate.start) line++;
    return { ...candidate, line: line + 1, column: candidate.start - starts[line] + 1,
      features: extractV2Features(candidate.value, candidate.context, spec) };
  }) };
}

export function validateV2Model(model, spec, extractorDigest) {
  validateV2Spec(spec);
  if (model?.format_version !== 2 || model.schema_id !== spec.schema_id || model.extractor_sha256 !== extractorDigest
      || model.trained !== true || model.ready_for_browser !== true || model.approval?.trainingApproved !== true
      || model.sklearn_version !== '1.6.1' || model.input_dtype !== 'float32'
      || JSON.stringify(model.classes) !== '[0,1]'
      || JSON.stringify(model.features) !== JSON.stringify(spec.features) || model.n_estimators !== 200
      || model.trees?.length !== 200 || model.calibrated !== false) throw new Error('Incompatible or unapproved source-v2 model.');
  for (const tree of model.trees) {
    const n = tree.feature?.length;
    if (!n || !['children_left','children_right','threshold','value'].every(key => tree[key]?.length === n)) throw new Error('Incomplete source-v2 tree.');
    for (let i = 0; i < n; i++) {
      if (!Array.isArray(tree.value[i]) || tree.value[i].length !== 2 || !tree.value[i].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new Error('Invalid source-v2 probabilities.');
      if (Math.abs(tree.value[i][0] + tree.value[i][1] - 1) > 1e-10) throw new Error('Source-v2 probabilities must sum to one.');
      const left = tree.children_left[i], right = tree.children_right[i];
      if (left === -1 && right === -1) continue;
      if (!Number.isInteger(tree.feature[i]) || tree.feature[i] < 0 || tree.feature[i] >= 16
          || !Number.isFinite(tree.threshold[i]) || ![left,right].every(c => Number.isInteger(c) && c > i && c < n)) throw new Error('Invalid source-v2 split.');
    }
  }
  return model;
}

// Caller validates the model once. This function is also tested with explicitly hand-authored stumps.
export function predictV2Vector(model, values) {
  if (!Array.isArray(values) || values.length !== 16 || !values.every(v => Number.isFinite(v) && Math.abs(v) <= 3.4028234663852886e38)) throw new Error('Expected 16 finite v2 features.');
  const x = values.map(Math.fround), p = [0, 0];
  for (const tree of model.trees) {
    let node = 0;
    while (tree.children_left[node] !== -1) node = x[tree.feature[node]] <= tree.threshold[node] ? tree.children_left[node] : tree.children_right[node];
    p[0] += tree.value[node][0]; p[1] += tree.value[node][1];
  }
  const probabilities = p.map(sum => sum / model.trees.length);
  return { class: probabilities[1] > probabilities[0] ? 1 : 0, probabilities };
}
