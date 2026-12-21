"""Inference and HTTP integration checks; never train or modify the model."""
import json
import math
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import warnings
from urllib.error import URLError
from urllib.request import urlopen

os.environ['GRADIO_ANALYTICS_ENABLED'] = 'False'

import gradio as gr
from gradio_client import Client
from sklearn.ensemble import RandomForestClassifier

import app
from features import FEATURES, feature_frame

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = json.loads((ROOT / 'examples.json').read_text(encoding='utf-8'))
# Matched to the notebook's embedded rows: not_secret (0), api_key (1).
EXPECTED_CLASSES = (0, 1)


class InferenceTests(unittest.TestCase):
    def test_artifact_schema(self):
        self.assertIsInstance(app.model, RandomForestClassifier)
        self.assertEqual(app.model.n_features_in_, 14)
        self.assertEqual(list(app.model.feature_names_in_), FEATURES)
        self.assertEqual(list(app.model.classes_), [0, 1])

    def test_synthetic_examples(self):
        for row, expected_class in zip(EXAMPLES, EXPECTED_CLASSES, strict=True):
            with self.subTest(row=row):
                result = app.predict(*row)
                direct = app.model.predict(feature_frame(row))[0]
                self.assertEqual(result['class'], int(direct))
                self.assertEqual(result['class'], expected_class)
                self.assertEqual(result['prediction'],
                                 'Potential credential' if direct else 'Likely benign')
                probabilities = [result['model_probability_credential'],
                                 result['model_probability_benign']]
                self.assertTrue(all(0 <= p <= 1 for p in probabilities))
                self.assertAlmostEqual(sum(probabilities), 1.0, places=4)

    def test_invalid_input(self):
        cases = [[], [0] * 13, [0] * 15]
        cases += [[value] + [0] * 13
                  for value in (None, 'invalid', math.nan, math.inf, -math.inf,
                                1e100, -1e100, 10 ** 400)]
        for row in cases:
            with self.subTest(row=row), warnings.catch_warnings():
                warnings.simplefilter('error', RuntimeWarning)
                with self.assertRaises(ValueError):
                    feature_frame(row)
                with self.assertRaises(gr.Error):
                    app.predict(*row)


class GradioHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        cls.url = f'http://127.0.0.1:{port}'
        cls.log = tempfile.TemporaryFile(mode='w+', encoding='utf-8')
        cls.addClassCleanup(cls.log.close)
        env = dict(os.environ, GRADIO_SERVER_NAME='127.0.0.1',
                   GRADIO_SERVER_PORT=str(port), GRADIO_ANALYTICS_ENABLED='False')
        cls.server = subprocess.Popen([sys.executable, 'app.py'], cwd=ROOT,
                                      env=env, stdout=cls.log, stderr=cls.log)
        cls.addClassCleanup(cls.stop_server)
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            if cls.server.poll() is not None:
                break
            try:
                with urlopen(cls.url + '/config', timeout=2) as response:
                    if response.status == 200:
                        cls.client = Client(cls.url, verbose=False)
                        return
            except (URLError, TimeoutError, ConnectionError):
                time.sleep(0.25)
        cls.log.seek(0)
        raise RuntimeError('Gradio failed to start:\n' + cls.log.read())

    @classmethod
    def stop_server(cls):
        cls.server.terminate()
        try:
            cls.server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            cls.server.kill()
            cls.server.wait(timeout=10)

    def test_page_and_examples_over_api(self):
        with urlopen(self.url, timeout=10) as response:
            self.assertEqual(response.status, 200)
            self.assertIn('PushGuard', response.read().decode('utf-8'))
        for row in EXAMPLES:
            with self.subTest(row=row):
                result = self.client.predict(*row, api_name='/predict')
                self.assertEqual(result, app.predict(*row))


if __name__ == '__main__':
    unittest.main()
