"""Check the PNGs saved by viewport-gallery.cjs against the current game."""

import argparse
import hashlib
import json
from collections import defaultdict
from io import BytesIO
from math import ceil
from pathlib import Path

from PIL import Image


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_wave(image, row, dpr):
    # Canvas coordinates alone cannot catch a later paint covering a label.
    bar = row["wave"]
    halves = []
    for i, label in enumerate(row["labels"]):
        left = (bar["left"] + i * bar["width"] / 2) * dpr
        top = bar["top"] * dpr
        width, height = bar["width"] * dpr / 2, bar["height"] * dpr
        crop = image.crop((round(left + width * .03), round(top + height * .15),
                           round(left + width * .97), round(top + height * .85))).convert("RGB")
        pixels = crop.get_flattened_data() if hasattr(crop, "get_flattened_data") else crop.getdata()
        dark = sum(r < 130 and g < 100 and b < 90 for r, g, b in pixels)
        require(dark > len(pixels) * .45, row["image"] + " missing status background")
        # Incoming waves use gold type in the right column instead of cream.
        gold = i == 1 and row["id"] in ("incoming", "warning")
        ink = [(n % crop.width, n // crop.width) for n, (r, g, b) in enumerate(pixels)
               if r > 186 and g > 168 and b > (86 if gold else 140) and g - b > 12]
        message = row["image"] + " missing or covered " + label["text"]
        # A few antialiased edge pixels can span a whole masked label.
        # Count pixels inside its measured text box as well as checking extent.
        x0, y0, x1, y1 = (round(label[k] * dpr) for k in ("left", "top", "right", "bottom"))
        dx, dy = round(left + width * .03), round(top + height * .15)
        text_ink = [(x + dx, y + dy) for x, y in ink
                    if x0 <= x + dx < x1 and y0 <= y + dy < y1]
        span = x1 - x0
        require(span > 0 and y1 > y0 and len(text_ink) > span * (y1 - y0) * .10, message)
        # A bar can still have plenty of ink after losing a digit or a word.
        # Test both ends and internal gaps within the actual text bounds.
        columns = sorted({x for x, _ in text_ink})
        require(max(columns[0] - x0, x1 - 1 - columns[-1]) <= max(2, span * .06), message)
        require(all(right - left - 1 <= span * .15 for left, right in zip(columns, columns[1:])), message)
        xs, ys = zip(*ink)
        require(max(xs) - min(xs) >= (label["right"] - label["left"]) * dpr * .75, message)
        require(max(ys) - min(ys) >= (label["bottom"] - label["top"]) * dpr * .55, message)
        halves.append((min(xs) + dx, max(xs) + dx))
    require(len(halves) == 2 and halves[0][1] < halves[1][0], row["image"] + " wave columns")
    return halves[1][0] - halves[0][1]


def check_masks(image, row, dpr):
    """A solid overlay must fail even when most of the text remains visible."""
    count = 0
    for label in row["labels"]:
        x, y, end, bottom = (round(label[k] * dpr) for k in ("left", "top", "right", "bottom"))
        part = ceil((end - x) * .09)
        mid = (x + end) // 2
        for start, stop in [(x, end), (x, x + part), (end - part, end), (mid - part, mid + part)]:
            masked = image.copy()
            masked.paste((80, 50, 27), (start, y, stop, bottom))
            try:
                check_wave(masked, row, dpr)
            except ValueError as error:
                if label["text"] not in str(error):
                    raise
                count += 1
            else:
                raise ValueError(f'{row["image"]} undetected cover {label["text"]} at {start}..{stop}')
    return count


def verify(folder, sha, mask_test=False):
    doc = json.loads((folder / "report.json").read_bytes())
    require(doc["sha256"] == sha, "gallery is from a different build")
    require(doc["complete"] and not doc["errors"], "incomplete run or browser errors")
    require(doc["immediateTaps"] == [1, 2, 1], "rotation input failed")
    dpr = doc["dpr"]
    states, seen, gaps = defaultdict(list), set(), []
    frames = {}
    pictures = lists = masks = 0
    for row in doc["screens"]:
        require(not row["issues"], row["issues"])
        w, h = row["width"], row["height"]
        for key in ("image", "list"):
            name = row.get(key)
            if not name:
                continue
            require(Path(name).name == name and name not in seen, name)
            seen.add(name)
            png = (folder / name).read_bytes()
            with Image.open(BytesIO(png)) as im:
                require(im.format == "PNG", name)
                if key == "image":
                    require(im.size == (round(w * dpr), round(h * dpr)), name)
                    require(bool(row.get("list")) == (row["scroll"] > 1), name)
                    # A ready DOM can still be showing the prior frame. A symmetric
                    # screen may legitimately look identical when only the inset moves.
                    frame = hashlib.sha256(png).digest()
                    state, first = frames.setdefault(frame, (row["id"], name))
                    require(state == row["id"], f"same screenshot for different states: {first}, {name}")
                    states[row["id"]].append((w, h, row["insets"]))
                    pictures += 1
                else:
                    require(im.height > row["scroll"], name)
                    lists += 1
                im.verify()
        if row["image"] and row["id"] in ("play", "incoming", "warning", "last"):
            with Image.open(folder / row["image"]) as im:
                gaps.append(check_wave(im, row, dpr))
                if mask_test:
                    masks += check_masks(im, row, dpr)
    require(set(states) == {s["id"] for s in doc["screens"]}, "missing state screenshots")
    sizes = states["home"]
    require(any(w > h for w, h, _ in sizes) and any(w < h for w, h, _ in sizes), "missing rotation")
    require(all(sequence == sizes for sequence in states.values()), "inconsistent screenshot sets")
    require(len(gaps) == 4 * len(sizes), "missing wave screenshots")
    return dict(engine=doc["engine"], states=len(states), checks=len(doc["screens"]), images=pictures,
                lists=lists, waveImages=len(gaps), rejectedMasks=masks, minimumGapPixels=min(gaps), sha256=sha)


if __name__ == "__main__":
    game = Path(__file__).resolve().parents[1] / "萌芽保卫战.html"
    digest = hashlib.sha256(game.read_bytes()).hexdigest()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="+", type=Path)
    parser.add_argument("--mask-test", action="store_true", help="try full and partial covers on every wave label")
    args = parser.parse_args()
    print(json.dumps([verify(p, digest, args.mask_test) for p in args.folders], indent=2))
