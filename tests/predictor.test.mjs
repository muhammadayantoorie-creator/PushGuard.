import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FEATURES, parseFeatures, predict, validateModel } from '../static/predictor.mjs';

const model = validateModel(JSON.parse(readFileSync(new URL('../model/forest.json', import.meta.url))));
const examples = JSON.parse(readFileSync(new URL('../examples.json', import.meta.url)));

test('original model schema and synthetic predictions', () => {
  assert.equal(model.trees.length, 200);
  assert.equal(FEATURES.length, 14);
  assert.deepEqual(examples.map(row => predict(model, row).class), [0, 1]);
  assert.deepEqual(predict(model, examples[0]).probabilities, [0.995, 0.005]);
  assert.deepEqual(predict(model, examples[1]).probabilities, [0, 1]);
});

test('missing, nondecimal, nonfinite and float32-overflow inputs are rejected', () => {
  for (const input of [[], Array(13).fill(0), Array(15).fill(0), null]) {
    assert.throws(() => parseFeatures(input));
  }
  for (const value of ['', ' ', null, undefined, true, '0x10', 'Infinity', NaN, Infinity, -Infinity, 1e100]) {
    assert.throws(() => parseFeatures([value, ...Array(13).fill(0)]), String(value));
  }
  assert.equal(parseFeatures(['1e-3', ...Array(13).fill('0')])[0], Math.fround(0.001));
  assert.equal(parseFeatures(['-0.25', ...Array(13).fill(0)])[0], -0.25);
});

test('float32 conversion, <= split direction, probability averaging and first-class tie', () => {
  const tree = { children_left: [1, -1, -1], children_right: [2, -1, -1],
    feature: [0, -2, -2], threshold: [1, -2, -2], value: [[0.5, 0.5], [1, 0], [0, 1]] };
  assert.equal(predict({ trees: [tree] }, [1 + 1e-9, ...Array(13).fill(0)]).class, 0);
  assert.equal(predict({ trees: [tree] }, [1 + 2 ** -23, ...Array(13).fill(0)]).class, 1);
  const leaf = value => ({ children_left: [-1], value: [value] });
  assert.deepEqual(predict({ trees: [leaf([1, 0]), leaf([0, 1])] }, Array(14).fill(0)),
    { class: 0, probabilities: [0.5, 0.5] });
});

test('incompatible, corrupt and cyclic models fail before inference', () => {
  assert.throws(() => validateModel({ ...model, features: [...FEATURES].reverse() }));
  assert.throws(() => validateModel({ ...model, trees: [] }));
  const corrupt = structuredClone(model);
  corrupt.trees[0].children_left[0] = 0;
  assert.throws(() => validateModel(corrupt));
});
