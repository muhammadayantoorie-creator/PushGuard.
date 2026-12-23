import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { scanSource, scanSources, supportedSourceFile } from '../src/scanner.js';
import { scanReportHTML, scanReportSARIF } from '../src/scan-reports.js';
import { SOURCE_REVIEW_DRAFT } from './fixtures/source-review-draft.mjs';
import { auditReviewCorpus, blindReviewPacket, verifyReviewSubmission } from '../scripts/lib/source-review.mjs';

const cli = fileURLToPath(new URL('../scripts/pushguard.mjs', import.meta.url));
const synthetic = 'UnissuedFixture!7296';
const run = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });

test('language detection, rules and benign runtime references', () => {
  for (const extension of ['c', 'cs', 'php', 'go', 'rs', 'rb', 'sh', 'toml', 'xml', 'properties']) {
    const name = 'sample.' + extension;
    const content = extension === 'xml' ? `<password>${synthetic}</password>` : `password = "${synthetic}"`;
    assert.ok(supportedSourceFile(name));
    assert.equal(scanSource({ name, content }).findings[0].category, 'Password');
  }
  assert.equal(supportedSourceFile('file.constructor'), false);
  const token = 'hf_' + 'Z'.repeat(35);
  assert.equal(scanSource({ name: 'sample.py', content: `x = "${token}"` }).findings[0].ruleId, 'hugging-face-token');
  const azure = `Storage="AccountName=syntheticaccount;AccountKey=${'A'.repeat(86)}==;"`;
  assert.equal(scanSource({ name: 'sample.env', content: azure }).findings[0].ruleId, 'azure-storage-account-key');
  assert.equal(scanSource({ name: 'sample.sh', content: 'API_KEY=${APP_CREDENTIAL}' }).findings.length, 0);
});

test('HTML and SARIF only carry masked findings, with inert paths', () => {
  const scan = scanSources([{ name: 'src/<svg onload=alert(1)>.py', content: `password = "${synthetic}"` }]);
  const html = scanReportHTML(scan);
  assert.ok(html.includes('&lt;svg'));
  assert.ok(!html.includes('<svg') && !html.includes(synthetic));
  const sarif = scanReportSARIF(scan);
  assert.equal(sarif.version, '2.1.0');
  assert.match(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, /^src\/%3Csvg/);
  assert.ok(!JSON.stringify(sarif).includes(synthetic));
});

test('rule assembly requires literal-only credential context and lexical suppression stays narrow', () => {
  const assembly = scanSource({ name: 'sibling.cs', content: 'string dbPassword = "FreshOne" + "SecondPart9!";' });
  assert.equal(assembly.findings[0].ruleId, 'credential-static-assembly');
  assert.equal(assembly.findings[0].category, 'Database credential');
  assert.equal(scanSource({ name: 'sibling.js', content: 'const password = "PartA" + getValue();' }).findings.length, 0);
  assert.equal(scanSource({ name: 'sibling.java', content: "int password = 'A' + 'B';" }).findings.length, 0);
  assert.equal(scanSource({ name: 'sibling.js', content: 'let token = "grammar_identifier_token"; lexToken(token);' }).findings.length, 0);
  assert.equal(scanSource({ name: 'sibling.js', content: 'let token = "grammar_identifier_token"; sendAuthorization(token);' }).findings.length, 1);
  assert.equal(scanSource({ name: 'sibling.js', content: 'let accessToken = "grammar_identifier_token"; lexToken(token);' }).findings.length, 1);
});

test('review draft labels are valid UTF-16 spans and derived template families are partitioned', () => {
  assert.equal(new Set(SOURCE_REVIEW_DRAFT.map(file => file.id)).size, SOURCE_REVIEW_DRAFT.length);
  const byFamily = new Map();
  for (const file of SOURCE_REVIEW_DRAFT) {
    if (byFamily.has(file.family)) assert.equal(byFamily.get(file.family), file.split);
    byFamily.set(file.family, file.split);
    assert.equal(file.provenance.independentlyReviewed, false);
    for (const item of file.expected) {
      assert.ok(item.start >= 0 && item.start < item.end && item.end <= file.content.length);
      assert.equal(item.end - item.start, item.characterCount);
      const before = file.content.slice(0, item.start).split('\n');
      assert.deepEqual([item.line, item.column], [before.length, before.at(-1).length + 1]);
    }
  }
});

test('blind review packet hides labels and rejects absent or incomplete attestations', () => {
  const audit = auditReviewCorpus(), packet = blindReviewPacket();
  assert.equal(audit.files, 112);
  assert.equal(audit.families, 28);
  assert.equal(packet.cases.length, audit.files);
  assert.ok(packet.cases.every(item => Object.keys(item).sort().join(',') === 'extension,id,source'));
  assert.throws(() => verifyReviewSubmission({ corpusSha256: packet.corpusSha256, cases: [] }));
  assert.throws(() => verifyReviewSubmission({ corpusSha256: packet.corpusSha256,
    reviewer: 'Synthetic test assertion', independentOfAuthor: true, cases: [] }));
});

