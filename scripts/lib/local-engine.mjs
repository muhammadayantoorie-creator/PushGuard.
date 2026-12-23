import { readFile } from 'node:fs/promises';
import { scanWithSourceV2 } from '../../src/source-v2-hybrid.js';
import { loadV2Contract } from './source-v2-contract.mjs';

let modelState;
export function loadLocalScanner() {
  modelState ??= Promise.all([
    loadV2Contract(),
    readFile(new URL('../../model/source-v2.json', import.meta.url), 'utf8'),
  ]).then(([contract, json]) => {
    const model = JSON.parse(json);
    return (files, onProgress) => scanWithSourceV2(files, contract.spec, contract.extractorSha256, model, onProgress);
  });
  return modelState;
}
