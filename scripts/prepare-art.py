"""Build the game's offline WebP illustrations with Pillow. Keep original JPEGs intact."""
from pathlib import Path
from PIL import Image, ImageChops as C, ImageFilter as F, ImageDraw, ImageOps
import sys

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'assets-art'
dest = root / 'src' / 'art'

# White snow and fine stems connect to the studio background. Keep their
# hand-corrected masks and the original JPEG colours in the runtime cutouts.
mask_padding = {
    'plant-peashooter': 2, 'plant-snowpea': 2, 'plant-mushroom': 2,
    'plant-repeater': 2, 'plant-cherrybomb': 5, 'plant-cactus': 5,
}

# Lower outlines in the supplied square originals. Cast shadows can be
# coloured by the figure, so a saturation threshold alone would keep them.
feet = {
    'plant-peashooter': [(423, 832), (498, 848), (510, 872), (534, 881), (565, 881), (596, 868), (608, 842), (695, 832)],
    'plant-snowpea': [(360, 839), (418, 885), (480, 902), (607, 901), (658, 886), (692, 849), (711, 828)],
    'plant-mushroom': [(249, 811), (321, 868), (393, 892), (495, 904), (580, 894), (649, 870), (700, 836), (727, 797)],
    'icon-sun': [(400, 868), (490, 872), (518, 914), (533, 909), (556, 865), (680, 851)],
    'icon-coin': [(55, 835), (417, 881), (651, 884), (818, 815)],
}


def matte(im, name):
    # The studio floor is darker than the sky. Trace its low-chroma pixels
    # from the frame, keeping white eyes, teeth and reflections inside the figure.
    small = im.resize((512, 512), Image.Resampling.LANCZOS)
    r, g, b = small.split()
    lo = C.darker(C.darker(r, g), b)
    hi = C.lighter(C.lighter(r, g), b)
    chroma = C.subtract(hi, lo)
    grey = small.convert('L')
    limit = 19 if name != 'zombie-boss' else 22
    color = chroma.point(lambda v: 255 if v >= limit else 0)
    shade = grey.point(lambda v: 255 if v <= 148 else 0)
    detail = C.subtract(grey.filter(F.MaxFilter(3)), grey.filter(F.MinFilter(3)))
    curve = detail.point(lambda v: 255 if v >= 22 else 0)
    walls = C.lighter(C.lighter(shade, color), curve)
    edges = ImageOps.expand(walls, 1, fill=0)
    ImageDraw.floodfill(edges, (0, 0), 127)
    if name == 'zombie-boss':
        # Background trapped between the sceptre and cheek, in the padded 512px mask.
        ImageDraw.floodfill(edges, (165, 263), 127)
    mask = ImageOps.crop(edges, 1).point(lambda v: 0 if v == 127 else 255)
    if name == 'zombie-cone':
        # Reconnect the white reflective stripe to both orange edges.
        ImageDraw.Draw(mask).polygon([(252,78), (325,79), (332,142), (229,130)], fill=255)
    if name in feet:
        points = [(x//2, y//2) for x, y in feet[name]]
        ImageDraw.Draw(mask).polygon([(0,points[0][1]), *points,
                                      (512,points[-1][1]), (512,512), (0,512)], fill=0)
    mask = mask.filter(F.MinFilter(5)).filter(F.MaxFilter(3))
    mask = mask.filter(F.GaussianBlur(.7)).resize(im.size, Image.Resampling.BICUBIC)
    im.putalpha(mask)
    return im.crop(mask.getbbox())


def build():
    files = sorted(source.glob('*.jpg'))
    if len(files) != 24:
        raise ValueError('Expected 24 JPEG illustrations')
    masks = {p.stem: p for p in (source / 'mattes').glob('*.png')}
    if masks.keys() != mask_padding.keys() or not masks.keys() <= {p.stem for p in files}:
        raise ValueError('Expected six matching plant masks in mattes/')
    dest.mkdir(parents=True, exist_ok=True)
    for file in files:
        im = Image.open(file).convert('RGB')
        name = file.stem
        options = dict(quality=96)
        if name.startswith('bg-'):
            im.thumbnail((1280, 720), Image.Resampling.LANCZOS)
        else:
            if im.size != (1024,1024):
                raise ValueError('Check matte coordinates for ' + name)
            if name in masks:
                with Image.open(masks[name]) as mask:
                    if mask.mode != 'L' or mask.size != im.size or not mask.getbbox():
                        raise ValueError('Invalid mask for ' + name)
                    im.putalpha(mask)
                    im = im.crop(mask.getbbox())
                options = dict(lossless=True)
            else:
                im = matte(im, name)
            # Keep every source pixel inside the cutout. The renderer selects
            # the projection for cards, high-DPI battle actors and the atlas.
            im = ImageOps.expand(im, border=mask_padding.get(name, 2), fill=(0, 0, 0, 0))
        im.save(dest / (name + '.webp'), method=6, **options)
        print(name, *im.size)


if __name__ == '__main__':
    build()

