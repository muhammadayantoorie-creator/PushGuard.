"""Compare the actual JS engine with the supplied sklearn model; never fit."""
import ast
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import joblib
import numpy as np
import pandas as pd

from features import FEATURES
from scripts.export_model import export_forest

ROOT = Path(__file__).resolve().parents[1]
ORIGINAL_SHA256 = '8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c'


def embedded_dataset():
    notebook = json.loads((ROOT / 'PushGuard_Colab.ipynb').read_text(encoding='utf-8'))
    code = ast.parse(''.join(notebook['cells'][2]['source']))
    # Read the literal only: never execute notebook cells or training code.
    packed = next(ast.literal_eval(node.value) for node in code.body
                  if isinstance(node, ast.Assign)
                  and any(isinstance(t, ast.Name) and t.id == 'packed' for t in node.targets))
    return pd.read_csv(io.BytesIO(gzip.decompress(base64.b64decode(packed))))


def boundary_cases(model):
    """Reach each original split and probe both adjacent float32 branch inputs."""
    rows = []
    for estimator in model.estimators_:
        tree = estimator.tree_
        stack = [(0, np.full(14, -np.inf), np.full(14, np.inf))]
        while stack:
            node, lower, upper = stack.pop()
            left, right = tree.children_left[node], tree.children_right[node]
            if left == -1:
                continue
            feature, threshold = tree.feature[node], tree.threshold[node]
            baseline = np.zeros(14, dtype=np.float32)
            for i in range(14):
                if np.isfinite(lower[i]) and np.isfinite(upper[i]):
                    baseline[i] = (lower[i] + upper[i]) / 2
                elif np.isfinite(lower[i]):
                    baseline[i] = max(0, lower[i])
                elif np.isfinite(upper[i]):
                    baseline[i] = min(0, upper[i])
                if baseline[i] <= lower[i]:
                    baseline[i] = np.nextafter(np.float32(lower[i]), np.float32(np.inf))
                if baseline[i] > upper[i]:
                    baseline[i] = np.float32(upper[i])
            rounded = np.float32(threshold)
            below = rounded if float(rounded) <= threshold else np.nextafter(rounded, np.float32(-np.inf))
            above = rounded if float(rounded) > threshold else np.nextafter(rounded, np.float32(np.inf))
            for probe in (below, above):
                row = baseline.copy()
                row[feature] = probe
                if not np.all((row.astype(float) > lower) & (row.astype(float) <= upper)):
                    raise AssertionError('Boundary probe violates the path to its target split.')
                rows.append(row)
            left_upper = upper.copy()
            left_upper[feature] = min(upper[feature], threshold)
            right_lower = lower.copy()
            right_lower[feature] = max(lower[feature], threshold)
            stack.extend([(left, lower, left_upper), (right, right_lower, upper)])
    return np.array(rows, dtype=float)


class StaticParityTests(unittest.TestCase):
    def test_original_artifact_and_exact_export(self):
        self.assertEqual(hashlib.sha256((ROOT / 'pushguard_model.pkl').read_bytes()).hexdigest(), ORIGINAL_SHA256)
        self.assertEqual(json.loads((ROOT / 'model/forest.json').read_text()), export_forest())

    def test_javascript_parity(self):
        model = joblib.load(ROOT / 'pushguard_model.pkl')['model']
        data = embedded_dataset()[FEATURES]
        examples = np.array(json.loads((ROOT / 'examples.json').read_text()))
        rng = np.random.default_rng(42)
        random_rows = rng.uniform(data.min().to_numpy(), data.max().to_numpy(), (2048, 14))
        boundaries = boundary_cases(model)
        rows = np.vstack([examples, data.to_numpy(), random_rows, boundaries])
        leaf_rows = len(examples) + len(data)
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / 'inputs.json'
            source.write_text(json.dumps({'rows': rows.tolist(), 'leaf_rows': leaf_rows}, allow_nan=False))
            execution = subprocess.run(['node', 'tests/parity_runner.mjs', str(source)], cwd=ROOT,
                                       check=True, capture_output=True, text=True, timeout=180)
        actual = json.loads(execution.stdout)
        frame = pd.DataFrame(rows, columns=FEATURES)
        expected_probabilities = model.predict_proba(frame)
        actual_probabilities = np.array([r['probabilities'] for r in actual])
        max_error = float(np.max(np.abs(expected_probabilities - actual_probabilities)))
        np.testing.assert_allclose(actual_probabilities, expected_probabilities, atol=1e-12, rtol=0)
        np.testing.assert_array_equal([r['class'] for r in actual], model.predict(frame))
        np.testing.assert_array_equal([r['leaves'] for r in actual[:leaf_rows]], model.apply(frame.iloc[:leaf_rows]))
        print(f'\nJS parity: {len(rows):,} vectors; {len(boundaries):,} split-boundary probes; '
              f'{leaf_rows * 200:,} per-tree leaf matches; max probability error {max_error:.3g}.', flush=True)


if __name__ == '__main__':
    unittest.main()