test('pre-commit reads the Git index, applies an expiring exception and keeps the masked finding', () => {
  const root = mkdtempSync(join(tmpdir(), 'pushguard-test-'));
  try {
    assert.equal(run('git', ['init', '-q'], root).status, 0);
    writeFileSync(join(root, 'fixture.py'), `password = "${synthetic}"\n`);
    assert.equal(run('git', ['add', '--', 'fixture.py'], root).status, 0);
    writeFileSync(join(root, 'fixture.py'), 'description = "benign working copy"\n');
    const blocked = run(process.execPath, [cli, '--staged'], root);
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.ok(!blocked.stdout.includes(synthetic));
    const finding = JSON.parse(blocked.stdout).findings[0];
    assert.equal(finding.severity, 'High');
    writeFileSync(join(root, 'policy.json'), JSON.stringify({ exceptions: [{
      file: 'fixture.py', line: 1, rule: finding.ruleId, reason: 'Synthetic policy fixture', expires: '2099-01-01',
    }] }));
    const waived = run(process.execPath, [cli, '--staged', '--policy', 'policy.json'], root);
    assert.equal(waived.status, 0, waived.stderr);
    assert.equal(JSON.parse(waived.stdout).findings.length, 1);
    writeFileSync(join(root, 'policy.json'), JSON.stringify({ exceptions: [{
      file: 'fixture.py', line: 1, rule: finding.ruleId, reason: 'Expired synthetic policy fixture', expires: '2000-01-01',
    }] }));
    assert.equal(run(process.execPath, [cli, '--staged', '--policy', 'policy.json'], root).status, 1);
    assert.equal(run('git', ['add', '--', 'fixture.py'], root).status, 0);
    assert.equal(run(process.execPath, [cli, '--staged'], root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ZIP scanner accepts a safe archive and rejects traversal and oversized entries', () => {
  const root = mkdtempSync(join(tmpdir(), 'pushguard-zip-'));
  const python = process.env.PUSHGUARD_TEST_PYTHON || 'python';
  try {
    for (const [entry, content, expected] of [
      ['src/publish.py', `password = "${synthetic}"`, 0],
      ['../escape.py', 'a', 2],
      ['long.py', 'a'.repeat(2), 2],
    ]) {
      const code = 'from zipfile import ZipFile, ZIP_DEFLATED\nimport sys\nwith ZipFile("example.zip","w",ZIP_DEFLATED) as z:\n z.writestr(sys.argv[1],sys.argv[2] * (600000 if sys.argv[1]=="long.py" else 1))';
      const setup = run(python, ['-c', code, entry, content], root);
      assert.equal(setup.status, 0, setup.stderr);
      const result = run(process.execPath, [cli, 'example.zip', '--python', python], root);
      assert.equal(result.status, expected, result.stderr);
      if (expected === 0) {
        assert.equal(JSON.parse(result.stdout).findings.length, 1);
        assert.ok(!result.stdout.includes(synthetic));
      } else assert.equal(result.stdout, '');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('installed pre-commit hook blocks a staged secret and permits a benign commit', () => {
  const root = mkdtempSync(join(tmpdir(), 'pushguard-hook-e2e-'));
  try {
    const pushguardHome = fileURLToPath(new URL('../', import.meta.url));
    const env = { ...process.env, PUSHGUARD_HOME: pushguardHome, PUSHGUARD_POLICY: '' };
    const git = (...args) => spawnSync('git', ['-c', 'user.name=PushGuard fixture', '-c',
      'user.email=fixture@example.invalid', '-c', 'core.hooksPath=.git/hooks', ...args],
    { cwd: root, env, encoding: 'utf8', windowsHide: true });
    assert.equal(git('init', '-q').status, 0);
    const hook = join(root, '.git', 'hooks', 'pre-commit');
    copyFileSync(join(pushguardHome, 'integrations', 'git', 'pre-commit'), hook);
    chmodSync(hook, 0o755);
    writeFileSync(join(root, 'hook.py'), `password = "${synthetic}"\n`);
    assert.equal(git('add', '--', 'hook.py').status, 0);
    const blocked = git('commit', '-m', 'blocked synthetic fixture');
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.match(blocked.stdout + blocked.stderr, /REDACTED/);
    assert.ok(!(blocked.stdout + blocked.stderr).includes(synthetic));
    assert.notEqual(git('rev-parse', '--verify', 'HEAD').status, 0);
    writeFileSync(join(root, 'hook.py'), 'name = "ordinary example"\n');
    assert.equal(git('add', '--', 'hook.py').status, 0);
    assert.equal(git('commit', '-m', 'benign fixture').status, 0);
    assert.equal(git('rev-parse', '--verify', 'HEAD').status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
