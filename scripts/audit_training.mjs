// Reproducible audit of supplied training artifacts. Does not infer formulas or train.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const text = async path => (await readFile(new URL(path, root), 'utf8')).replaceAll('\r\n', '\n');
const hash = contents => createHash('sha256').update(contents).digest('hex');
const notebookText = await text('PushGuard_Colab.ipynb');
const notebook = JSON.parse(notebookText);
const cells = notebook.cells.filter(cell => cell.cell_type === 'code').map(cell => cell.source.join(''));
const packed = cells.map(code => /packed\s*=\s*'''([\s\S]*?)'''/.exec(code)).find(Boolean);
assert.ok(packed, 'Expected embedded numeric CSV literal missing. Audit requires review.');
const csv = gunzipSync(Buffer.from(packed[1].replace(/\s/g, ''), 'base64')).toString('utf8');
const csvLines = csv.trimEnd().split(/\r?\n/);
const columns = csvLines[0].split(',');
const model = JSON.parse(await text('model/forest.json'));
const validator = await text('features.py');
const list = /FEATURES\s*=\s*\[([\s\S]*?)\]/.exec(validator);
const validatorFeatures = [...list[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(columns.slice(3), model.features);
assert.deepEqual(validatorFeatures, model.features);
assert.equal(model.trees.length, 200);
assert.equal(model.features.length, 14);
const artifactHash = hash(await readFile(new URL('pushguard_model.pkl', root)));
assert.equal(artifactHash, model.source_sha256);
const report = { scope: 'Content audit of the supplied notebook, numerical validator and original model export',
  sourceToModelEnabled: false, preprocessingStatus: 'unverified-original-extractor-unavailable',
  modelSha256: artifactHash, sklearnVersion: model.sklearn_version, treeCount: model.trees.length,
  notebookSha256: hash(notebookText), validatorSha256: hash(validator),
  dataset: { sha256: hash(csv), rows: csvLines.length - 1, columns,
    containsRawCandidateColumn: false, containsSourceContextColumn: false },
  notebookFunctionNames: cells.flatMap(code => [...code.matchAll(/^\s*def\s+([A-Za-z_]\w*)\s*\(/gm)].map(match => match[1])),
  validatorFunctionNames: [...validator.matchAll(/^def\s+([A-Za-z_]\w*)\s*\(/gm)].map(match => match[1]),
  featureOrderingVerified: true,
  featureDefinitions: model.features.map((name, index) => ({ index, name, formulaVerified: false,
    status: 'No authoritative string/context-to-feature implementation in supplied training artifacts.' })),
  notes: ['The notebook consumes an embedded numeric CSV; matching column names establishes order, not extraction formulas.',
    'Historical Git/remote-branch and original deployment-ZIP review is documented separately; CI may use a shallow checkout.',
    'This audit intentionally does not derive or approximate any original feature formula.'] };
const serialized = JSON.stringify(report, null, 2) + '\n';
const output = new URL('docs/training-audit.json', root);
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== serialized) throw new Error('Training audit changed. Review original artifact/schema differences.');
} else await writeFile(output, serialized, 'utf8');
console.log(`Training audit: ${report.dataset.rows} numeric rows; 14 ordered inputs; 200 trees; 0 verified original formulas. Source-to-model inference remains disabled.`);
