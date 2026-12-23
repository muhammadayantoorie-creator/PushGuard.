// Only exercises the bundled fabricated challenge. Native tool output is never printed.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { SOURCE_REVIEW_DRAFT } from '../tests/fixtures/source-review-draft.mjs';
import { evaluationReview } from './lib/source-review.mjs';

const corpus = SOURCE_REVIEW_DRAFT.filter(file => file.split === 'challenge');
const names = new Map(corpus.map(file => [file.name, file.id]));
const root = fileURLToPath(new URL('../', import.meta.url));
const corpusDigest = createHash('sha256').update(JSON.stringify(corpus)).digest('hex');
const expected = new Set(corpus.flatMap(file => file.expected.map(item => `${file.id}:${item.line}`)));
const independentReview = await evaluationReview();
const temporary = await mkdtemp(join(tmpdir(), 'pushguard-bench-'));
const source = join(temporary, 'corpus');
const gitleaksReport = join(temporary, 'gitleaks.json');

function exec(executable, args) {
  return spawnSync(executable, args, { cwd: temporary, encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024, timeout: 120000, windowsHide: true });
}
function score(positions) {
  const actual = new Set();
  for (const [file, line] of positions) {
    const id = names.get(basename(String(file).replaceAll('\\', '/')));
    if (!id || !Number.isInteger(line) || line < 1) throw new Error('Invalid benchmark coordinate.');
    actual.add(`${id}:${line}`);
  }
  const tp = [...actual].filter(key => expected.has(key)).length;
  const fp = actual.size - tp, fn = expected.size - tp;
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp / expected.size,
    f1: 2 * tp / (2 * tp + fp + fn) };
}
const tools = [
  { name: 'PushGuard', executable: process.execPath, versionArgs: ['--version'],
    args: [join(root, 'scripts/pushguard.mjs'), source, '--fail-on', 'none'],
    configuration: 'Current working tree, hybrid source model at default threshold',
    positions: stdout => JSON.parse(stdout).findings.map(item => [item.fileName, item.line]) },
  { name: 'Gitleaks', executable: 'gitleaks', versionArgs: ['version'],
    args: ['dir', source, '--redact=100', '--report-format=json', '--report-path', gitleaksReport, '--exit-code=0'],
    configuration: 'Filesystem, default detector config, full redaction',
    positions: async () => (JSON.parse(await readFile(gitleaksReport, 'utf8')) ?? []).map(item => [item.File, item.StartLine]) },
  { name: 'TruffleHog', executable: 'trufflehog', versionArgs: ['--version'],
    args: ['filesystem', source, '--json', '--no-verification', '--no-update', '--fail-on-scan-errors', '--results=unverified,unknown'],
    configuration: 'Filesystem, no verification or updates, unverified and unknown results',
    positions: stdout => stdout.split('\n').filter(line => line.trim()).map(line => {
      const item = JSON.parse(line).SourceMetadata.Data.Filesystem;
      return [item.file, item.line];
    }) },
  { name: 'detect-secrets', executable: 'detect-secrets', versionArgs: ['--version'],
    args: ['scan', source, '--all-files', '--no-verify'], configuration: 'Filesystem, default plugins, verification disabled',
    positions: stdout => Object.entries(JSON.parse(stdout).results)
      .flatMap(([file, findings]) => findings.map(item => [file, item.line_number])) },
];

try {
  await mkdir(source);
  for (const file of corpus) await writeFile(join(source, file.name), file.content + '\n', { flag: 'wx' });
  const results = [];
  for (const tool of tools) {
    const version = exec(tool.executable, tool.versionArgs);
    if (version.error?.code === 'ENOENT') {
      results.push({ tool: tool.name, status: 'unavailable' });
      continue;
    }
    if (version.status !== 0) {
      results.push({ tool: tool.name, status: 'version-probe-failed' });
      continue;
    }
    const start = performance.now();
    const run = exec(tool.executable, tool.args);
    const elapsedMs = Number((performance.now() - start).toFixed(1));
    try {
      if (run.status !== 0) throw new Error('Tool run failed');
      const positions = await tool.positions(run.stdout);
      results.push({ tool: tool.name, status: 'measured', version: (version.stdout || version.stderr).trim(),
        configuration: tool.configuration, elapsedMs, ...score(positions) });
    } catch {
      results.push({ tool: tool.name, status: 'scan-or-output-validation-failed' });
    }
  }
  console.log(JSON.stringify({ corpusDigest, scope: independentReview ? 'Synthetic challenge with submitted reviewer attestation.'
    : 'Unreviewed synthetic challenge only', independentReview, files: corpus.length,
    unit: 'Unique anonymized file and one-based start line, categories ignored',
    timing: 'Single local wall-clock run per available tool, including process startup',
    results }, null, 2));
} finally {
  await rm(temporary, { recursive: true, force: true });
}
