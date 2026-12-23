import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { exerciseScanner } from './test_scanner_browser.mjs';

const space = process.env.HF_SPACE_ID;
const token = process.env.HF_TOKEN;
const assets = new Set(['/', '/index.html', '/static/pushguard.js', '/static/styles.css',
  '/static/scanner.css', '/static/shield.svg']);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const credentials = { Authorization: `Bearer ${token}` };
let phase = 'validate destination';

async function privateSpaceSession(metadataUrl, origin) {
  const issued = await fetch(`${metadataUrl}/jwt`, {
    headers: credentials, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!issued.ok) {
    console.error(`Hub Space session request returned HTTP ${issued.status}.`);
    throw new Error('Space session unavailable.');
  }
  const { token: session } = await issued.json();
  assert.match(session ?? '', /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){2}$/);
  const entry = new URL('/', origin);
  entry.searchParams.set('__sign', session);
  const response = await fetch(entry, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const signedCookie = response.headers.getSetCookie()
    .map(value => /^spaces-jwt=([A-Za-z0-9_.%-]+)(?:;|$)/.exec(value)?.[1]).find(Boolean);
  await response.body?.cancel();
  return { cookie: `spaces-jwt=${signedCookie ?? session}`, sign: session, entryStatus: response.status };
}

function signedAsset(origin, path, sign) {
  const url = new URL(path, origin);
  if (sign) url.searchParams.set('__sign', sign);
  return url.href;
}
try {
  assert.match(space ?? '', /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/i);
  assert.ok(token);
  const [owner, repo] = space.split('/');
  const metadataUrl = `https://huggingface.co/api/spaces/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const infoResponse = await fetch(metadataUrl, { headers: credentials, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!infoResponse.ok) throw new Error(`Space metadata returned HTTP ${infoResponse.status}`);
  const info = await infoResponse.json();
  assert.equal(info.id?.toLowerCase(), space.toLowerCase());
  assert.equal(info.sdk, 'static');
  const state = info.runtime?.stage;
  console.log(`Verified target is a ${info.private ? 'private' : 'public'} Static Space; runtime stage: ${/^[A-Z_]+$/.test(state ?? '') ? state : 'unavailable'}.`);
  // Use the Hub-reported subdomain for this verified Space. Only the Hub API
  // receives the deployment token. The app origin receives its Space session.
  const subdomain = info.subdomain ?? `${owner}-${repo}`.toLowerCase();
  assert.match(subdomain, /^[a-z0-9-]+$/);
  const origin = `https://${subdomain}.hf.space`;
  const bundleSha = hash(await readFile(new URL('../static/pushguard.js', import.meta.url)));
  phase = 'check Hub repository revision';
  const hubBundle = await fetch(`https://huggingface.co/spaces/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/resolve/main/static/pushguard.js`,
    { headers: credentials, redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const hubMatches = hubBundle.ok && hash(Buffer.from(await hubBundle.arrayBuffer())) === bundleSha;
  if (!hubBundle.ok) await hubBundle.body?.cancel();
  console.log(`Hub bundle HTTP ${hubBundle.status}; release checksum ${hubMatches ? 'matched' : 'not confirmed'}.`);
  phase = 'open private Space session';
  const session = info.private ? await privateSpaceSession(metadataUrl, origin) : null;
  if (session) console.log(`Signed Space entry returned HTTP ${session.entryStatus}.`);
  const headers = session ? { cookie: session.cookie } : {};
  phase = 'wait for the published bundle';
  let verified = false, lastStatus = 'unknown', useSignedAsset = false;
  for (let attempt = 0; attempt < 8 && !verified; attempt++) {
    for (const sign of session ? [null, session.sign] : [null]) {
      const response = await fetch(signedAsset(origin, '/static/pushguard.js', sign), {
        headers, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (response) {
        lastStatus = response.status;
        if (response.ok) {
          verified = hash(Buffer.from(await response.arrayBuffer())) === bundleSha;
          if (verified) {
            useSignedAsset = Boolean(sign);
            break;
          }
        } else {
          await response.body?.cancel();
        }
      }
    }
    if (!verified) await delay(4000);
  }
  if (!verified) {
    console.error(`Live asset did not match the release bundle. Last HTTP status: ${lastStatus}.`);
    throw new Error('Live bundle unavailable');
  }
  console.log(`Published bundle matches the checkout (SHA-256 ${bundleSha}).`);

  phase = 'open the authenticated application';
  const artifacts = join('artifacts', 'live-space');
  await mkdir(artifacts, { recursive: true });
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined,
    args: ['--disable-gpu'] });
  try {
    const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block',
      viewport: { width: 1440, height: 1080 } });
    if (headers.cookie) {
      await context.addCookies([{ name: 'spaces-jwt', value: headers.cookie.slice('spaces-jwt='.length),
        url: origin, httpOnly: true, secure: true }]);
    }
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin || !assets.has(url.pathname) || request.method() !== 'GET') {
        await route.abort();
        return;
      }
      try {
        const response = await route.fetch({
          ...(useSignedAsset ? { url: signedAsset(origin, url.pathname, session.sign) } : {}),
          headers: { ...request.headers(), ...headers }, maxRedirects: 0,
        });
        if (!response.ok()) throw new Error('Static asset unavailable.');
        if (url.pathname === '/static/pushguard.js' && hash(await response.body()) !== bundleSha) {
          throw new Error('Browser bundle differs from release.');
        }
        await route.fulfill({ response });
      } catch {
        await route.abort();
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let pageErrorCount = 0;
    page.on('pageerror', () => pageErrorCount++);
    assert.ok((await page.goto(origin))?.ok());
    await page.waitForFunction(() => document.querySelector('#model-status')?.textContent === 'Original model loaded');
    phase = 'check baseline predictions';
    await page.locator('#view-manual').click();
    for (const [example, expected, probability] of [
      ['Benign candidate', 'Likely benign', '0.50%'],
      ['Credential candidate', 'Potential credential', '100.00%'],
    ]) {
      await page.getByRole('button', { name: example, exact: true }).click();
      await page.getByRole('button', { name: 'Classify candidate' }).click();
      assert.equal(await page.locator('#result-heading').innerText(), expected);
      assert.equal(await page.locator('#credential-probability').innerText(), probability);
    }
    phase = 'check scanner, masked reports, and mobile layout';
    await exerciseScanner({ page, context, artifacts });
    assert.equal(pageErrorCount, 0);
    console.log(`Hosted checks passed: ${origin}/ (static, ${info.private ? 'private' : 'public'}).`);
  } finally {
    await browser.close();
  }
} catch {
  // Browser exceptions may include request metadata. Emit only bounded diagnostics.
  console.error(`Live Space verification failed during: ${phase}.`);
  process.exitCode = 1;
}
