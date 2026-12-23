import { parentPort } from 'node:worker_threads';
import { loadLocalScanner } from './runtime/scripts/lib/local-engine.mjs';

parentPort.on('message', async file => {
  try {
    const scan = await loadLocalScanner();
    const result = scan([file]);
    parentPort.postMessage({ ok: true, findings: result.findings });
  } catch {
    parentPort.postMessage({ ok: false });
  }
});
