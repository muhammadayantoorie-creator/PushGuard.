// Shared, dependency-free inference engine for the browser and parity tests.
// Use .js for compatibility with static hosts that do not map .mjs MIME types.
export const FEATURES = Object.freeze([
  'length_log', 'diversity', 'entropy', 'digits', 'upper', 'lower',
  'hex_fraction', 'dashes', 'spaces', 'placeholder', 'secret_hint',
  'benign_hint', 'quoted', 'assignment',
]);
const FLOAT32_MAX = 3.4028234663852886e38;

export function validateModel(model) {
  if (model?.format_version !== 1 || model.model_type !== 'RandomForestClassifier'
      || model.sklearn_version !== '1.6.1' || model.input_dtype !== 'float32'
      || JSON.stringify(model.features) !== JSON.stringify(FEATURES)
      || JSON.stringify(model.classes) !== '[0,1]'
      || model.n_estimators !== 200 || model.trees?.length !== 200) {
    throw new Error('The model does not match the required 200-tree, 14-feature schema.');
  }
  for (const tree of model.trees) {
    const count = tree.feature?.length;
    if (!count || !['children_left', 'children_right', 'threshold', 'value']
      .every(key => Array.isArray(tree[key]) && tree[key].length === count)) {
      throw new Error('A model tree is incomplete.');
    }
    for (let node = 0; node < count; node++) {
      if (!Array.isArray(tree.value[node]) || tree.value[node].length !== 2
          || !tree.value[node].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) {
        throw new Error('A model tree contains invalid probabilities.');
      }
      const left = tree.children_left[node], right = tree.children_right[node];
      if (left === -1 && right === -1) continue;
      if (!Number.isInteger(tree.feature[node]) || tree.feature[node] < 0
          || tree.feature[node] >= FEATURES.length || !Number.isFinite(tree.threshold[node])
          || !Number.isInteger(left) || !Number.isInteger(right)
          || left <= node || right <= node || left >= count || right >= count) {
        throw new Error('A model tree contains an invalid split.');
      }
    }
  }
  return model;
}

export function parseFeatures(values) {
  if (!Array.isArray(values) || values.length !== FEATURES.length) {
    throw new Error('Exactly 14 numeric features are required.');
  }
  return values.map((value, index) => {
    // Number('') and Number(null) produce zero; missing fields must stay invalid.
    if (!['number', 'string'].includes(typeof value)
        || (typeof value === 'string' && (!value.trim()
          || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())))) {
      throw new Error(`Enter a number for ${FEATURES[index]}.`);
    }
    const number = Number(value);
    if (!Number.isFinite(number) || Math.abs(number) > FLOAT32_MAX) {
      throw new Error(`${FEATURES[index]} must be finite and fit the model's float32 input format.`);
    }
    // sklearn tree prediction first converts every input to IEEE-754 float32.
    return Math.fround(number);
  });
}

export function predict(model, values, { includeLeaves = false } = {}) {
  const input = parseFeatures(values);
  const total = [0, 0];
  const leaves = [];
  for (const tree of model.trees) {
    let node = 0;
    while (tree.children_left[node] !== -1) {
      node = input[tree.feature[node]] <= tree.threshold[node]
        ? tree.children_left[node] : tree.children_right[node];
    }
    total[0] += tree.value[node][0];
    total[1] += tree.value[node][1];
    if (includeLeaves) leaves.push(node);
  }
  const probabilities = total.map(sum => sum / model.trees.length);
  // np.argmax selects the first class in a tie.
  const result = {
    class: probabilities[1] > probabilities[0] ? 1 : 0,
    probabilities,
  };
  if (includeLeaves) result.leaves = leaves;
  return result;
}
