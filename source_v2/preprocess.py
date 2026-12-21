"""Use the canonical JavaScript extractor locally; never duplicate formulas in Python."""
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def node_bridge(operation, **payload):
    try:
        result = subprocess.run(['node', str(ROOT / 'scripts/source_v2_bridge.mjs')],
                                input=json.dumps({'operation': operation, **payload}, ensure_ascii=True),
                                text=True, encoding='utf-8', capture_output=True, cwd=ROOT, timeout=120, check=False)
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError('Source-v2 requires local Node 24 and the checked-in JavaScript extractor.') from error
    if result.returncode:
        raise ValueError('Source-v2 preprocessing failed. Review dataset structure; source contents are not logged.')
    return json.loads(result.stdout)


def contract_info():
    return node_bridge('info')


def normalized_source(source):
    return source.replace('\r\n', '\n').replace('\r', '\n')


def utf16_slice(source, start, end):
    if type(start) is not int or type(end) is not int or start < 0 or end <= start:
        raise ValueError('Annotation offsets must be increasing UTF-16 indices.')
    encoded = source.encode('utf-16-le')
    if end * 2 > len(encoded):
        raise ValueError('Annotation extends beyond normalized source.')
    try:
        return encoded[start * 2:end * 2].decode('utf-16-le')
    except UnicodeDecodeError as error:
        raise ValueError('An annotation splits a Unicode surrogate pair.') from error


def load_dataset(path):
    with Path(path).open(encoding='utf-8-sig') as handle:
        return [json.loads(line) for line in handle if line.strip()]


def prepare_dataset(records):
    """Validate complete source-level annotations and produce canonical feature rows."""
    if not isinstance(records, list) or not records:
        raise ValueError('A nonempty source dataset is required.')
    ids = set()
    files = []
    for record in records:
        if record.get('schema') != 'pushguard-source-dataset-v2' or record.get('annotation_complete') is not True:
            raise ValueError('Use the v2 dataset schema with complete annotations.')
        if not isinstance(record.get('id'), str) or record['id'] in ids or not record['id']:
            raise ValueError('Dataset record IDs must be unique nonempty strings.')
        ids.add(record['id'])
        if not all(isinstance(record.get(key), str) and record[key] for key in ['group_id', 'template_family', 'filename']):
            raise ValueError('Each file needs group_id, template_family and filename.')
        if not isinstance(record.get('source'), str) or not isinstance(record.get('annotations'), list):
            raise ValueError('Each record needs source text and an annotation array.')
        source = normalized_source(record['source'])
        seen_spans = []
        for annotation in record['annotations']:
            if annotation.get('label') != 1 or annotation.get('category') not in ['API key', 'Password', 'Authentication token', 'Database credential', 'Private key']:
                raise ValueError('Positive annotations need label=1 and a supported category.')
            start, end = annotation.get('start'), annotation.get('end')
            utf16_slice(source, start, end)
            if any(start < old_end and old_start < end for old_start, old_end in seen_spans):
                raise ValueError('Source annotations must not overlap.')
            seen_spans.append((start, end))
        files.append({'name': record['filename'], 'language': record.get('language', 'Code'), 'content': source})
    extracted = node_bridge('extract', files=files)
    rows, coverage = [], []
    for record, file, result in zip(records, files, extracted, strict=True):
        if result['truncated']:
            raise ValueError('Candidate limits truncate this dataset; split or review the source files.')
        matched = set()
        for candidate in result['candidates']:
            span = (candidate['start'], candidate['end'])
            exact = [i for i, a in enumerate(record['annotations']) if span == (a['start'], a['end'])]
            overlap = any(span[0] < a['end'] and a['start'] < span[1] for a in record['annotations'])
            if overlap and not exact:
                # Do not teach partially extracted positive values as benign negatives.
                continue
            if exact:
                matched.update(exact)
            value = utf16_slice(file['content'], *span)
            rows.append({'record_id': record['id'], 'group_id': record['group_id'],
                         'template_family': record['template_family'], 'features': candidate['features'],
                         'label': int(bool(exact)), 'start': span[0], 'end': span[1],
                         'value_sha256': hashlib.sha256(value.encode('utf-8')).hexdigest()})
        coverage.append({'record_id': record['id'], 'annotated': len(record['annotations']),
                         'matched': len(matched), 'missed': len(record['annotations']) - len(matched)})
    if not rows:
        raise ValueError('No v2 candidates were extracted.')
    return {'contract': contract_info(), 'records': records, 'rows': rows, 'discovery': coverage}


def validate_training_permission(prepared, approved=False):
    if approved is not True:
        raise PermissionError('New-model training requires explicit approval. The baseline must not be retrained.')
    if any(record.get('provenance', {}).get('approved_for_training') is not True
           or record.get('provenance', {}).get('kind') not in ['synthetic', 'authorized_sanitized']
           or not record.get('provenance', {}).get('rights') for record in prepared['records']):
        raise PermissionError('Every training record needs authorized, documented provenance. Schema examples are not training data.')
    if any(item['missed'] for item in prepared['discovery']):
        raise ValueError('Discovery misses annotated values. Fix or explicitly rescope the extractor before training.')
