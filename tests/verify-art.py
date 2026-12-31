"""Static full-resolution checks for the supplied JPEGs and their WebP cutouts."""
from argparse import ArgumentParser
from pathlib import Path

from PIL import Image


def check(condition, name, detail):
    if not condition:
        raise ValueError(f'{name}: {detail}')


def verify(source, assets):
    originals = {path.stem: path for path in source.glob('*.jpg')}
    derived = {path.stem: path for path in assets.glob('*.webp')}
    check(len(originals) == 24 and originals.keys() == derived.keys(), source, 'expected 24 matched names')
    backgrounds = {'bg-garden-day', 'bg-garden-night', 'bg-menu'}
    check(backgrounds <= derived.keys() and 'zombie-boss' in derived, assets, 'missing background or boss')
    for name, path in sorted(derived.items()):
        bg = name in backgrounds
        with Image.open(originals[name]) as jpg:
            check(jpg.format == 'JPEG' and jpg.size == ((1280, 720) if bg else (1024, 1024)),
                  name, 'unexpected source format or dimensions')
            jpg.load()
        with Image.open(path) as art:
            check(art.format == 'WEBP', name, 'wrong file type')
            art.load()
            if bg:
                check(art.mode == 'RGB' and art.size == (1280, 720), name, 'expected opaque backdrop')
                continue
            check(art.mode == 'RGBA', name, 'missing alpha channel')
            alpha = art.getchannel('A')
            w, h = alpha.size
            bounds = alpha.getbbox()
            check(bounds and bounds[0] >= 2 and bounds[1] >= 2 and
                  bounds[2] <= w - 2 and bounds[3] <= h - 2, name, 'need two clear pixels on each side')
            hist = alpha.histogram()
            check(hist[0] > .15*w*h and hist[255] > .25*w*h and sum(hist[16:240]) > .005*w*h,
                  name, 'cutout must include clear, solid and antialiased pixels')
            if name == 'zombie-boss':
                # The gap is fully enclosed. Flood filling from the frame alone leaves it white.
                for x, label, expected in [(.22, 'sceptre', 255), (.275, 'gap', 0), (.44, 'cheek', 255)]:
                    value = alpha.getpixel((round(x*w), round(.53*h)))
                    check(abs(value - expected) <= 3, name, f'{label} alpha {value}, expected {expected}')
    print('PASS 24 JPEG/WebP pairs, 3 backdrops, 21 padded cutouts, boss sceptre and cheek gap')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=root / 'assets-art')
    parser.add_argument('--assets', type=Path, default=root / 'src' / 'art')
    args = parser.parse_args()
    verify(args.source, args.assets)

