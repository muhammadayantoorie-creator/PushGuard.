// Development-only browser checks. The site itself has no package dependencies.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
let privateAssetOrigin;
const server = createServer(async (request, response) => {
  const requestURL = new URL(request.url, 'http://localhost');
  if (requestURL.pathname === '/__test__/private') {
    let html = await readFile(join(root, 'index.html'), 'utf8');
    html = html.replace('<head>', `<head><base href="${privateAssetOrigin}/">`)
      .replaceAll("'self'", `'self' ${privateAssetOrigin}`);
    if (requestURL.searchParams.has('anonymous')) html = html.replace(' crossorigin="use-credentials"', '');
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(html);
    return;
  }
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
const session = randomUUID();
const authenticatedAssets = new Set();
const privateAssets = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  const path = new URL(request.url, origin).pathname.slice(1);
  if (!request.headers.cookie?.includes(`pushguard_test_session=${session}`)) {
    response.writeHead(401).end('Authentication required');
    return;
  }
  if (!files.has(path)) { response.writeHead(404).end(); return; }
  authenticatedAssets.add(path);
  try {
    response.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff' });
    response.end(await readFile(join(root, path)));
  } catch { response.writeHead(500).end(); }
});
privateAssets.listen(0, '127.0.0.1');
await once(privateAssets, 'listening');
privateAssetOrigin = `http://127.0.0.1:${privateAssets.address().port}`;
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

  // A private asset host needs credentials across the whole module graph and JSON fetches.
  // Different localhost ports simulate an authenticated hosting/proxy origin boundary.
  const privateContext = await browser.newContext();
  const privateErrors = [], privateConsoleErrors = [];
  await privateContext.addCookies([{ name: 'pushguard_test_session', value: session,
    domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Strict' }]);
  await privateContext.route('**/*', route => {
    if ([origin, privateAssetOrigin].includes(new URL(route.request().url()).origin)) return route.continue();
    throw new Error('Unexpected external request in private-host test.');
  });
  const negativeControl = await privateContext.newPage();
  const unauthorized = negativeControl.waitForResponse(response => response.status() === 401
    && response.url().endsWith('/static/app.js'));
  await negativeControl.goto(`${origin}/__test__/private?anonymous`);
  await unauthorized;
  assert.equal(await negativeControl.locator('input[type=number]').count(), 0,
    'The control should reproduce missing fields when module credentials are omitted.');
  await negativeControl.close();
  const privatePage = await privateContext.newPage();
  privatePage.on('pageerror', error => privateErrors.push(error.message));
  privatePage.on('console', message => { if (message.type() === 'error') privateConsoleErrors.push(message.text()); });
  await privatePage.goto(`${origin}/__test__/private`);
  await privatePage.waitForFunction(() => document.querySelector('#model-status').textContent === 'Original model loaded');
  assert.equal(await privatePage.locator('input[type=number]').count(), 14);
  for (const [example, label] of [['Benign candidate', 'Likely benign'], ['Credential candidate', 'Potential credential']]) {
    await privatePage.getByRole('button', { name: example, exact: true }).click();
    await privatePage.getByRole('button', { name: 'Classify candidate' }).click();
    assert.equal(await privatePage.locator('#result-heading').innerText(), label);
  }
  for (const asset of ['static/app.js', 'static/predictor.js', 'model/forest.json', 'examples.json']) {
    assert.equal(authenticatedAssets.has(asset), true, `Authenticated request missing: ${asset}`);
  }
  assert.deepEqual(privateErrors, []);
  assert.deepEqual(privateConsoleErrors, []);
  await privateContext.close();
  console.log('Browser checks passed: desktop/mobile, 14 fields, both examples, input errors, stale results, reset, '
    + 'JSON download, keyboard focus, asset failure/retry, zero page/console errors and zero external requests. '
    + 'Private-host regression: reproduced 401 without credentials, then verified authenticated modules and JSON with both predictions.');
} catch (error) {
  if (page) await page.screenshot({ path: join(artifacts, 'browser-error.png'), fullPage: true });
  throw error;
} finally {
  if (browser) await browser.close();
  privateAssets.closeAllConnections();
  await new Promise(resolve => privateAssets.close(resolve));
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
