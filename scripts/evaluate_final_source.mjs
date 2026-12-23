import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { SOURCE_REVIEW_DRAFT } from '../tests/fixtures/source-review-draft.mjs';
import { SOURCE_CHALLENGE } from '../tests/fixtures/source-challenges.mjs';
import { loadV2Contract } from './lib/source-v2-contract.mjs';
import { scanSource } from '../src/scanner.js';
import { extractV2Candidates, predictV2Vector, validateV2Model } from '../src/source-v2.js';
import { scanWithSourceV2 } from '../src/source-v2-hybrid.js';
import { evaluationReview } from './lib/source-review.mjs';

const contract = await loadV2Contract();
const independentReview = await evaluationReview();
const model = JSON.parse(await readFile(new URL('../model/source-v2.json', import.meta.url), 'utf8'));
validateV2Model(model, contract.spec, contract.extractorSha256);
const hash = value => createHash('sha256').update(value).digest('hex');
const sameSpan = (a, b) => a.line === b.line && a.column === b.column && a.characterCount === b.characterCount;
const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;
const matching = (expected, findings) => {
  const remaining = expected.slice();
  let tp = 0, fp = 0;
  for (const finding of findings) {
    const index = remaining.findIndex(item => sameSpan(item, finding));
    if (index < 0) fp++;
    else { tp++; remaining.splice(index, 1); }
  }
  return { tp, fp, fn: remaining.length };
};
function chooseMode(corpus, mode, threshold) {
  const sum = {tp: 0, fp: 0, fn: 0};
  const rows = [];
  for (const file of corpus) {
    const result = mode === 'rules' ? scanSource(file)
      : scanWithSourceV2([file], contract.spec, contract.extractorSha256, model, undefined, { mode, threshold });
    if (result.truncated) throw new Error('A benchmark fixture exceeded scan limits.');
    const row = matching(file.expected, result.findings);
    for (const key of Object.keys(sum)) sum[key] += row[key];
    rows.push({ id: file.id, ...row });
  }
  const { tp, fp, fn } = sum;
  return { ...sum, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn), rows };
}
function candidateCalibration(corpus) {
  const probabilities = [];
  let missedDiscovery = 0, partialCandidates = 0;
  for (const file of corpus) {
    const found = extractV2Candidates(file, contract.spec);
    if (found.truncated) throw new Error('A benchmark fixture exceeded candidate limits.');
    for (const expected of file.expected) {
      if (!found.candidates.some(c => c.start === expected.start && c.end === expected.end)) missedDiscovery++;
    }
    for (const candidate of found.candidates) {
      const exact = file.expected.some(a => candidate.start === a.start && candidate.end === a.end);
      const overlap = file.expected.some(a => candidate.start < a.end && a.start < candidate.end);
      if (overlap && !exact) { partialCandidates++; continue; }
      probabilities.push({ p: predictV2Vector(model, candidate.features).probabilities[1], y: Number(exact) });
    }
  }
  const bins = Array.from({ length: 5 }, (_, i) => {
    const rows = probabilities.filter(({ p }) => Math.min(4, Math.floor(p * 5)) === i);
    return { lowerInclusive: i / 5, upper: (i + 1) / 5, count: rows.length,
      meanScore: ratio(rows.reduce((n, row) => n + row.p, 0), rows.length),
      positiveFraction: ratio(rows.reduce((n, row) => n + row.y, 0), rows.length) };
  });
  const prevalence = ratio(probabilities.reduce((n, row) => n + row.y, 0), probabilities.length);
  return { candidates: probabilities.length, positiveCandidates: probabilities.filter(row => row.y).length,
    missedDiscovery, excludedPartialCandidates: partialCandidates,
    brier: ratio(probabilities.reduce((n, row) => n + (row.p - row.y) ** 2, 0), probabilities.length),
    samplePrevalenceReferenceBrier: prevalence * (1 - prevalence),
    ece5: ratio(bins.reduce((n, bin) => n + bin.count * Math.abs(bin.meanScore - bin.positiveFraction), 0), probabilities.length),
    bins };
}
const validation = SOURCE_REVIEW_DRAFT.filter(file => file.split === 'validation');
const challenge = SOURCE_REVIEW_DRAFT.filter(file => file.split === 'challenge');
for (const field of ['family', 'project', 'content']) {
  const left = new Set(validation.map(file => file[field]));
  if (challenge.some(file => left.has(file[field]))) throw new Error('Validation and challenge leakage.');
}
const cases = [0.25, 0.35, 0.5, 0.65, 0.75, 0.85, 0.95];
const compact = ({ rows, ...stats }) => stats;
const thresholds = Object.fromEntries(['ai', 'hybrid'].map(mode => [mode, cases.map(threshold => ({
  threshold, ...compact(chooseMode(validation, mode, threshold)),
}))]));
const select = trials => trials.slice().sort((a, b) => (b.f1 ?? 0) - (a.f1 ?? 0)
  || (b.precision ?? 0) - (a.precision ?? 0) || b.threshold - a.threshold)[0].threshold;
const selected = Object.fromEntries(Object.entries(thresholds).map(([mode, trials]) => [mode, select(trials)]));
const summarize = (corpus, thresholdsUsed) => ({
  cases: corpus.length, positives: corpus.filter(file => file.expected.length > 0).length,
  rules: compact(chooseMode(corpus, 'rules', .5)),
  ai: compact(chooseMode(corpus, 'ai', thresholdsUsed.ai)),
  hybrid: compact(chooseMode(corpus, 'hybrid', thresholdsUsed.hybrid)),
});
console.log(JSON.stringify({ scope: independentReview ? 'Synthetic corpus with submitted reviewer attestation.'
  : 'Synthetic draft. No independent review or evidence of real-world accuracy.', independentReview,
  corpusDigest: hash(JSON.stringify(SOURCE_REVIEW_DRAFT)),
  occurrenceMetric: 'Category-neutral, exact UTF-16 starting line/column and raw span length; one-to-one matches.',
  validationThresholdSweep: thresholds, validationSelectedThresholds: selected,
  validationAtDefault: summarize(validation, {ai: .5, hybrid: .5}),
  challengeAtDefault: summarize(challenge, {ai: .5, hybrid: .5}),
  challengeAtValidationThresholds: summarize(challenge, selected),
  historicalChallengeAfterFixes: summarize(SOURCE_CHALLENGE, {ai: .5, hybrid: .5}),
  calibrationAtFixedBins: { validation: candidateCalibration(validation), challenge: candidateCalibration(challenge) },
}, null, 2));
