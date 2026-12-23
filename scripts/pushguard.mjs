#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { lstat, mkdtemp, open, opendir, realpath, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, matchesGlob, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { SCANNER_VERSION, SCAN_LIMITS, maskedScanReport, scanReportCSV, supportedSourceFile } from '../src/scanner.js';
import { scanReportHTML, scanReportSARIF } from '../src/scan-reports.js';
import { loadLocalScanner } from './lib/local-engine.mjs';

const priorities = ['low', 'medium', 'high', 'critical'];
const excludedFolders = new Set(['.git', 'node_modules', '.venv', 'venv', 'vendor', '__pycache__']);
const decoder = new TextDecoder('utf-8', { fatal: true });
const configured = parseArgs({ allowPositionals: true, options: {
  staged: { type: 'boolean' }, base: { type: 'string' }, exclude: { type: 'string', multiple: true },
  format: { type: 'string', default: 'json' }, 'fail-on': { type: 'string' }, policy: { type: 'string' },
  'max-files': { type: 'string', default: '2000' }, 'max-mib': { type: 'string', default: '24' },
  python: { type: 'string', default: 'python' }, help: { type: 'boolean' },
} });
const { values, positionals } = configured;
const renderers = {
  json: scan => JSON.stringify(maskedScanReport(scan), null, 2),
  csv: scanReportCSV, sarif: scan => JSON.stringify(scanReportSARIF(scan), null, 2), html: scanReportHTML,
};

