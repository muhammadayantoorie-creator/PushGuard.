"""Stage a separately approved, parity-verified v2 JSON artifact. Never touch the baseline."""
import argparse
import json
from pathlib import Path
from .preprocess import ROOT, node_bridge


def stage_model(artifact, approved=False):
    if approved is not True:
        raise PermissionError('Deploying a new source model requires separate activation approval.')
    source = Path(artifact).resolve()
    if not source.is_relative_to((ROOT / 'artifacts/source-v2').resolve()):
        raise ValueError('Select a reviewed artifact under artifacts/source-v2.')
    model = json.loads(source.read_text(encoding='utf-8'))
    node_bridge('validate-model', model=model)
    target = ROOT / 'model/source-v2.json'
    if target.exists():
        raise FileExistsError('A v2 model is already staged. Review versioned replacement explicitly.')
    target.write_text(json.dumps(model, separators=(',', ':'), allow_nan=False) + '\n', encoding='utf-8')
    return target


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifact')
    parser.add_argument('--approve-activation', action='store_true')
    arguments = parser.parse_args()
    print(stage_model(arguments.artifact, approved=arguments.approve_activation))
