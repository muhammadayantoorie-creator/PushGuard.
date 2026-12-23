import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function exerciseScanner({ page, context, artifacts }) {
  const sourceSecret = 'PgBrowserFixture!47NeverLive';
  const complete = () => page.waitForFunction(() => document.querySelector('#scan-status').textContent.startsWith('Scan complete'));
  const scan = async () => { await page.locator('#run-scan').click(); await complete(); };
  await page.locator('#view-scan').click();
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.locator('#run-scan').click();
  assert.match(await page.locator('#scan-error').innerText(), /Paste source code/);
  await page.locator('#source-name').fill('review.py');
  await page.locator('#source-code').fill(`# synthetic fixture\npassword = "${sourceSecret}"\nAPI_KEY = os.getenv("API_KEY")\n`);
  assert.ok(await page.locator('#source-highlight .syntax-string').count());
  await page.locator('#theme-toggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.locator('#theme-toggle').click();
  const requests = [];
  const requestListener = request => { if (/^https?:/.test(request.url())) requests.push(request.url()); };
  context.on('request', requestListener);
  await context.setOffline(true);
  try {
    await scan();
    assert.equal(await page.locator('.finding-card').count(), 1);
    assert.equal(await page.locator('#stat-files').innerText(), '1');
    assert.equal(await page.locator('#stat-findings').innerText(), '1');
    assert.match(await page.locator('.finding-location').innerText(), /review.py/);
    assert.match(await page.locator('.finding-location').innerText(), /Line 2/);
    assert.equal((await page.locator('#scan-results-panel').innerText()).includes(sourceSecret), false);
    assert.match(await page.locator('.unavailable-probability').innerText(), /credential probability.*uncalibrated/);
    let downloaded = page.waitForEvent('download');
    await page.locator('#report-json').click();
    await (await downloaded).saveAs(join(artifacts, 'source-report.json'));
    const json = await readFile(join(artifacts, 'source-report.json'), 'utf8');
    assert.equal(json.includes(sourceSecret), false);
    assert.equal(json.includes('password ='), false);
    const report = JSON.parse(json);
    assert.equal(report.modelAppliedToSource, true);
    assert.equal(report.sourcePreprocessing.schemaId, 'pushguard-source-v2');
    assert.ok(report.sourcePreprocessing.candidatesPrepared >= 1);
    assert.equal(report.sourcePreprocessing.candidatesClassified, report.sourcePreprocessing.candidatesPrepared);
    assert.equal(report.sourcePreprocessing.calibrated, false);
    assert.equal(report.sourcePreprocessing.modelStatus, 'trained-source-v2');
    const probability = report.findings[0].modelProbability;
    assert.ok(typeof probability === 'number' && probability > 0 && probability <= 1);
    assert.match(await page.locator('.unavailable-probability').innerText(), new RegExp((probability * 100).toFixed(2) + '%'));
    assert.equal(report.findings[0].line, 2);
    downloaded = page.waitForEvent('download');
    await page.locator('#report-csv').click();
    await (await downloaded).saveAs(join(artifacts, 'source-report.csv'));
    assert.equal((await readFile(join(artifacts, 'source-report.csv'), 'utf8')).includes(sourceSecret), false);
    assert.match(await readFile(join(artifacts, 'source-report.csv'), 'utf8'), /Uncalibrated/);
    for (const type of ['html', 'sarif']) {
      const exportPath = join(artifacts, `source-report.${type}`);
      const download = page.waitForEvent('download');
      await page.locator(`#report-${type}`).click();
      await (await download).saveAs(exportPath);
      const output = await readFile(exportPath, 'utf8');
      assert.ok(!output.includes(sourceSecret));
      assert.match(output, /REDACTED/);
    }
    await page.locator('#severity-chart button').filter({ hasText: 'High' }).click();
    assert.equal(await page.locator('#finding-severity').inputValue(), 'High');
    assert.deepEqual(requests, [], 'Scanning/reporting must work offline without any HTTP requests.');
  } finally {
    await context.setOffline(false); context.off('request', requestListener);
  }
  await page.locator('#source-code').fill('p = "FabricatedBrowserAlias51!"\nq = p\nlogin("demo", q)');
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '1');
  assert.match(await page.locator('.finding-card').innerText(), /flows to an authentication-like call/);
  assert.ok(!(await page.locator('.finding-card').innerText()).includes('FabricatedBrowserAlias51!'));

  await page.locator('#source-code').fill('password = os.getenv("PASSWORD")');
  assert.equal(await page.locator('#report-json').isDisabled(), true);
  assert.equal(await page.locator('#scan-results-panel').isHidden(), true);
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '0');
  assert.match(await page.locator('.no-findings').innerText(), /not proof/);

  // Regressions for the previously suppressed/missed hardcoded-password cases.
  await page.locator('#source-code').fill('password = "password"\ncfg["password"] = "PgBrowserMapping82!"\nif password == "PgBrowserCompare82!": pass\npassword_label = "Enter your password"');
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '3');
  assert.equal((await page.locator('#scan-results-panel').innerText()).includes('PgBrowserCompare82!'), false);
  const regressionDownload = page.waitForEvent('download');
  await page.locator('#report-json').click();
  await (await regressionDownload).saveAs(join(artifacts, 'password-regression-report.json'));
  const regressionReport = JSON.parse(await readFile(join(artifacts, 'password-regression-report.json'), 'utf8'));
  assert.ok(regressionReport.findings.some(f => typeof f.modelProbability === 'number'));
  assert.ok(regressionReport.findings.every(f => f.ruleId !== 'source-v2-model'));
  assert.equal(regressionReport.findings.some(f => f.sourceContext.kind === 'Literal comparison'), true);

  await page.getByRole('tab', { name: 'Upload files' }).click();
  await page.locator('#source-files').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not source') });
  assert.match(await page.locator('#scan-error').innerText(), /unsupported/);
  const values = [
    ['a.py', `password = "${sourceSecret}"`],
    ['b.js', `const password = "${sourceSecret}";`],
    ['c.ts', `const password: string = "${sourceSecret}";`],
    ['D.java', `class D { String password = "${sourceSecret}"; }`],
    ['e.cpp', `const char* password = "${sourceSecret}";`],
    ['f.json', JSON.stringify({ password: sourceSecret })],
    ['g.yaml', `password: ${sourceSecret}`],
    ['.env.production', `PASSWORD=${sourceSecret}`],
  ];
  await page.locator('#source-files').setInputFiles(values.map(([name, source]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(source) })));
  await scan();
  assert.equal(await page.locator('#stat-files').innerText(), '8');
  assert.equal(await page.locator('#stat-findings').innerText(), '8');
  await page.locator('#finding-file').selectOption('file-3');
  assert.equal(await page.locator('.finding-card').count(), 1);
  assert.match(await page.locator('.finding-location').innerText(), /c.ts/);
  await page.locator('#finding-severity').selectOption('Medium');
  assert.equal(await page.locator('.finding-card').count(), 0);
  assert.match(await page.locator('.no-findings').innerText(), /filters/);
  await page.locator('#finding-file').selectOption('');
  await page.locator('#finding-severity').selectOption('');
  await page.locator('#finding-category').selectOption('Password');
  assert.equal(await page.locator('.finding-card').count(), 8);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: join(artifacts, 'scanner-desktop.png'), fullPage: true });

  await page.locator('#source-files').setInputFiles({ name: 'huge.py', mimeType: 'text/plain', buffer: Buffer.alloc(1048577, 65) });
  assert.match(await page.locator('#scan-error').innerText(), /exceeds 1 MiB/);
  await page.locator('#source-files').setInputFiles({ name: 'bad.py', mimeType: 'text/plain', buffer: Buffer.from([0xff, 0xfe, 0xff]) });
  await page.locator('#run-scan').click();
  await page.waitForFunction(() => document.querySelector('#scan-error').textContent.includes('UTF-8'));
  await page.getByRole('button', { name: 'Remove bad.py', exact: true }).click();
  await page.locator('#source-files').setInputFiles({ name: 'binary.py', mimeType: 'text/plain', buffer: Buffer.from('abc\0xyz') });
  await page.locator('#run-scan').click();
  await page.waitForFunction(() => document.querySelector('#scan-error').textContent.includes('binary'));
  await page.locator('#clear-scan').click();

  await page.getByRole('tab', { name: 'Upload files' }).click();
  const maliciousName = '<img src=x onerror=alert(1)>.py';
  await page.locator('#source-files').setInputFiles({ name: maliciousName, mimeType: 'text/plain', buffer: Buffer.from(`password = "${sourceSecret}"`) });
  await scan();
  assert.match(await page.locator('.finding-location').innerText(), /<img/);
  assert.equal(await page.locator('#scan-results-list img').count(), 0);
  assert.equal(await page.locator('#queued-files img').count(), 0);
  assert.equal((await page.locator('#scan-results-list').innerText()).includes(sourceSecret), false);

  await page.getByRole('tab', { name: 'Synthetic demos' }).click();
  await page.locator('#demo-select').selectOption('password-regression-demo');
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '3');
  await page.locator('#demo-select').selectOption('config-demo');
  await scan();
  assert.equal(await page.locator('#stat-files').innerText(), '2');
  assert.equal(await page.locator('#stat-findings').innerText(), '2');
  await page.locator('#demo-select').selectOption('private-demo');
  await scan();
  assert.equal(await page.locator('.finding-card .severity-critical').count(), 1);
  const criticalFinding = page.locator('.finding-card').filter({ has: page.locator('.severity-critical') });
  assert.match(await criticalFinding.locator('.finding-value').innerText(), /PRIVATE KEY REDACTED/);
  assert.equal(await page.getByText('SOURCE-V2 MODEL', { exact: true }).count(), 1);
  await page.locator('#demo-select').selectOption('clean-demo');
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '0');
  assert.match(await page.locator('.no-findings').innerText(), /not proof/);

  await page.getByRole('tab', { name: 'Paste code' }).click();
  await page.locator('#source-code').evaluate((node, value) => {
    node.value = value; node.dispatchEvent(new Event('input', { bubbles: true }));
  }, `password="${sourceSecret}"\n`.repeat(1000));
  await page.evaluate(() => { document.querySelector('#run-scan').click(); document.querySelector('#scan-cancel').click(); });
  assert.match(await page.locator('#scan-status').innerText(), /cancelled/);
  assert.equal(await page.locator('#scan-results-panel').isHidden(), true);
  assert.equal(await page.locator('#run-scan').isEnabled(), true);
  await page.locator('#source-code').evaluate((node, value) => {
    node.value = value; node.dispatchEvent(new Event('input', { bubbles: true }));
  }, `password="${sourceSecret}"\n`.repeat(510));
  await scan();
  assert.equal(await page.locator('#stat-findings').innerText(), '500');
  assert.equal(await page.locator('#scan-truncated').isVisible(), true);
  await page.locator('#clear-scan').click();
  assert.equal(await page.locator('#source-code').inputValue(), '');
  assert.equal(await page.locator('#report-json').isDisabled(), true);
  assert.equal(await page.locator('.queued-file').count(), 0);
  assert.deepEqual(await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) })), { local: [], session: [] });

  await page.getByRole('tab', { name: 'Synthetic demos' }).click();
  await page.locator('#demo-select').selectOption('python-demo');
  await scan();
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Scanner overflow at ${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: join(artifacts, 'scanner-mobile.png'), fullPage: true });
  console.log('Scanner browser checks passed: offline paste/worker scans, all eight uploaded languages, masked JSON/CSV reports, '
    + 'filters, demos, empty/error states, invalid/binary/oversize files, cancellation, truncation, clear, XSS-safe filenames, '
    + 'no browser storage, and responsive layouts.');
}
