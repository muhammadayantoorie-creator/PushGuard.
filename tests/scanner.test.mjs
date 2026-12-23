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
test('historical challenge matches all frozen annotations without RF scores', () => {
  const score = evaluateSourceCorpus(SOURCE_CHALLENGE, scanSource);
  assert.equal(score.truePositives, 13);
  assert.equal(score.falsePositives, 0);
  assert.equal(score.falseNegatives, 0);
  assert.equal(score.precision, 1);
  assert.equal(score.recall, 1);
  assert.equal(score.f1, 1);
  assert.equal(score.modelAppliedToSource, false);
});

const pythonAliasFindings = content => scanSource({ name: 'alias.py', content }).findings
  .filter(finding => finding.ruleId === 'python-password-alias');

test('Python alias chains preserve original UTF-16 source location and masking', () => {
  const content = 'import os\r\na = "synthetic-\u{1f512}-fixture!"\r\nb = a\r\nc = b\r\nlogin("demo", c)';
  const [finding] = pythonAliasFindings(content);
  assert.equal(finding.line, 2);
  assert.equal(finding.column, 6);
  assert.equal(finding.characterCount, 'synthetic-\u{1f512}-fixture!'.length);
  assert.equal(finding.maskedValue, '[REDACTED]');
  assert.equal(finding.severity, 'Medium');
  assert.ok(!JSON.stringify(finding).includes('synthetic-'));
});

test('Python alias copies preserve the old origin after a separate name is reassigned', () => {
  const source = 'a = "firstFixture!"\nb = a\na = "secondFixture!"\nlogin("demo", b)';
  assert.equal(pythonAliasFindings(source)[0].line, 1);
  assert.equal(pythonAliasFindings(source.replace('demo", b', 'demo", a'))[0].line, 3);
  assert.equal(pythonAliasFindings('a = "fixture!"\na = unresolved\nlogin("demo", a)').length, 0);
  assert.equal(pythonAliasFindings('a = "fixture!"\na = getenv("APP")\nlogin("demo", a)').length, 0);
  assert.equal(pythonAliasFindings('a = "fixture!"\na = "your_password"\nlogin("demo", a)').length, 0);
});

test('Python alias analysis stops at scopes, ambiguous uses, and shadowed sinks', () => {
  for (const content of [
    'p = "fixture!"\ndef nested():\n    login("demo", p)',
    'p = "fixture!"\nif enabled:\n    p = other\nlogin("demo", p)',
    'p = "fixture!"\n"""\nlogin("demo", p)\n"""',
    'p = "fixture!"\nlogin = unrelated\nlogin("demo", p)',
    'import login\np = "fixture!"\nlogin("demo", p)',
    'def login(user, note): pass\np = "fixture!"\nlogin("demo", p)',
    'p = "fixture!"\nservice.login("demo", p)',
    'p = "fixture!"\nlogin(p, "not-an-alias")',
    'p = "fixture!"\nlogin("demo", note=p)',
    'p = "fixture!"\nlogin(username="demo", p)',
    'p = "fixture!"\n# login("demo", p)\nprint(p)',
    'p = "fixture!" + get_secret()\nlogin("demo", p)',
  ]) assert.equal(pythonAliasFindings(content).length, 0, content);
});

test('Python alias supports bounded literal concatenation without evaluating code', () => {
  const content = 'piece = "first!" + "second!"\nretained = piece\nauthenticate(username="demo", password=retained)';
  const [finding] = pythonAliasFindings(content);
  const raw = 'first!" + "second!';
  assert.equal(finding.line, 1);
  assert.equal(finding.column, 10);
  assert.equal(finding.characterCount, raw.length);
  assert.ok(!JSON.stringify(finding).includes(raw));
  assert.equal(pythonAliasFindings('p = "a" + "b" + "c" + "d" + "e" + "f" + "g"\nlogin("demo", p)').length, 0);
});

test('Python alias bounds limit copy depth and prefix size', () => {
  const copies = Array.from({ length: 9 }, (_, i) => `a${i + 1} = a${i}`).join('\n');
  assert.equal(pythonAliasFindings(`a0 = "fixture!"\n${copies}\nlogin("demo", a9)`).length, 0);
  assert.equal(pythonAliasFindings(`p = "fixture!"\n${'# boundary\n'.repeat(256)}login("demo", p)`).length, 0);
  assert.equal(pythonAliasFindings(`p = "fixture!"\n${('#'+'x'.repeat(200)+'\n').repeat(164)}login("demo", p)`).length, 0);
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