function limit(name, max) {
  const value = Number(values[name]);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error('Invalid resource limit.');
  return value;
}
function accepted(path) {
  return !path.split('/').some(part => excludedFolders.has(part.toLowerCase()))
    && !values.exclude?.some(pattern => matchesGlob(path, pattern)) && supportedSourceFile(path);
}
function capture(executable, args, cwd, maxBuffer) {
  try {
    return execFileSync(executable, args, { cwd, maxBuffer, timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch {
    throw new Error('A required Git or ZIP operation failed or exceeded its limits.');
  }
}
function decode(bytes) {
  try {
    const content = decoder.decode(bytes);
    return content.includes('\0') ? null : content;
  } catch {
    return null;
  }
}
async function readBounded(path, limitBytes) {
  const file = await open(path, 'r');
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size > limitBytes) throw new Error('A source or policy file exceeds its limits.');
    const bytes = Buffer.alloc(stats.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== stats.size) throw new Error('A file changed while being read.');
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}
async function* walk(folder, root, state) {
  for await (const entry of await opendir(folder)) {
    if (++state.visited > 20000) throw new Error('Directory entry limit exceeded.');
    const path = join(folder, entry.name);
    if (entry.isSymbolicLink() || excludedFolders.has(entry.name.toLowerCase())) continue;
    const rel = relative(root, path).split(sep).join('/');
    if (values.exclude?.some(pattern => matchesGlob(rel, pattern))) continue;
    if (!entry.isDirectory() && (!entry.isFile() || !accepted(rel))) continue;
    const actual = await realpath(path);
    const within = relative(root, actual);
    if (!within || within === '..' || within.startsWith('..' + sep) || isAbsolute(within) || (await lstat(path)).isSymbolicLink()) continue;
    if (entry.isDirectory()) yield* walk(actual, root, state);
    else yield { name: rel, bytes: await readBounded(actual, SCAN_LIMITS.maxFileBytes) };
  }
}
function* gitSources(cwd) {
  const args = ['diff', '--name-only', '--diff-filter=ACMRT', '--no-renames', '-z'];
  if (values.staged) args.push('--cached');
  else {
    if (!/^[a-fA-F0-9]{40}$/.test(values.base)) throw new Error('--base requires a full commit SHA.');
    args.push(values.base, 'HEAD');
  }
  const listing = capture('git', [...args, '--'], cwd, 4 * 1024 * 1024);
  const names = decoder.decode(listing).split('\0').filter(Boolean);
  for (const name of names) {
    if (!accepted(name)) continue;
    const entry = values.staged
      ? capture('git', ['--literal-pathspecs', 'ls-files', '-s', '-z', '--', name], cwd, 4096)
      : capture('git', ['--literal-pathspecs', 'ls-tree', '-z', 'HEAD', '--', name], cwd, 4096);
    const match = /^100(?:644|755) (?:blob )?([a-f0-9]{40,64})(?: 0)?\t/.exec(entry.toString('ascii'));
    if (!match) continue;
    yield { name, bytes: capture('git', ['cat-file', 'blob', match[1]], cwd, SCAN_LIMITS.maxFileBytes + 1) };
  }
}
function* zipSources(path, maxBytes) {
  const helper = fileURLToPath(new URL('./lib/zip_source.py', import.meta.url));
  const output = capture(values.python, [helper, path, String(maxBytes)], undefined, 8 * maxBytes);
  for (const line of output.toString('utf8').split('\n')) {
    if (!line) continue;
    const { name, encoded, oversized } = JSON.parse(line);
    if (!accepted(name)) continue;
    if (oversized) throw new Error('A ZIP source entry exceeds the per-file limit.');
    yield { name, bytes: Buffer.from(encoded, 'base64') };
  }
}
async function* githubSources(repository, maxBytes) {
  const match = /^https:\/\/github\.com\/([\w-]{1,39})\/([\w.-]{1,100})\/?$/i.exec(repository);
  if (!match || ['.', '..'].includes(match[2])) throw new Error('Enter a public GitHub repository URL.');
  const temporary = await mkdtemp(join(tmpdir(), 'pushguard-github-'));
  const destination = join(temporary, 'public.zip');
  try {
    const response = await fetch(`https://codeload.github.com/${match[1]}/${match[2].replace(/\.git$/i, '')}/zip/HEAD`,
      { redirect: 'error', signal: AbortSignal.timeout(30000), credentials: 'omit' });
    if (!response.ok || !response.body) throw new Error('Public GitHub archive unavailable.');
    const output = await open(destination, 'wx', 0o600);
    try {
      let size = 0;
      for await (const bytes of response.body) {
        size += bytes.length;
        if (size > 64 * 1048576) throw new Error('GitHub archive exceeds download limits.');
        await output.writeFile(bytes);
      }
    } finally {
      await output.close();
    }
    yield* zipSources(destination, maxBytes);
  } finally {
    await rm(destination, { force: true });
    await rmdir(temporary);
  }
}
async function getPolicy() {
  if (!values.policy) return {};
  const policy = JSON.parse(decoder.decode(await readBounded(resolve(values.policy), 1048576)));
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) throw new Error('Invalid policy configuration.');
  for (const exception of policy.exceptions ?? []) {
    if (!(typeof exception.file === 'string' && typeof exception.rule === 'string' && Number.isInteger(exception.line)
        && exception.line > 0 && typeof exception.reason === 'string' && exception.reason.trim()
        && /^\d{4}-\d\d-\d\d$/.test(exception.expires) && Number.isFinite(Date.parse(exception.expires)))) {
      throw new Error('Exception requires file, rule, line, reason and an expiry date.');
    }
  }
  return policy;
}
async function main() {
  if (values.help) {
    console.log('Usage: node scripts/pushguard.mjs [directory|file|archive.zip|public GitHub URL] [--staged|--base SHA] [--exclude GLOB] [--format json|csv|html|sarif] [--fail-on none|low|medium|high|critical] [--policy FILE] [--max-files N] [--max-mib N] [--python PATH]');
    return;
  }
  if (positionals.length > 1 || values.staged && values.base || !Object.hasOwn(renderers, values.format)) throw new Error('Invalid scan options.');
  const remote = /^https:\/\//i.test(positionals[0] || '');
  if (remote && (values.staged || values.base)) throw new Error('Git index and commit scans require a local repository.');
  const target = resolve(positionals[0] || '.');
  const input = remote ? null : await lstat(target);
  const policy = await getPolicy();
  const threshold = values['fail-on'] ?? policy.failOn ?? (values.staged || values.base ? 'high' : 'none');
  if (threshold !== 'none' && !priorities.includes(threshold)) throw new Error('Invalid severity policy.');
  const maxBytes = limit('max-mib', 64) * 1048576;
  const maxFiles = limit('max-files', 10000);
  const selected = [];
  let selectedBytes = 0, skipped = 0;
  let sources;
  if (input?.isSymbolicLink()) throw new Error('Choose a regular file or directory.');
  if (remote) {
    sources = githubSources(positionals[0], maxBytes);
  } else if (values.staged || values.base) {
    const repo = capture('git', ['rev-parse', '--show-toplevel'], target, 65536).toString('utf8').trimEnd();
    sources = gitSources(repo);
  } else if (input.isDirectory()) {
    const root = await realpath(target);
    sources = walk(root, root, { visited: 0 });
  } else if (input.isFile() && target.toLowerCase().endsWith('.zip')) {
    sources = zipSources(target, maxBytes);
  } else if (input.isFile() && accepted(basename(target))) {
    sources = [{ name: basename(target), bytes: await readBounded(target, SCAN_LIMITS.maxFileBytes) }];
  } else throw new Error('Choose a supported source file, directory or ZIP.');
  for await (const { name, bytes } of sources) {
    const content = decode(bytes);
    if (content === null) { skipped++; continue; }
    if (bytes.length > SCAN_LIMITS.maxFileBytes || selected.length >= maxFiles || selectedBytes + bytes.length > maxBytes) {
      throw new Error('Source input exceeds configured limits. Scan a smaller set.');
    }
    selected.push({ id: `file-${selected.length + 1}`, name, content, bytes: bytes.length });
    selectedBytes += bytes.length;
  }
  const scan = await loadLocalScanner();
  const start = performance.now();
  const all = { engine: SCANNER_VERSION, modelAppliedToSource: false, files: [], findings: [], severityCounts: {},
    totalBytes: 0, totalLines: 0, sourcePreprocessing: null, truncated: false,
    limitations: ['Potential exposures only. Findings do not establish that a credential is live.'] };
  let batch = [], batchBytes = 0;
  function flush() {
    if (!batch.length) return;
    const result = scan(batch);
    all.engine = result.engine;
    all.files.push(...result.files);
    all.findings.push(...result.findings);
    all.totalBytes += result.totalBytes;
    all.totalLines += result.totalLines;
    all.truncated ||= result.truncated;
    all.modelAppliedToSource ||= result.modelAppliedToSource;
    const current = result.sourcePreprocessing;
    all.sourcePreprocessing ??= { ...current, candidatesPrepared: 0, candidatesClassified: 0 };
    all.sourcePreprocessing.candidatesPrepared += current.candidatesPrepared;
    all.sourcePreprocessing.candidatesClassified += current.candidatesClassified;
    all.sourcePreprocessing.candidateTruncation ||= current.candidateTruncation;
    all.limitations = result.limitations.slice();
    batch = [];
    batchBytes = 0;
  }
  for (const file of selected) {
    if (batch.length >= SCAN_LIMITS.maxFiles || batchBytes + file.bytes > SCAN_LIMITS.maxTotalBytes) flush();
    batch.push(file);
    batchBytes += file.bytes;
  }
  flush();
  const levels = ['Critical', 'High', 'Medium', 'Low'];
  all.severityCounts = Object.fromEntries(levels.map(level => [level, all.findings.filter(f => f.severity === level).length]));
  all.durationMs = Math.round(performance.now() - start);
  const today = new Date().toISOString().slice(0, 10);
  const waived = new Set();
  for (const finding of all.findings) {
    if (policy.exceptions?.some(item => today <= item.expires && item.file === finding.fileName
      && item.line === finding.line && item.rule === finding.ruleId)) waived.add(finding.id);
  }
  process.stdout.write(renderers[values.format](all) + '\n');
  if (skipped) console.error(`PushGuard skipped ${skipped} binary or non-UTF-8 source files.`);
  if (waived.size) console.error(`PushGuard applied ${waived.size} reviewed exception(s). Findings remain in the report.`);
  if (all.truncated || ((values.staged || values.base) && skipped)) process.exitCode = 2;
  else if (threshold !== 'none' && all.findings.some(f => !waived.has(f.id)
    && priorities.indexOf(f.severity.toLowerCase()) >= priorities.indexOf(threshold))) process.exitCode = 1;
}

try { await main(); }
catch (error) {
  // Never forward child stderr or parser input.
  console.error(error instanceof SyntaxError ? 'PushGuard could not parse its configuration.' :
    'PushGuard could not complete the scan. Check input, resource limits, options and required tools.');
  process.exitCode = 2;
}
