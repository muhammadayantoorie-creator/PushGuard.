import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { validateV2Spec } from '../../src/source-v2.js';

export async function loadV2Contract() {
  const root = new URL('../../', import.meta.url);
  const spec = validateV2Spec(JSON.parse(await readFile(new URL('contracts/source-v2.json', root), 'utf8')));
  const source = (await readFile(new URL('src/source-v2.js', root), 'utf8')).replaceAll('\r\n', '\n');
  const hash = value => createHash('sha256').update(value).digest('hex');
  // JSON key order is preserved in the versioned contract. Both callers use this loader.
  const schemaSha256 = hash(JSON.stringify(spec));
  const extractorSha256 = hash(JSON.stringify(spec) + '\n' + source);
  return { spec, source, schemaSha256, extractorSha256 };
}
