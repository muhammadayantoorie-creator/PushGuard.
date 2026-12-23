import { writeFile } from 'node:fs/promises';
import { auditReviewCorpus, blindReviewPacket, evaluationReview } from './lib/source-review.mjs';

const index = process.argv.indexOf('--out');
if (index >= 0) {
  if (!process.argv[index + 1]) throw new Error('Provide a destination after --out.');
  await writeFile(process.argv[index + 1], JSON.stringify(blindReviewPacket(), null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ ...auditReviewCorpus(), independentReview: await evaluationReview() }, null, 2));
