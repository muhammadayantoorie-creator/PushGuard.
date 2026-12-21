// Explicit fixture evaluation only. This is separate from RF candidate accuracy.
import { readFile, writeFile } from 'node:fs/promises';
import { scanSource } from '../src/scanner.js';
import { SCANNER_CORPUS } from '../tests/fixtures/scanner-corpus.mjs';

const cases = SCANNER_CORPUS.map(fixture => {
  const actual = scanSource(fixture).findings.map(f => `${f.line}:${f.category}`);
  const remaining = fixture.expected.map(f => `${f.line}:${f.category}`);
  let tp = 0, fp = 0;
  for (const match of actual) {
    const at = remaining.indexOf(match);
    if (at < 0) fp++; else { tp++; remaining.splice(at, 1); }
  }
  return { id: fixture.id, fileName: fixture.name, truePositives: tp, falsePositives: fp, falseNegatives: remaining.length };
});
const total = key => cases.reduce((n, fixture) => n + fixture[key], 0);
const tp = total('truePositives'), fp = total('falsePositives'), fn = total('falseNegatives');
const report = { scope: 'Synthetic, hand-authored source-scanner regression fixtures only',
  notARealWorldBenchmark: true, modelAppliedToSource: false, cases: cases.length,
  truePositives: tp, falsePositives: fp, falseNegatives: fn,
  precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null,
  f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null,
  limitations: ['Fixtures were authored with the detection rules and do not constitute an independent holdout.',
    'No real-world accuracy, credential validity or repository-wide recall is inferred.',
    'Obfuscation, concatenation, unsupported formats and parser edge cases are not exhaustively covered.'], results: cases };
const text = JSON.stringify(report, null, 2) + '\n';
const output = new URL('../docs/scanner-evaluation.json', import.meta.url);
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== text) throw new Error('Scanner evaluation changed. Regenerate and review the evaluation report.');
} else await writeFile(output, text, 'utf8');
console.log(`Source fixtures: ${cases.length} cases; TP=${tp}, FP=${fp}, FN=${fn}. Not a real-world benchmark; Random Forest not applied.`);
if (fp || fn) process.exitCode = 1;
