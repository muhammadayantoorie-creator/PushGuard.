import { scanSources, SCAN_LIMITS, scanIsLexicalTokenLabel } from './scanner.js';
import { extractV2Candidates, validateV2Model, predictV2Vector } from './source-v2.js';

export function scanWithSourceV2(files, spec, extractorDigest, sourceModel = null, onProgress,
  { mode = 'hybrid', threshold = .5 } = {}) {
  const result = scanSources(files);
  if (!['hybrid', 'ai'].includes(mode) || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error('Invalid source-v2 scan mode or threshold.');
  }
  if (mode === 'ai') {
    result.findings = [];
    result.truncated = false;
    result.files = result.files.map(file => ({ ...file, findingCount: 0, findingsTruncated: false }));
  }
  if (sourceModel) validateV2Model(sourceModel, spec, extractorDigest);
  let preparedCount = 0, predictionCount = 0, candidateTruncation = false;
  const newFindings = [];
  const cappedFiles = new Set();
  const findingsByFile = new Map(result.files.map(file => [file.id, []]));
  for (const finding of result.findings) findingsByFile.get(finding.fileId).push(finding);
  files.forEach((file, index) => {
    const fileId = String(file.id || `file-${index + 1}`);
    const fileFindings = findingsByFile.get(fileId);
    const spanKey = (line, column, length) => `${line}:${column}:${length}`;
    const exactMatches = new Map(fileFindings.map(f => [spanKey(f.line, f.column, f.characterCount), f]));
    let fileFindingCount = result.files[index].findingCount;
    const prepared = extractV2Candidates(file, spec);
    const normalized = file.content.replace(/\r\n?/g, '\n');
    preparedCount += prepared.candidates.length;
    candidateTruncation ||= prepared.truncated;
    for (const candidate of prepared.candidates) {
      if (!sourceModel) continue;
      predictionCount++;
      const prediction = predictV2Vector(sourceModel, candidate.features);
      const match = exactMatches.get(spanKey(candidate.line, candidate.column, candidate.value.length));
      if (match) {
        match.modelProbability = prediction.probabilities[1];
        match.modelPrediction = prediction.class;
        match.detectionMethod = 'Rule match + source-v2 model';
        match.probabilityReason = 'Genuine source-v2 Random Forest score; uncalibrated, not a guarantee.';
        match.modelSchema = spec.schema_id;
      } else if (threshold === .5 ? prediction.class === 1 : prediction.probabilities[1] > threshold) {
        if (mode === 'hybrid' && scanIsLexicalTokenLabel(normalized, candidate.start, candidate.end, candidate.value)) continue;
        const overlapsRule = fileFindings.some(f => candidate.line >= f.line && candidate.line <= f.endLine
          && (candidate.line !== f.line || candidate.column < f.column + f.characterCount)
          && (candidate.line !== f.endLine || candidate.column + candidate.value.length > f.column));
        if (overlapsRule) continue;
        if (fileFindingCount >= SCAN_LIMITS.maxFindingsPerFile
            || result.findings.length + newFindings.length >= SCAN_LIMITS.maxFindings) {
          cappedFiles.add(fileId);
          continue;
        }
        fileFindingCount++;
        newFindings.push({ id: `${fileId}:v2:${candidate.start}`, fileId, fileName: file.name, language: file.language || 'Code',
          line: candidate.line, column: candidate.column, endLine: candidate.line + candidate.value.split('\n').length - 1,
          title: 'Source model credential candidate', category: 'Credential candidate', severity: 'Medium',
          ruleId: 'source-v2-model', maskedValue: '[REDACTED]', characterCount: candidate.value.length,
          evidence: 'A separately trained source-v2 model classified this compatible candidate as a potential credential.',
          recommendation: 'Review the candidate in context; rotate or revoke any confirmed exposed credential and use protected runtime configuration.',
          detectionMethod: 'Source-v2 model', modelProbability: prediction.probabilities[1], modelPrediction: prediction.class,
          modelSchema: spec.schema_id, probabilityReason: 'Uncalibrated model probability; credential validity was not checked.',
          sourceContext: { kind: candidate.kind, fromLine: Math.max(1, candidate.line - 2), toLine: candidate.line + 2 } });
      }
    }
    onProgress?.(index + 1, files.length);
  });
  for (const finding of result.findings) {
    if (finding.modelProbability === null) finding.probabilityReason = sourceModel
      ? 'No exact compatible v2 candidate span was found for this rule occurrence.'
      : 'Shared source-v2 preprocessing is ready, but no approved trained source-v2 model is deployed. The legacy extractor is unavailable.';
  }
  const merged = [...result.findings, ...newFindings];
  result.findings = merged.slice(0, SCAN_LIMITS.maxFindings);
  result.truncated ||= merged.length > result.findings.length || candidateTruncation || cappedFiles.size > 0;
  result.modelAppliedToSource = predictionCount > 0;
  result.sourcePreprocessing = { schemaId: spec.schema_id, version: spec.version, extractorSha256: extractorDigest,
    candidatesPrepared: preparedCount, candidatesClassified: predictionCount, candidateTruncation,
    modelStatus: sourceModel ? 'trained-source-v2' : 'awaiting-approved-training', calibrated: false };
  result.severityCounts = Object.fromEntries(['Critical', 'High', 'Medium'].map(level => [level, result.findings.filter(f => f.severity === level).length]));
  result.files = result.files.map(file => ({ ...file,
    findingCount: result.findings.filter(f => f.fileId === file.id).length,
    findingsTruncated: file.findingsTruncated || cappedFiles.has(file.id) }));
  result.limitations = sourceModel ? ['Source-v2 model scores are uncalibrated; rules and model results are distinct.',
    'The original 14-feature baseline was not applied to source code.', ...result.limitations.slice(2)]
    : ['A reproducible 16-feature source-v2 pipeline is implemented, but its model has not been trained/approved.', ...result.limitations];
  return result;
}
