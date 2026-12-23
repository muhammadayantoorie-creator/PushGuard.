import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { deploymentFiles, verifyPublishedSpace } from '../scripts/verify_published_space.mjs';

const space = 'example/pushguard';
const revision = 'a'.repeat(40);

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'pushguard-space-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repository = join(root, 'checkout');
  const snapshot = join(root, 'snapshot');
  for (const file of deploymentFiles) {
    const path = join(repository, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file);
  }
  return { space, token: 'test-only', repository, snapshot };
}

function metadata() {
  return Response.json({ id: space, sha: revision, sdk: 'static', private: true });
}

test('verifies every static asset at one revision and saves the Hub snapshot', async t => {
  const options = await fixture(t);
  const requested = [];
  const result = await verifyPublishedSpace({
    ...options,
    fetchImpl: async (url, init) => {
      assert.equal(url.origin, 'https://huggingface.co');
      assert.equal(init.headers.Authorization, 'Bearer test-only');
      if (url.pathname === `/api/spaces/${space}`) return metadata();
      const prefix = `/spaces/${space}/resolve/${revision}/`;
      assert.ok(url.pathname.startsWith(prefix));
      const file = url.pathname.slice(prefix.length);
      requested.push(file);
      return new Response(file);
    },
  });
  assert.deepEqual(result, { revision, isPublic: false });
  assert.deepEqual(requested, deploymentFiles);
  for (const file of deploymentFiles) {
    assert.equal(await readFile(join(options.snapshot, file), 'utf8'), file);
  }
});

test('fails on an altered published asset', async t => {
  const options = await fixture(t);
  await assert.rejects(verifyPublishedSpace({
    ...options,
    fetchImpl: async url => url.pathname.startsWith('/api/') ? metadata() : new Response('altered'),
  }), /Published file differs.*README\.md/);
});

test('rejects an off-Hub redirect before making a request to that origin', async t => {
  const options = await fixture(t);
  const origins = [];
  await assert.rejects(verifyPublishedSpace({
    ...options,
    fetchImpl: async url => {
      origins.push(url.origin);
      return url.pathname.startsWith('/api/') ? metadata()
        : Response.redirect('https://example.com/README.md');
    },
  }), /Refused a redirect outside/);
  assert.deepEqual(origins, ['https://huggingface.co', 'https://huggingface.co']);
});
