import { performance } from 'node:perf_hooks';
import { loadLocalScanner } from './lib/local-engine.mjs';

const scan = await loadLocalScanner();
const workloads = {
  dense: [{ name: 'synthetic.py', content: 'password = "SyntheticFixture!48"\n'.repeat(1400) }],
  mixed: Array.from({ length: 10 }, (_, i) => ({ name: `synthetic-${i}.py`,
    content: 'title = "dashboard"\n'.repeat(200) + 'password = "SyntheticFixture!48"\n'.repeat(75) })),
};
for (const [name, files] of Object.entries(workloads)) {
  const samples = [];
  let result;
  for (let i = 0; i < 12; i++) {
    const start = performance.now();
    result = scan(files);
    if (i >= 2) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(JSON.stringify({ workload: name, node: process.version, platform: process.platform,
    repetitions: samples.length, medianMs: (samples[4] + samples[5]) / 2, p90Ms: samples[8],
    findings: result.findings.length, candidatesScored: result.sourcePreprocessing.candidatesClassified,
    truncated: result.truncated }));
}
