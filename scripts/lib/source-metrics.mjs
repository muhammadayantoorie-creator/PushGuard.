// Evaluate complete source files, never precomputed classifier feature rows.
export function evaluateSourceCorpus(corpus, scanner) {
  const rows = corpus.map(fixture => {
    const actual = scanner(fixture).findings;
    const remaining = fixture.expected.slice();
    let tp = 0, fp = 0;
    for (const finding of actual) {
      const at = remaining.findIndex(expected => expected.category === finding.category
        && expected.line === finding.line
        && (expected.column === undefined || expected.column === finding.column)
        && (expected.characterCount === undefined || expected.characterCount === finding.characterCount));
      if (at < 0) fp++; else { tp++; remaining.splice(at, 1); }
    }
    return { id: fixture.id, fileName: fixture.name, language: fixture.name.split('.').at(-1),
      truePositives: tp, falsePositives: fp, falseNegatives: remaining.length,
      expectedFindings: fixture.expected.length, actualFindings: actual.length,
      fileTruePositive: fixture.expected.length > 0 && actual.length > 0 ? 1 : 0,
      fileFalsePositive: fixture.expected.length === 0 && actual.length > 0 ? 1 : 0,
      fileFalseNegative: fixture.expected.length > 0 && actual.length === 0 ? 1 : 0 };
  });
  const summarize = list => {
    const sum = key => list.reduce((n, row) => n + row[key], 0);
    const tp = sum('truePositives'), fp = sum('falsePositives'), fn = sum('falseNegatives');
    const fileTP = sum('fileTruePositive'), fileFP = sum('fileFalsePositive'), fileFN = sum('fileFalseNegative');
    return { cases: list.length, truePositives: tp, falsePositives: fp, falseNegatives: fn,
      precision: tp + fp ? tp / (tp + fp) : null,
      recall: tp + fn ? tp / (tp + fn) : null,
      f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null,
      falsePositiveFindingsPerFile: list.length ? fp / list.length : null,
      fileLevel: { truePositives: fileTP, falsePositives: fileFP, falseNegatives: fileFN,
        precision: fileTP + fileFP ? fileTP / (fileTP + fileFP) : null,
        recall: fileTP + fileFN ? fileTP / (fileTP + fileFN) : null,
        f1: 2 * fileTP + fileFP + fileFN ? 2 * fileTP / (2 * fileTP + fileFP + fileFN) : null } };
  };
  return { ...summarize(rows), modelAppliedToSource: false,
    matchCriterion: 'Category + one-based line; new annotated cases also require exact UTF-16 column and raw source-value length.',
    byLanguageExtension: Object.fromEntries([...new Set(rows.map(row => row.language))].sort().map(name => [name, summarize(rows.filter(row => row.language === name))])),
    results: rows };
}
