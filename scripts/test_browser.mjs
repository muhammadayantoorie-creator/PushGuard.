// Development-only browser checks. The site itself has no package dependencies.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const artifacts = join(root, 'artifacts');
await mkdir(artifacts, { recursive: true });
const files = new Set(['index.html', 'examples.json', 'model/forest.json',
  'static/app.js', 'static/predictor.js', 'static/styles.css', 'static/shield.svg']);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!files.has(path)) { response.writeHead(404).end(); return; }
  try {
    const contents = await readFile(join(root, path));
    response.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff' });
    response.end(contents);
  } catch { response.writeHead(500).end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const errors = [], consoleErrors = [], externalRequests = [];
let browser, page;
try {
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined,
    args: ['--disable-gpu'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1080 }, acceptDownloads: true });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    externalRequests.push(route.request().url());
    return route.abort();
  });
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_FAILED')) consoleErrors.push(message.text());
  });
  const text = async (selector, expected) => assert.equal(await page.locator(selector).innerText(), expected);
  const loaded = () => page.waitForFunction(() => document.querySelector('#model-status').textContent === 'Original model loaded');
  const classify = () => page.getByRole('button', { name: 'Classify candidate' }).click();
  await page.goto(origin);
  await loaded();
  assert.equal(await page.locator('input[type=number]').count(), 14);
  assert.equal(await page.locator('input[type=number][required]').count(), 14);
  assert.equal(await page.getByRole('button', { name: 'Classify candidate' }).isEnabled(), true);

  await classify();
  assert.equal(await page.locator('#input-error').isVisible(), true);
  assert.equal(await page.locator('#length_log').evaluate(el => el === document.activeElement), true);
  await page.getByRole('button', { name: 'Benign candidate', exact: true }).click();
  await classify();
  await text('#result-heading', 'Likely benign');
  await text('#credential-probability', '0.50%');
  await text('#tree-count', '200 / 200');
  assert.equal(await page.locator('#probability-meter').getAttribute('aria-valuenow'), '0.5');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download result JSON' }).click();
  await (await downloadPromise).saveAs(join(artifacts, 'result.json'));
  const result = JSON.parse(await readFile(join(artifacts, 'result.json'), 'utf8'));
  assert.equal(result.class, 0);
  assert.equal(result.model_probability_credential, 0.005);
  assert.equal(Object.keys(result.features).length, 14);
  await page.screenshot({ path: join(artifacts, 'static-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'Credential candidate', exact: true }).click();
  await classify();
  await text('#result-heading', 'Potential credential');
  await text('#credential-probability', '100.00%');
  await page.locator('#length_log').fill('1e100');
  assert.equal(await page.getByRole('button', { name: 'Download result JSON' }).isDisabled(), true);
  await classify();
  assert.match(await page.locator('#input-error').innerText(), /float32/);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  assert.equal(await page.locator('#length_log').inputValue(), '');
  assert.match(await page.locator('#result-heading').innerText(), /Know what/);

  await page.reload();
  await loaded();
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('link', { name: 'Skip to classifier' }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true,
      `Horizontal overflow at viewport width ${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Credential candidate', exact: true }).click();
  await classify();
  await text('#result-heading', 'Potential credential');
  await page.waitForFunction(() => {
    const fill = document.querySelector('#probability-fill').getBoundingClientRect().width;
    const track = document.querySelector('#probability-meter').getBoundingClientRect().width;
    return Math.abs(fill - track) < 0.5;
  });
  await page.screenshot({ path: join(artifacts, 'static-mobile.png'), fullPage: true });

  await page.route('**/model/forest.json', route => route.abort());
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#model-status').textContent === 'Model unavailable');
  assert.equal(await page.getByRole('button', { name: 'Classify candidate' }).isDisabled(), true);
  await page.unroute('**/model/forest.json');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await loaded();
  assert.equal(await page.locator('#input-error').isHidden(), true);

  assert.deepEqual(errors, [], 'Uncaught page errors');
  assert.deepEqual(consoleErrors, [], 'Unexpected browser console errors');
  assert.deepEqual(externalRequests, [], 'External network requests');
  console.log('Browser checks passed: desktop/mobile, 14 fields, both examples, input errors, stale results, reset, '
    + 'JSON download, keyboard focus, asset failure/retry, zero page/console errors and zero external requests.');
} catch (error) {
  if (page) await page.screenshot({ path: join(artifacts, 'browser-error.png'), fullPage: true });
  throw error;
} finally {
  if (browser) await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
