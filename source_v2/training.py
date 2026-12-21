"""Separate-model preparation and guarded training. Nothing trains on import."""
import hashlib
import json
from pathlib import Path
import random

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import precision_recall_fscore_support, confusion_matrix

from .preprocess import ROOT, node_bridge, validate_training_permission


def plan_grouped_split(prepared, seed=42):
    """Keep project/template groups and repeated candidate values in one partition."""
    records = {r['id']: r for r in prepared['records']}
    parent = {identifier: identifier for identifier in records}

    def find(identifier):
        while parent[identifier] != identifier:
            parent[identifier] = parent[parent[identifier]]
            identifier = parent[identifier]
        return identifier

    def union(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[max(a, b)] = min(a, b)

    seen = {}
    for record in records.values():
        for key in [('project', record['group_id']), ('template', record['template_family'])]:
            if key in seen:
                union(record['id'], seen[key])
            else:
                seen[key] = record['id']
    for row in prepared['rows']:
        key = ('value', row['value_sha256'])
        if key in seen:
            union(row['record_id'], seen[key])
        else:
            seen[key] = row['record_id']
    components = {}
    for identifier in sorted(records):
        components.setdefault(find(identifier), []).append(identifier)
    groups = sorted(components)
    if len(groups) < 8:
        raise ValueError('Need at least eight leakage-separated project/template/value components for four partitions.')
    random.Random(seed).shuffle(groups)
    n = len(groups)
    counts = {'test': max(1, round(n * .15)), 'calibration_reserved': max(1, round(n * .10)), 'validation': max(1, round(n * .15))}
    counts['train'] = n - sum(counts.values())
    cursor, partitions = 0, {}
    for name in ['test', 'calibration_reserved', 'validation', 'train']:
        selected = groups[cursor:cursor + counts[name]]
        partitions[name] = sorted(identifier for group in selected for identifier in components[group])
        cursor += counts[name]
    for identifiers in partitions.values():
        labels = {row['label'] for row in prepared['rows'] if row['record_id'] in identifiers}
        if labels != {0, 1}:
            raise ValueError('Every partition needs both candidate classes; provide more diverse labelled groups.')
    return {'seed': seed, 'components': components, 'partitions': partitions,
            'note': 'Approximate 60/15/10/15 group split; calibration partition reserved and unused by raw forest training.'}


def serialize_trees(estimators):
    """Pure parameter serialization; tests use hand-authored tree doubles, never fitted test models."""
    return [{'children_left': e.tree_.children_left.tolist(), 'children_right': e.tree_.children_right.tolist(),
             'feature': e.tree_.feature.tolist(), 'threshold': e.tree_.threshold.tolist(),
             'value': e.tree_.value[:, 0, :].tolist()} for e in estimators]


def export_payload(model, contract, training_approved=False):
    if training_approved is not True:
        raise PermissionError('Export requires an explicitly approved new-model training run.')
    names = contract['spec']['features']
    if (not isinstance(model, RandomForestClassifier) or model.n_features_in_ != 16
            or list(model.feature_names_in_) != names or list(model.classes_) != [0, 1]
            or len(model.estimators_) != 200 or sklearn.__version__ != '1.6.1'):
        raise ValueError('Only a separately trained, compatible 200-tree source-v2 forest may be exported.')
    return {'format_version': 2, 'schema_id': contract['spec']['schema_id'], 'version': contract['spec']['version'],
            'schema_sha256': contract['schemaSha256'], 'extractor_sha256': contract['extractorSha256'],
            'features': names, 'classes': [0, 1], 'input_dtype': 'float32', 'sklearn_version': sklearn.__version__,
            'n_estimators': 200, 'trained': True, 'calibrated': False, 'ready_for_browser': False,
            'approval': {'trainingApproved': True}, 'trees': serialize_trees(model.estimators_)}


def verify_export_parity(model, payload, vectors, names):
    if not vectors:
        raise ValueError('Export parity requires actual feature vectors.')
    # Include adjacent float32 probes for every tree root, in addition to source vectors.
    base = np.asarray(vectors, dtype=float).mean(axis=0)
    probes = [list(row) for row in vectors]
    for tree in payload['trees']:
        if tree['children_left'][0] == -1:
            continue
        feature, threshold = tree['feature'][0], tree['threshold'][0]
        rounded = np.float32(threshold)
        for value in [np.nextafter(rounded, np.float32(-np.inf)), rounded, np.nextafter(rounded, np.float32(np.inf))]:
            row = base.copy(); row[feature] = float(value); probes.append(row.tolist())
    js = []
    for offset in range(0, len(probes), 512):
        js.extend(node_bridge('predict-vectors', model=payload, vectors=probes[offset:offset + 512]))
    expected = model.predict_proba(pd.DataFrame(probes, columns=names))
    observed = np.array([item['probabilities'] for item in js])
    np.testing.assert_allclose(observed, expected, atol=1e-12, rtol=0)
    np.testing.assert_array_equal([item['class'] for item in js], model.predict(pd.DataFrame(probes, columns=names)))
    return {'vectors': len(probes), 'maxAbsoluteProbabilityError': float(np.max(np.abs(expected - observed)))}


def candidate_metrics(model, rows, names):
    expected = [row['label'] for row in rows]
    actual = model.predict(pd.DataFrame([row['features'] for row in rows], columns=names))
    p, r, f1, _ = precision_recall_fscore_support(expected, actual, average='binary', zero_division=0)
    tn, fp, fn, tp = confusion_matrix(expected, actual, labels=[0, 1]).ravel()
    return {'scope': 'Candidate classification, not end-to-end source discovery', 'precision': float(p), 'recall': float(r),
            'f1': float(f1), 'tp': int(tp), 'fp': int(fp), 'fn': int(fn), 'tn': int(tn)}


def source_metrics(prepared, identifiers, payload):
    records = [record for record in prepared['records'] if record['id'] in identifiers]
    files = [{'id': r['id'], 'name': r['filename'], 'language': r.get('language', 'Code'), 'content': r['source']} for r in records]
    # Five <=1 MiB files stay inside the real browser's 5 MiB scan cap.
    batches = [node_bridge('scan', files=files[i:i + 5], model=payload) for i in range(0, len(files), 5)]
    result = {'findings': [finding for batch in batches for finding in batch['findings']],
              'truncated': any(batch['truncated'] for batch in batches)}
    tp = fp = fn = 0
    for record in records:
        source = record['source'].replace('\r\n', '\n').replace('\r', '\n')
        expected = []
        for annotation in record['annotations']:
            prefix = source.encode('utf-16-le')[:annotation['start'] * 2].decode('utf-16-le')
            expected.append((prefix.count('\n') + 1, len(prefix.rsplit('\n', 1)[-1].encode('utf-16-le')) // 2 + 1))
        for finding in (f for f in result['findings'] if f['fileId'] == record['id']):
            key = (finding['line'], finding['column'])
            if key in expected:
                tp += 1; expected.remove(key)
            else:
                fp += 1
        fn += len(expected)
    return {'scope': 'End-to-end rule/model union; exact occurrence start location, category-independent binary credential detection',
            'tp': tp, 'fp': fp, 'fn': fn, 'precision': tp / (tp + fp) if tp + fp else None,
            'recall': tp / (tp + fn) if tp + fn else None, 'f1': 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else None,
            'truncated': result['truncated']}


def train_new_source_model(prepared, output_dir, approved=False):
    """The only fitting function. It is never invoked by default notebook execution."""
    validate_training_permission(prepared, approved)
    destination = Path(output_dir).resolve()
    allowed = (ROOT / 'artifacts' / 'source-v2').resolve()
    if not destination.is_relative_to(allowed):
        raise ValueError('New model output must stay under artifacts/source-v2; baseline paths are forbidden.')
    if destination.exists() and any(destination.iterdir()):
        raise FileExistsError('Use a new empty output directory; no artifact is overwritten.')
    split = plan_grouped_split(prepared)
    names = prepared['contract']['spec']['features']
    parts = {name: [row for row in prepared['rows'] if row['record_id'] in ids] for name, ids in split['partitions'].items()}
    model = RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=2, class_weight='balanced')
    model.fit(pd.DataFrame([row['features'] for row in parts['train']], columns=names), [row['label'] for row in parts['train']])
    payload = export_payload(model, prepared['contract'], training_approved=True)
    parity = verify_export_parity(model, payload, [row['features'] for row in prepared['rows']], names)
    payload['ready_for_browser'] = True
    report = {'schema': payload['schema_id'], 'calibrated': False, 'exportParity': parity,
              'candidateValidation': candidate_metrics(model, parts['validation'], names),
              'candidateTest': candidate_metrics(model, parts['test'], names),
              'sourceTest': source_metrics(prepared, split['partitions']['test'], payload),
              'calibrationPartition': 'Reserved, unused. Raw forest scores must not be described as calibrated confidence.'}
    split['reproducibility'] = {'extractor_sha256': prepared['contract']['extractorSha256'],
        'schema_sha256': prepared['contract']['schemaSha256'], 'sklearn_version': sklearn.__version__,
        'parameters': model.get_params(),
        'records': [{'id': record['id'], 'sha256': hashlib.sha256(json.dumps(record, sort_keys=True,
                     ensure_ascii=True).encode('utf-8')).hexdigest()} for record in prepared['records']]}
    destination.mkdir(parents=True, exist_ok=True)
    joblib.dump({'model': model, 'contract': prepared['contract'], 'trained': True}, destination / 'source_v2_model.pkl')
    for filename, contents in [('model.json', payload), ('split-manifest.json', split), ('evaluation.json', report)]:
        (destination / filename).write_text(json.dumps(contents, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    return {'model': model, 'payload': payload, 'report': report, 'output_dir': str(destination)}
