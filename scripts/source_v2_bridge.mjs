// Local stdin/stdout bridge: Python training and browser use the identical JS code.
import { readFileSync } from 'node:fs';
import { loadV2Contract } from './lib/source-v2-contract.mjs';
import { extractV2Candidates, extractV2Features, predictV2Vector, validateV2Model } from '../src/source-v2.js';
import { scanWithSourceV2 } from '../src/source-v2-hybrid.js';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const { spec, schemaSha256, extractorSha256 } = await loadV2Contract();
  let output;
  if (input.operation === 'info') output = { spec, schemaSha256, extractorSha256 };
  else if (input.operation === 'features') output = input.candidates.map(c => extractV2Features(c.value, c.context || {}, spec));
  else if (input.operation === 'extract') output = input.files.map(file => {
    const result = extractV2Candidates(file, spec);
    // No raw value or context escapes the extraction process.
    return { truncated: result.truncated, candidates: result.candidates.map(c => ({ start: c.start, end: c.end,
      line: c.line, column: c.column, kind: c.kind, features: c.features })) };
  });
  else if (input.operation === 'predict-vectors') {
    // Training/export parity utility only. Production validation is mandatory at activation.
    output = input.vectors.map(vector => predictV2Vector(input.model, vector));
  } else if (input.operation === 'scan') output = scanWithSourceV2(input.files, spec, extractorSha256, input.model || null);
  else if (input.operation === 'validate-model') { validateV2Model(input.model, spec, extractorSha256); output = {valid: true}; }
  else throw new Error('Unknown v2 bridge operation.');
  process.stdout.write(JSON.stringify(output));
} catch {
  process.stderr.write('Source-v2 preprocessing failed. Verify the contract and dataset structure. No source content is logged.\n');
  process.exitCode = 1;
}
