"""Locate this build by the complete digest of the root HTML, never by mtime."""
import hashlib
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def _unique_fields(fields):
    record = dict(fields)
    if len(record) != len(fields):
        raise ValueError('Duplicate archive metadata field')
    return record


def current_archive(root=ROOT, override=''):
    root = Path(root).resolve()
    page = (root / '萌芽保卫战.html').read_bytes()
    sha = hashlib.sha256(page).hexdigest()
    return archive_for_hash(sha, root, override, len(page))


def archive_for_hash(sha, root=ROOT, override='', size=None):
    """Find the unique pair.json for a known build, including a previous build."""
    if not isinstance(sha, str) or not re.fullmatch('[0-9a-f]{64}', sha):
        raise ValueError('Expected a complete lowercase SHA-256')
    root = Path(root).resolve()
    files = ([root / override / 'pair.json'] if override else
             (root / '.build').glob('sprout-*/pair.json'))
    matches = []
    for path in files:
        pair = json.loads(path.read_text(encoding='utf-8-sig'), object_pairs_hook=_unique_fields)
        if pair.get('current') != sha:
            continue
        if size is None or (type(pair.get('bytes')) is int and pair['bytes'] == size):
            matches.append(path.parent.resolve())
    if len(matches) != 1:
        raise ValueError(f'Expected one current archive for {sha}, found {len(matches)}')
    return matches[0]


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', default='')
    print(current_archive(override=parser.parse_args().archive))
