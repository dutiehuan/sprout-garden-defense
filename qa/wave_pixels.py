"""Replay the signed RGB contrast test in turn-wave.cjs on saved screenshots."""
import math

from PIL import Image, ImageChops


def _number(value):
    return type(value) in (int, float) and math.isfinite(value)


def _box(label, dpr, size):
    bounds = label.get('bounds')
    if not isinstance(bounds, (list, tuple)) or len(bounds) != 4 or not all(map(_number, bounds)):
        raise ValueError('invalid glyph bounds')
    left, top, right, bottom = bounds
    if left >= right or top >= bottom:
        raise ValueError('empty glyph bounds')
    x, y = math.floor(left*dpr) - 1, math.floor(top*dpr) - 1
    stop_x = x + math.ceil((right-left)*dpr) + 3
    stop_y = y + math.ceil((bottom-top)*dpr) + 3
    if x < 0 or y < 0 or stop_x > size[0] or stop_y > size[1]:
        raise ValueError('padded glyph box outside screenshot')
    return x, y, stop_x, stop_y


def _measure(actual_on, actual_off, reference_on, reference_off):
    # Python integer subtraction keeps the sign, including the full -510..510
    # contrast-error range. Count each pixel once even if several channels differ.
    visible = expected = missing = 0
    for i in range(0, len(reference_on), 3):
        ref = [reference_on[j] - reference_off[j] for j in range(i, i+3)]
        if max(map(abs, ref)) <= 24:
            continue
        expected += 1
        actual = [actual_on[j] - actual_off[j] for j in range(i, i+3)]
        visible += max(map(abs, actual)) > 24
        missing += any(abs(a-b) > 4 for a, b in zip(actual, ref))
    if not expected:
        raise ValueError('empty reference ink')
    return dict(visible=visible, expected=expected, missing=missing)


def _full_mask(on, off, labels, boxes, dpr):
    """Bind each reported ink box to the full screenshot, including its edges."""
    r, g, b = ImageChops.difference(on, off).split()
    mask = ImageChops.lighter(r, ImageChops.lighter(g, b)).point(lambda x: 255 if x > 24 else 0)
    for label, box in zip(labels, boxes):
        l, t, r, b = [math.floor(x*dpr) for x in label['bounds']]
        x, y = box[:2]
        if mask.crop(box).getbbox() != (l-x, t-y, r+1-x, b+1-y):
            raise ValueError('recorded box differs from screenshot ink')
        mask.paste(0, box)
    if mask.getbbox():
        raise ValueError('contrast outside the three glyph boxes')


def compare(paths, labels, dpr, *, viewport=None):
    """Compare actual on/off and reference on/off PNGs for three wave labels.

    The recorded viewport must map to exactly dpr pixels per CSS pixel on both
    axes. Bounds use CSS pixel centers. An empty actual image is a valid mask
    control, whereas every reference label must have measurable ink. For a
    stable DPR-aligned replay, pass viewport to check all pixels in both pairs.
    """
    if len(paths) != 4 or len(labels) != 3:
        raise ValueError('expected four PNGs and three wave labels')
    if not _number(dpr) or dpr <= 0:
        raise ValueError('invalid DPR')
    size = None
    crops = []
    on = None
    for path in paths:
        with Image.open(path) as image:
            if image.format != 'PNG':
                raise ValueError('expected PNG screenshot')
            if size is None:
                size = image.size
                if viewport is not None and size != tuple(x*dpr for x in viewport):
                    raise ValueError('screenshot dimensions differ from viewport')
                boxes = [_box(label, dpr, size) for label in labels]
            elif image.size != size:
                raise ValueError('viewport changed during composite check')
            crops.append([image.crop(box).convert('RGB').tobytes() for box in boxes])
            if viewport is not None:
                if on is None:
                    on = image.convert('RGB')
                else:
                    _full_mask(on, image.convert('RGB'), labels, boxes, dpr)
                    on = None
    return [_measure(*quad) for quad in zip(*crops)]
