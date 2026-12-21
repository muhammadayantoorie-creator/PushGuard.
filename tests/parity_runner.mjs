import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

// Execute the exact shipped predictor and model, intercepting only UI mounting.
const bundle = readFileSync(new URL('../static/pushguard.js', import.meta.url), 'utf8');
assert.equal(bundle.includes('\nmountApp('), true);
let predict, model;
runInNewContext(bundle.replace('\nmountApp(', '\nglobalThis.__capture(predict, validateModel,'), {
  TextEncoder,
  __capture(engine, validateModel, embeddedModel) {
    predict = engine;
    model = validateModel(embeddedModel);
  },
}, { timeout: 5000 });
assert.equal(JSON.stringify(model), JSON.stringify(JSON.parse(readFileSync(new URL('../model/forest.json', import.meta.url)))),
  'The shipped model must match the original export numerically.');
const { rows, leaf_rows = 0 } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const results = rows.map((row, index) => predict(model, row, { includeLeaves: index < leaf_rows }));
process.stdout.write(JSON.stringify(results));
