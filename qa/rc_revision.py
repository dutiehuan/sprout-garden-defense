"""Drive the second 3.2.0 candidate with the original checks and a separate output tree."""
from hashlib import sha256
import importlib
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
RC = ROOT / '.build/rc320-r2'
PAGE = RC / 'release/萌芽保卫战.html'
PIN = '64df5d46b6eacdb0b4c0c843c5de19fc83f06dd26580d9b7daa72686dd749711'


def main():
    if len(sys.argv) < 2:
        raise SystemExit('usage: rc_revision.py suite|perf|audio|art|wave [original options]')
    job = sys.argv.pop(1)
    if sha256(PAGE.read_bytes()).hexdigest() != PIN or PAGE.read_bytes() != (ROOT / PAGE.name).read_bytes():
        raise SystemExit('R2 page changed')
    if job == 'suite':
        import argparse
        import rc_suite as s
        s.RC, s.NEW = RC, PAGE
        parser = argparse.ArgumentParser()
        parser.add_argument('folder')
        parser.add_argument('groups', nargs='*')
        parser.add_argument('--workers', type=int, default=5)
        a = parser.parse_args()
        if Path(a.folder).name != a.folder or not a.folder.startswith('suite-'):
            parser.error('expected a suite-* output in the revision directory')
        s.run(RC / a.folder, a.groups, a.workers)
    elif job == 'perf':
        perf = importlib.import_module('rc-perf')
        perf.RC = RC
        perf.main()
    elif job == 'audio':
        import rc_focus as audio
        audio.RC, audio.OUT, audio.PCM = RC, RC / 'focus-review', RC / 'checks/pcm'
        audio.main()
    elif job == 'art':
        import rc_art_review as art
        art.RC, art.ART, art.OUT = RC, RC / 'art', RC / 'art-review'
        art.KIT = art.OUT / art.KIT.name
        art.BUILD = PIN
        art.MANIFEST = (RC / 'release/art.sha256').read_text('ascii').strip()
        art.main()
    elif job == 'wave':
        import rc_wave as wave
        wave.RC, wave.OUT, wave.RELEASE = RC, RC / 'wave-review', RC / 'wave-release'
        wave.main()
    else:
        raise SystemExit('unknown check ' + job)


if __name__ == '__main__':
    main()
