"""Preparation/inference contract tests. No model is trained by this suite."""
import copy
import hashlib
import json
import math
from pathlib import Path
import random
import struct
import unittest
from unittest.mock import patch

from source_v2.preprocess import ROOT, load_dataset, prepare_dataset, node_bridge, utf16_slice, validate_training_permission
from source_v2.training import plan_grouped_split, train_new_source_model, serialize_trees
from source_v2.activation import stage_model
import numpy as np
from types import SimpleNamespace


class SourceV2Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = load_dataset(ROOT / 'data/examples/source-v2.jsonl')
        cls.prepared = prepare_dataset(cls.records)

    def test_independent_statistical_oracle_500_unicode_values(self):
        rng = random.Random(42)
        values = [''.join(rng.choices('aAZ09! \t\n\u03bb\U0001f600', k=rng.randrange(80))) for _ in range(500)]
        actual = node_bridge('features', candidates=[{'value': v} for v in values])
        for value, vector in zip(values, actual, strict=True):
            d = max(1, len(value)); longest = run = 0; previous = None
            for point in value:
                run = run + 1 if point == previous else 1
                longest = max(longest, run); previous = point
            expected = [math.log1p(len(value)), len(set(value))/d,
                        sum('0' <= c <= '9' for c in value)/d,
                        sum('A' <= c <= 'Z' for c in value)/d,
                        sum('a' <= c <= 'z' for c in value)/d,
                        sum(33 <= ord(c) <= 126 and not c.isalnum() for c in value)/d,
                        sum(c in ' \t' for c in value)/d, sum(ord(c)>127 for c in value)/d,
                        longest/d, int('\n' in value)]
            np.testing.assert_allclose(vector[:10], expected, rtol=0, atol=1e-14)

    def test_schema_examples_discovery_and_deterministic_leakage_groups(self):
        p = self.prepared
        self.assertEqual(len(p['rows']), 16)
        self.assertEqual(sum(x['missed'] for x in p['discovery']), 0)
        self.assertEqual(sum(x['label'] for x in p['rows']), 8)
        split = plan_grouped_split(p)
        self.assertEqual(split, plan_grouped_split(p))
        partitions = list(split['partitions'].values())
        self.assertEqual(len(set(sum(partitions, []))), 8)
        duplicate = copy.deepcopy(p)
        for row in duplicate['rows']: row['value_sha256'] = 'same-value'
        with self.assertRaisesRegex(ValueError, 'eight'): plan_grouped_split(duplicate)

    def test_unicode_offsets_and_invalid_datasets(self):
        self.assertEqual(utf16_slice('\U0001f600abc',2,5),'abc')
        with self.assertRaises(ValueError): utf16_slice('\U0001f600abc',1,3)
        for mutate in [lambda r:r.update(annotation_complete=False),
                       lambda r:r['annotations'][0].update(end=10000),
                       lambda r:r['annotations'].append(dict(r['annotations'][0]))]:
            records=copy.deepcopy(self.records);mutate(records[0])
            with self.assertRaises(ValueError): prepare_dataset(records)
        with self.assertRaises(ValueError): prepare_dataset([self.records[0],self.records[0]])

    def test_approval_provenance_and_baseline_path_guards_never_fit(self):
        with patch('source_v2.training.RandomForestClassifier.fit', side_effect=AssertionError('Training forbidden')) as fit:
            with self.assertRaises(PermissionError): train_new_source_model(self.prepared, ROOT/'artifacts/source-v2/test')
            with self.assertRaises(PermissionError): validate_training_permission(self.prepared, approved=True)
            authorized = copy.deepcopy(self.prepared)
            for record in authorized['records']:record['provenance']['approved_for_training']=True
            with self.assertRaises(ValueError): train_new_source_model(authorized, ROOT, approved=True)
            fit.assert_not_called()
        with self.assertRaises(PermissionError):stage_model('not-an-artifact')

    def test_pure_tree_serialization_without_fitting(self):
        tree=SimpleNamespace(children_left=np.array([-1]),children_right=np.array([-1]),
            feature=np.array([-2]),threshold=np.array([-2.]),value=np.array([[[.25,.75]]]))
        result=serialize_trees([SimpleNamespace(tree_=tree)])
        self.assertEqual(result[0]['value'],[[.25,.75]])

    def test_notebook_default_executes_without_fitting_or_writing_weights(self):
        nb=json.loads((ROOT/'PushGuard_Source_V2_Training.ipynb').read_text(encoding='utf-8'))
        scope={'__name__':'__notebook_smoke__'}
        with patch('source_v2.training.RandomForestClassifier.fit', side_effect=AssertionError('Training forbidden')) as fit, \
             patch('source_v2.training.joblib.dump', side_effect=AssertionError('Weight writes forbidden')) as dump:
            for cell in nb['cells']:
                if cell['cell_type']=='code': exec(compile(''.join(cell['source']),'new_notebook','exec'),scope)
            fit.assert_not_called();dump.assert_not_called()
        self.assertFalse(scope['APPROVE_NEW_MODEL_TRAINING'])
        self.assertIsNone(scope['training_result'])

    def test_original_weights_preserved(self):
        self.assertEqual(hashlib.sha256((ROOT/'pushguard_model.pkl').read_bytes()).hexdigest(),
                         '8fb3c953dbeb6f7c0b85848a88f27cc0c020bbcdbcf02bac8a27fa14522f652c')

    def test_deployed_forest_against_independent_python_traversal(self):
        model = json.loads((ROOT / 'model/source-v2.json').read_text(encoding='utf-8'))
        contract = self.prepared['contract']
        self.assertEqual(model['schema_sha256'], contract['schemaSha256'])
        self.assertEqual(model['extractor_sha256'], contract['extractorSha256'])
        self.assertEqual(model['features'], contract['spec']['features'])
        self.assertTrue(node_bridge('validate-model', model=model)['valid'])
        vectors = [row['features'] for row in self.prepared['rows']]
        for tree in model['trees']:
            if tree['children_left'][0] == -1:
                continue
            feature = tree['feature'][0]
            threshold = np.float32(tree['threshold'][0])
            for value in (np.nextafter(threshold, np.float32(-np.inf)),
                          threshold, np.nextafter(threshold, np.float32(np.inf))):
                probe = vectors[0].copy()
                probe[feature] = float(value)
                vectors.append(probe)
        actual = node_bridge('predict-vectors', model=model, vectors=vectors)
        max_error = 0.0
        for vector, prediction in zip(vectors, actual, strict=True):
            values = struct.unpack('16f', struct.pack('16f', *vector))
            leaves = []
            for tree in model['trees']:
                node = 0
                while tree['children_left'][node] != -1:
                    branch = 'children_left' if values[tree['feature'][node]] <= tree['threshold'][node] else 'children_right'
                    node = tree[branch][node]
                leaves.append(tree['value'][node])
            expected = [math.fsum(leaf[i] for leaf in leaves) / len(leaves) for i in range(2)]
            max_error = max(max_error, *(abs(a - b) for a, b in zip(expected, prediction['probabilities'])))
            self.assertEqual(prediction['class'], int(expected[1] > expected[0]))
        self.assertLessEqual(max_error, 1e-12)
        print(f'\nDeployed source-v2 JSON traversal parity: {len(vectors)} vectors, max error {max_error:.3g}.', flush=True)


if __name__=='__main__':unittest.main()
