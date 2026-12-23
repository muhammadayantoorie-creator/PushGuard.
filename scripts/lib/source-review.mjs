import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { SOURCE_REVIEW_DRAFT } from '../../tests/fixtures/source-review-draft.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
export const reviewCorpusDigest = sha(JSON.stringify(SOURCE_REVIEW_DRAFT));
const cases = SOURCE_REVIEW_DRAFT.map(file => ({
  id: sha(reviewCorpusDigest + ':' + file.id).slice(0, 16),
  extension: file.name.split('.').at(-1),
  source: file.content,
  expected: file.expected.map(({ start, end, category }) => ({ start, end, category })),
  split: file.split, family: file.family, project: file.project,
}));

export function auditReviewCorpus() {
  const ids = new Set(), sourceHashes = new Set(), partitions = new Map();
  const counts = {};
  for (const item of cases) {
    if (ids.has(item.id) || sourceHashes.has(sha(item.source))) throw new Error('Duplicate review case.');
    ids.add(item.id);
    sourceHashes.add(sha(item.source));
    for (const key of [`family:${item.family}`, `project:${item.project}`]) {
      if (partitions.has(key) && partitions.get(key) !== item.split) throw new Error('Review partition overlap.');
      partitions.set(key, item.split);
    }
    const count = counts[item.split] ??= { files: 0, annotated: 0 };
    count.files++;
    if (item.expected.length) count.annotated++;
  }
  for (const file of SOURCE_REVIEW_DRAFT) {
    if (file.provenance.kind !== 'synthetic') throw new Error('Expected a synthetic review case.');
    for (const item of file.expected) {
      const before = file.content.slice(0, item.start).split('\n');
      if (!(item.start >= 0 && item.end > item.start && item.end <= file.content.length
          && item.line === before.length && item.column === before.at(-1).length + 1
          && item.characterCount === item.end - item.start)) throw new Error('Invalid UTF-16 annotation.');
    }
  }
  return { files: ids.size, families: new Set(cases.map(item => item.family)).size, counts };
}

export function blindReviewPacket() {
  auditReviewCorpus();
  return { corpusSha256: reviewCorpusDigest, cases: cases.map(({ id, extension, source }) => ({ id, extension, source }))
    .sort((a, b) => a.id.localeCompare(b.id)) };
}

export function verifyReviewSubmission(submission) {
  auditReviewCorpus();
  if (submission?.corpusSha256 !== reviewCorpusDigest || submission.independentOfAuthor !== true
      || typeof submission.reviewer !== 'string' || !submission.reviewer.trim()
      || !Array.isArray(submission.cases) || submission.cases.length !== cases.length) {
    throw new Error('A complete independent review attestation for this corpus hash is required.');
  }
  const submitted = new Map();
  for (const item of submission.cases) {
    if (submitted.has(item?.id) || !Array.isArray(item?.spans)) throw new Error('Duplicate or invalid review entry.');
    const spans = item.spans.map(({ start, end, category }) => ({ start, end, category }));
    submitted.set(item.id, spans);
  }
  const disagreements = cases.filter(item => JSON.stringify(submitted.get(item.id)) !== JSON.stringify(item.expected));
  if (disagreements.length) throw new Error(`Review differs on ${disagreements.length} cases. Reconcile and refreeze the corpus.`);
  return { corpusSha256: reviewCorpusDigest, cases: cases.length, reviewerAttestation: true };
}

export async function evaluationReview(args = process.argv.slice(2)) {
  const index = args.indexOf('--review');
  if (index < 0) return null;
  if (!args[index + 1]) throw new Error('Provide a reviewer submission file after --review.');
  return verifyReviewSubmission(JSON.parse(await readFile(args[index + 1], 'utf8')));
}
