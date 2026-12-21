import { FEATURES, parseFeatures, predict, validateModel } from './predictor.js';

const $ = id => document.getElementById(id);
const form = $('feature-form');
let forest, examples, lastResult;

FEATURES.forEach((feature, index) => {
  const field = document.createElement('div');
  field.className = 'feature-field';
  const label = document.createElement('label');
  label.htmlFor = feature;
  label.textContent = feature;
  const number = document.createElement('span');
  number.className = 'feature-index';
  number.textContent = String(index + 1).padStart(2, '0');
  number.setAttribute('aria-hidden', 'true');
  label.append(number);
  const input = document.createElement('input');
  Object.assign(input, { id: feature, name: feature, type: 'number', step: 'any',
    placeholder: '0.0000', required: true, autocomplete: 'off' });
  input.setAttribute('aria-describedby', 'input-error');
  field.append(label, input);
  $(index < 9 ? 'characteristics' : 'context').append(field);
});

function setError(message = '') {
  $('input-error').textContent = message;
  $('input-error').hidden = !message;
}

function clearResult() {
  lastResult = null;
  document.querySelector('.result-card').removeAttribute('data-class');
  $('result-symbol').textContent = '◇';
  $('result-state').textContent = 'READY WHEN YOU ARE';
  $('result-heading').textContent = "Know what you're looking at.";
  $('result-description').textContent = 'Load an example or enter all 14 values to classify a candidate.';
  $('credential-probability').textContent = '—';
  $('benign-probability').textContent = '—';
  $('predicted-class').textContent = '—';
  $('tree-count').textContent = '— / 200';
  $('probability-fill').style.width = '0%';
  $('probability-meter').removeAttribute('aria-valuenow');
  $('download').disabled = true;
  $('result-output').textContent = '';
}

function showExample(index) {
  clearResult();
  setError();
  FEATURES.forEach((name, i) => {
    $(name).value = examples[index][i];
    $(name).removeAttribute('aria-invalid');
  });
  $('input-mode').textContent = index === 0 ? 'Synthetic · benign example' : 'Synthetic · credential example';
  $('classify').focus({ preventScroll: true });
}

async function loadModel() {
  $('retry').hidden = true;
  $('model-status').textContent = 'Loading original model…';
  try {
    const [modelResponse, examplesResponse] = await Promise.all([
      fetch(new URL('../model/forest.json', import.meta.url), { credentials: 'include' }),
      fetch(new URL('../examples.json', import.meta.url), { credentials: 'include' }),
    ]);
    if ([modelResponse.status, examplesResponse.status].some(status => status === 401 || status === 403)) {
      throw new Error('Access denied. Sign in to the private Space and allow its authentication cookies, then retry.');
    }
    if (!modelResponse.ok || !examplesResponse.ok) throw new Error('Unable to load the local model files.');
    const [modelData, exampleData] = await Promise.all([modelResponse.json(), examplesResponse.json()]);
    forest = validateModel(modelData);
    if (!Array.isArray(exampleData) || exampleData.length !== 2) throw new Error('The synthetic examples are missing.');
    exampleData.forEach(parseFeatures);
    examples = exampleData;
    ['classify', 'example-benign', 'example-credential'].forEach(id => { $(id).disabled = false; });
    $('model-status').textContent = 'Original model loaded';
    $('model-status-detail').textContent = '200 trees · 14 features · no server inference';
  } catch (error) {
    forest = null;
    $('model-status').textContent = 'Model unavailable';
    $('model-status-detail').textContent = error.message;
    $('retry').hidden = false;
    setError('Could not load the model. Check your connection and retry. For local use, serve this folder over HTTP.');
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!forest) return;
  setError();
  const values = FEATURES.map(name => $(name).value);
  let firstInvalid;
  FEATURES.forEach((name, index) => {
    const input = $(name);
    const invalid = !values[index].trim() || !input.validity.valid;
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid && !firstInvalid) firstInvalid = input;
  });
  try {
    if (firstInvalid) throw new Error(`Enter a valid numeric value for ${firstInvalid.name}. All 14 fields are required.`);
    const result = predict(forest, values);
    const credential = result.class === 1;
    const label = credential ? 'Potential credential' : 'Likely benign';
    document.querySelector('.result-card').dataset.class = result.class;
    $('result-symbol').textContent = credential ? '!' : '✓';
    $('result-state').textContent = 'CLASSIFICATION COMPLETE';
    $('result-heading').textContent = label;
    $('result-description').textContent = credential
      ? 'The supplied feature vector is classified as a potential credential. Review the candidate in context.'
      : 'The supplied feature vector is classified as likely benign. This does not verify the safety of source code.';
    const percentage = result.probabilities[1] * 100;
    $('credential-probability').textContent = `${percentage.toFixed(2)}%`;
    $('benign-probability').textContent = `${(result.probabilities[0] * 100).toFixed(2)}%`;
    $('probability-fill').style.width = `${percentage}%`;
    $('probability-meter').setAttribute('aria-valuenow', String(percentage));
    $('tree-count').textContent = '200 / 200';
    $('predicted-class').textContent = `${result.class} · ${credential ? 'Credential' : 'Benign'}`;
    $('result-output').className = 'sr-only';
    $('result-output').textContent = `${label}. Credential probability ${percentage.toFixed(2)} percent. All 200 trees evaluated.`;
    lastResult = {
      prediction: label, class: result.class,
      model_probability_credential: result.probabilities[1],
      model_probability_benign: result.probabilities[0],
      features: Object.fromEntries(FEATURES.map((name, i) => [name, Number(values[i])])),
      model_source_sha256: forest.source_sha256,
    };
    $('download').disabled = false;
  } catch (error) {
    clearResult();
    setError(error.message);
    if (firstInvalid) firstInvalid.focus();
  }
});

form.addEventListener('input', event => {
  if (event.target.matches('input')) {
    event.target.removeAttribute('aria-invalid');
    $('input-mode').textContent = 'Manual input';
    setError();
    clearResult();
  }
});
form.addEventListener('reset', () => {
  setError();
  clearResult();
  FEATURES.forEach(name => $(name).removeAttribute('aria-invalid'));
  $('input-mode').textContent = 'Manual input';
});
$('example-benign').addEventListener('click', () => showExample(0));
$('example-credential').addEventListener('click', () => showExample(1));
$('retry').addEventListener('click', () => { setError(); loadModel(); });
$('download').addEventListener('click', () => {
  if (!lastResult) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(lastResult, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pushguard-result.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
loadModel();
