import { readFileSync } from 'node:fs';
import { predict, validateModel } from '../static/predictor.mjs';

const model = validateModel(JSON.parse(readFileSync(new URL('../model/forest.json', import.meta.url))));
const { rows, leaf_rows = 0 } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const results = rows.map((row, index) => predict(model, row, { includeLeaves: index < leaf_rows }));
process.stdout.write(JSON.stringify(results));
