import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hub = 'https://huggingface.co';
export const deploymentFiles = [
  'README.md', 'index.html', 'static/pushguard.js',
  'static/styles.css', 'static/scanner.css', 'static/shield.svg',
];

export async function verifyPublishedSpace({ space, token, repository, snapshot, fetchImpl = fetch }) {
  if (!/^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/i.test(space ?? '') || !token) {
    throw new Error('Configure HF_SPACE_ID and HF_TOKEN before verification.');
  }
  const headers = { Authorization: `Bearer ${token}` };

  async function download(path, label) {
    let url = new URL(path, hub);
    for (let attempt = 0; attempt < 4; attempt++) {
      if (url.origin !== hub || url.username || url.password) {
        throw new Error(`Refused a redirect outside the Hugging Face Hub for ${label}.`);
      }
      const response = await fetchImpl(url, {
        headers, redirect: 'manual', signal: AbortSignal.timeout(20000),
      }).catch(() => null);
      if (!response) throw new Error(`Could not reach the Hugging Face Hub for ${label}.`);
      if (response.ok) return response;
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (![301, 302, 303, 307, 308].includes(response.status) || !location) {
        throw new Error(`Hugging Face Hub returned HTTP ${response.status} for ${label}.`);
      }
      try {
        url = new URL(location, url);
      } catch {
        throw new Error(`Hugging Face Hub returned an invalid redirect for ${label}.`);
      }
    }
    throw new Error(`Too many Hugging Face Hub redirects for ${label}.`);
  }

  const metadata = await download(`/api/spaces/${space}`, 'Space metadata');
  const info = await metadata.json().catch(() => null);
  if (info?.id?.toLowerCase() !== space.toLowerCase() || info.sdk !== 'static' ||
      typeof info.private !== 'boolean' || !/^[0-9a-f]{40}$/.test(info.sha ?? '')) {
    throw new Error('The Hub did not identify the requested Static Space and revision.');
  }

  for (const file of deploymentFiles) {
    const expected = await readFile(join(repository, file));
    const published = Buffer.alloc(expected.length);
    const response = await download(`/spaces/${space}/resolve/${info.sha}/${file}`, file);
    let offset = 0;
    if (response.body) {
      for await (const chunk of response.body) {
        if (!expected.subarray(offset, offset + chunk.length).equals(chunk)) {
          throw new Error(`Published file differs from the checkout: ${file}.`);
        }
        published.set(chunk, offset);
        offset += chunk.length;
      }
    }
    if (offset !== expected.length) throw new Error(`Published file is incomplete: ${file}.`);
    const destination = join(snapshot, file);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, published);
  }
  return { revision: info.sha, isPublic: !info.private };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const repository = fileURLToPath(new URL('../', import.meta.url));
  const { revision, isPublic } = await verifyPublishedSpace({
    space: process.env.HF_SPACE_ID,
    token: process.env.HF_TOKEN,
    repository,
    snapshot: join(repository, 'artifacts/published-space/snapshot'),
  });
  const summary = [
    `Verified all ${deploymentFiles.length} deployment files at Hugging Face revision ${revision}.`,
    'The browser suite serves the verified snapshot over loopback.',
    isPublic
      ? 'The public hosted runtime is checked in a separate job.'
      : 'The private hosted runtime requires a separate manual workflow opt-in.',
  ].join('\n\n');
  console.log(summary);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `public_space=${isPublic}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}
