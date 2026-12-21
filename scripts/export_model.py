"""Export the supplied fitted forest without fitting or modifying any estimator."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import joblib
import sklearn
from sklearn.ensemble import RandomForestClassifier
from features import FEATURES


def export_forest():
    if sklearn.__version__ != '1.6.1':
        raise RuntimeError('Export requires the original scikit-learn==1.6.1.')
    artifact = ROOT / 'pushguard_model.pkl'
    bundle = joblib.load(artifact)
    model = bundle['model']
    if (not isinstance(model, RandomForestClassifier)
            or bundle['sklearn_version'] != sklearn.__version__
            or bundle['features'] != FEATURES
            or list(model.feature_names_in_) != FEATURES
            or list(model.classes_) != [0, 1]
            or model.n_outputs_ != 1
            or len(model.estimators_) != 200):
        raise RuntimeError('Unexpected original model or feature schema.')
    trees = []
    for estimator in model.estimators_:
        tree = estimator.tree_
        trees.append({
            'children_left': tree.children_left.tolist(),
            'children_right': tree.children_right.tolist(),
            'feature': tree.feature.tolist(),
            'threshold': tree.threshold.tolist(),
            # In sklearn 1.6.1 these are the probabilities returned by each tree.
            'value': tree.value[:, 0, :].tolist(),
        })
    return {
        'format_version': 1,
        'model_type': 'RandomForestClassifier',
        'sklearn_version': sklearn.__version__,
        'source_sha256': hashlib.sha256(artifact.read_bytes()).hexdigest(),
        'input_dtype': 'float32',
        'classes': [0, 1],
        'features': FEATURES,
        'n_estimators': len(trees),
        'trees': trees,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify the committed export is current.')
    args = parser.parse_args()
    target = ROOT / 'model' / 'forest.json'
    serialized = json.dumps(export_forest(), separators=(',', ':'), allow_nan=False) + '\n'
    if args.check:
        if not target.is_file() or target.read_text(encoding='utf-8') != serialized:
            raise SystemExit('Model JSON is missing or differs from the original pickle. Re-export it.')
        print('Verified: all 200 exported trees match the original artifact.')
    else:
        target.parent.mkdir(exist_ok=True)
        target.write_text(serialized, encoding='utf-8', newline='\n')
        print(f'Exported 200 trees to {target.relative_to(ROOT)} ({len(serialized):,} bytes).')


if __name__ == '__main__':
    main()
