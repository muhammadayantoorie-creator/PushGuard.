import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SCANNER_VERSION, scanSource } from '../src/scanner.js';
import { SCANNER_CORPUS } from '../tests/fixtures/scanner-corpus.mjs';
import { SOURCE_DEVELOPMENT, SOURCE_CHALLENGE } from '../tests/fixtures/source-challenges.mjs';
import { evaluateSourceCorpus } from './lib/source-metrics.mjs';

let scanner = scanSource, scannerVersion = SCANNER_VERSION, sourceRevision = 'current-source';
if (process.argv.includes('--against')) {
  const reference = process.argv[process.argv.indexOf('--against') + 1];
  if (!/^[0-9a-f]{7,40}$/.test(reference || '')) throw new Error('Use an explicit Git commit hash for --against.');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const code = execFileSync('git', ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, 'show', `${reference}:src/scanner.js`], { cwd: root, encoding: 'utf8' });
  const historical = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  scanner = historical.scanSource; scannerVersion = historical.SCANNER_VERSION; sourceRevision = reference;
}
const output = new URL(process.argv.includes('--baseline')
  ? '../docs/source-pipeline-baseline.json' : '../docs/source-pipeline-evaluation.json', import.meta.url);
const report = { scannerVersion, sourceRevision, scope: 'End-to-end synthetic source scanning; no Random Forest inference',
  independentStatisticalHoldout: false, retrained: false,
  regression: evaluateSourceCorpus(SCANNER_CORPUS, scanner),
  development: evaluateSourceCorpus(SOURCE_DEVELOPMENT, scanner),
  challenge: evaluateSourceCorpus(SOURCE_CHALLENGE, scanner),
  limitations: ['Hand-authored engineering fixtures are not representative of real repositories.',
    'Development cases guide fixes; challenge cases were frozen before fixes, but are too small for generalization claims.',
    'Known misses and false positives are retained and reported, not removed to improve scores.',
    'Partial or wrong-category matches fail exact annotated occurrence matching; file-level detection counts are also included.'] };
const serialized = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== serialized) throw new Error('Source pipeline evaluation changed; regenerate and review it.');
} else await writeFile(output, serialized, 'utf8');
for (const name of ['regression', 'development', 'challenge']) {
  const s = report[name];
  console.log(`${name}: n=${s.cases}, TP=${s.truePositives}, FP=${s.falsePositives}, FN=${s.falseNegatives}; precision=${s.precision}, recall=${s.recall}, F1=${s.f1}`);
}
