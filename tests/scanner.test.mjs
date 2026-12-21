import assert from 'node:assert/strict';
import test from 'node:test';
import { scanSource, scanSources, supportedSourceFile, sourceLanguage, maskedScanReport, scanReportCSV, SCAN_LIMITS } from '../src/scanner.js';
import { SOURCE_DEMOS } from '../src/scan-demos.js';
import { SCANNER_CORPUS } from './fixtures/scanner-corpus.mjs';
import { SOURCE_DEVELOPMENT, SOURCE_CHALLENGE } from './fixtures/source-challenges.mjs';
import { evaluateSourceCorpus } from '../scripts/lib/source-metrics.mjs';

for (const fixture of SCANNER_CORPUS) {
  test(`source fixture: ${fixture.id}`, () => {
    const result = scanSource(fixture);
    assert.deepEqual(result.findings.map(f => ({ line: f.line, category: f.category })), fixture.expected);
    assert.equal(result.findings.every(f => f.modelProbability === null), true);
  });
}
test('all languages and ENV variants are recognized; unknown files are rejected', () => {
  for (const name of ['a.py','a.js','a.ts','A.java','a.cpp','a.hpp','a.json','a.yaml','.env','.env.production','config.env.local']) assert.equal(supportedSourceFile(name), true, name);
  for (const name of ['a.exe','a.zip','a.png','a.pdf','a.txt']) assert.equal(supportedSourceFile(name), false, name);
  assert.equal(sourceLanguage('pasted-code', 'DB_PASSWORD=foo'), 'ENV');
  assert.equal(sourceLanguage('pasted-code', 'password: foo'), 'YAML');
});
test('provider-specific findings are not duplicated by generic assignment or authorization rules', () => {
  const value = 'ghp_' + 'SYNTHETICFIXTURE1234567890ABCDEFGH';
  const result = scanSource({ name: 'a.py', content: `token="${value}"\ntoken="${value}"` });
  assert.equal(result.findings.length, 2);
  assert.equal(result.findings.every(f => f.ruleId === 'github-token'), true);
});
test('findings and both report formats contain no raw credential or source text', () => {
  const raw = 'PgPrivateFixtureNoReport47!';
  const result = scanSources([{ name: 'safe.py', content: `password="${raw}"` }]);
  for (const data of [JSON.stringify(result), JSON.stringify(maskedScanReport(result)), scanReportCSV(result)]) {
    assert.equal(data.includes(raw), false);
    assert.equal(data.includes('password='), false);
    assert.equal(data.includes('[REDACTED]'), true);
  }
  assert.equal(maskedScanReport(result).modelAppliedToSource, false);
});
test('CSV protects formulas and quotes in untrusted file names', () => {
  const result = scanSources([{name: '=HYPERLINK("bad").py',content:'password="PgSynthetic47!"'}]);
  const csv = scanReportCSV(result);
  assert.equal(csv.includes('"\'=HYPERLINK(""bad"").py"'), true);
  assert.equal(JSON.stringify(maskedScanReport(result)).includes('PgSynthetic47!'), false);
});
test('file, batch, binary and finding limits are enforced', () => {
  assert.throws(() => scanSources([]));
  assert.throws(() => scanSources(Array(21).fill({name:'a.py',content:''})));
  assert.throws(() => scanSource({name:'a.py',content:'a'.repeat(SCAN_LIMITS.maxFileBytes + 1)}));
  assert.throws(() => scanSources(Array(6).fill({name:'a.py',content:'a'.repeat(SCAN_LIMITS.maxFileBytes)})));
  assert.throws(() => scanSource({name:'a.py',content:'abc\0def'}));
  const limited = scanSource({name:'a.py',content:'password="PgSynthetic47!"\n'.repeat(510)});
  assert.equal(limited.findings.length, 500); assert.equal(limited.truncated, true);
});
test('synthetic demos are deterministic; the clean demo has no matches', () => {
  const counts = SOURCE_DEMOS.map(d => scanSources(d.files).findings.length);
  assert.deepEqual(counts, [3, 2, 2, 1, 0, 3]);
  JSON.parse(SOURCE_DEMOS.find(d=>d.id==='private-demo').files[0].content);
});
test('columns and multiline locations are one-based and secrets remain masked', () => {
  const result = scanSource({name:'a.py',content:'  password = "PgSynthetic47!"\n'});
  assert.equal(result.findings[0].column, 15);
  assert.equal(result.findings[0].line, 1);
  assert.equal(result.findings[0].endLine, 1);
  assert.equal(scanSource({name:'empty.py',content:''}).file.lineCount, 0);
});
test('each supported provider-format rule and authorization scheme is exercised', () => {
  const fixtures = [
    ['AKIA' + 'SYNTHETIC0000000', 'aws-access-id'],
    ['glpat-' + 'SYNTHETICDEMO0000000000', 'gitlab-token'],
    ['xoxb-' + 'SYNTHETIC-DEMO-0000000000', 'slack-token'],
    ['sk_test_' + 'SYNTHETIC0000000000', 'stripe-key'],
    ['AIza' + 'SYNTHETIC' + '0'.repeat(26), 'google-key'],
    ['sk-proj-' + 'SYNTHETIC_DEMO_TOKEN_0000000', 'prefixed-api-key'],
    ['npm_' + 'SYNTHETICDEMO00000000000000000000', 'npm-token'],
    ['eyJSYNTHETICDEMO.c3ludGhldGljZGVtbw.ZHVtbXlzaWduYXR1cmU', 'jwt-format'],
    ['Basic c3ludGhldGljOmRlbW8=', 'authorization-literal'],
  ];
  for (const [value, rule] of fixtures) {
    const result = scanSource({name:'fixture.js',content:`const value = "${value}";`});
    assert.equal(result.findings.length, 1, rule);
    assert.equal(result.findings[0].ruleId, rule);
  }
});
test('semicolon database connection strings and global truncation are explicit', () => {
  const result = scanSource({name:'fixture.java',content:'String connection = "Server=localhost;Database=demo;Password=PgSynthetic47!";'});
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].category, 'Database credential');
  const large = scanSources(Array.from({length:3}, (_,i)=>({id:`file-${i}`,name:`${i}.py`,content:'password="PgSynthetic47!"\n'.repeat(500)})));
  assert.equal(large.findings.length, 1000);
  assert.equal(large.truncated, true);
  assert.equal(large.files[2].findingsTruncated, true);
});
for (const fixture of SOURCE_DEVELOPMENT) {
  test(`password investigation regression: ${fixture.id}`, () => {
    const score = evaluateSourceCorpus([fixture], scanSource);
    assert.equal(score.falsePositives, 0);
    assert.equal(score.falseNegatives, 0);
  });
}
test('challenge metrics report known misses and false positives without presenting RF scores', () => {
  const score = evaluateSourceCorpus(SOURCE_CHALLENGE, scanSource);
  assert.equal(score.truePositives, 10);
  assert.equal(score.falsePositives, 1);
  assert.equal(score.falseNegatives, 3);
  assert.equal(score.precision, 10 / 11);
  assert.equal(score.recall, 10 / 13);
  assert.equal(score.f1, 20 / 24);
  assert.equal(score.modelAppliedToSource, false);
  assert.deepEqual(score.results.filter(row => row.falseNegatives).map(row => row.id),
    ['known-miss-concatenation', 'known-miss-alias', 'known-miss-char-array']);
});
test('safe context metadata and reports do not expose raw code or passwords', () => {
  const raw = 'PgContextRegression82!';
  const result = scanSources([{ name:'a.py',content:`# surrounding context\nif password == "${raw}":\n    authorize()\n` }]);
  assert.equal(result.findings[0].sourceContext.kind, 'Literal comparison');
  assert.equal(result.findings[0].modelProbability, null);
  assert.equal(JSON.stringify(result).includes(raw), false);
  assert.equal(JSON.stringify(maskedScanReport(result)).includes('authorize()'), false);
});
test('inequality password guards are credential comparisons, not assignments', () => {
  const result = scanSource({name:'login.js',content:'if (password !== "PgGuardNeverLive82!") deny();'});
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].ruleId, 'credential-comparison');
});
test('parenthesized numeric and bracket-comparison literals retain exact locations', () => {
  const result = scanSource({name:'login.py',content:'password = (123456)\nif cfg["password"] != "PgBracketGuard82!": deny()'});
  assert.equal(result.findings.length, 2);
  assert.equal(result.findings[0].characterCount, 6);
  assert.equal(result.findings[1].sourceContext.kind, 'Literal comparison');
});
test('database connection metadata on the preceding line does not reclassify an ordinary password', () => {
  const result = scanSource({name:'config.py',content:'info = "Server=localhost;Database=demo"\npassword="PgOrdinary82!"'});
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].category, 'Password');
});
