"""Independently recompute isolated voice releases from qa/audio-release.cjs captures."""
import argparse
import hashlib
import json
import math
from pathlib import Path

if __package__:
    from .audio_audit import number, read, require
else:
    from audio_audit import number, read, require


PROBE = Path(__file__).with_name("audio-release.cjs")
TOLERANCE = 1e-6  # Absolute envelope error for a unit input. No audibility inference.
RATES = (44100, 48000, 96000)


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def cases():
    for rate in RATES:
        # Rendering is interrupted at the first 128-frame boundary at or after
        # 2.50 s and 2.58 s. Also sample neighbouring blocks and a later decay.
        start = math.ceil(2500 * rate / 128000) * 128
        switch = math.ceil(2580 * rate / 128000) * 128
        late = start + 128 * (230 * rate // 128000)
        for end in (start + 128, start + 384, switch - 128, switch, switch + 128, late):
            for legacy in (False, True):
                yield rate, start, end, legacy


def envelope(age):
    # First note of 'correct' rises to .16 in 6 ms, then falls to .0001 at 360 ms.
    if age < .006:
        return .16 * age / .006
    return .16 * math.exp(math.log(.0001 / .16) * (age - .006) / .354)


def check(data, sha, *, baseline=False):
    require(data["build"] == sha and data["script"] == digest(PROBE)
            and isinstance(data["version"], str) and data["version"].strip(), "release provenance")
    expected = set(cases())
    failures = []
    worst = 0.
    samples = 0
    for row in data["rows"]:
        key = rate, start, end, legacy = tuple(row[k] for k in ("rate", "start", "end", "legacy"))
        require(all(type(v) is int for v in (rate, start, end)) and type(legacy) is bool
                and key in expected, "duplicate or invalid release cases")
        expected.remove(key)
        tail = row["tail"]
        require(isinstance(tail, list) and len(tail) == rate // 50
                and all(number(x) and 0 <= x <= .16 for x in tail), "20 ms release samples")
        previous = envelope((end - start - 1) / rate)
        require(all(number(row[k]) and abs(row[k] - previous) <= TOLERANCE
                    for k in ("param", "before")), "pre-release sample")
        level = envelope((end - start) / rate)
        limit = math.ceil(12 * rate / 1000)
        error = max(abs(x - level * max(0, 1 - i * 1000 / (12 * rate))) for i, x in enumerate(tail))
        worst = max(error, worst)
        samples += len(tail)
        # A tiny non-zero sample beyond the stop is still a leak. Require a
        # complete tail even where the last non-zero sample is below tolerance.
        if error > TOLERANCE or not all(tail[:limit]) or any(tail[limit:]):
            failures.append(dict(rate=rate, start=start, end=end, legacy=legacy, silent=not any(tail),
                                 error=error, expected=level, first=tail[0]))
    require(not expected, "missing release cases")
    failures.sort(key=lambda r: (r["rate"], r["end"], r["legacy"]))
    require(baseline or not failures, f"release error in {len(failures)} cases")
    return dict(sha256=sha, edge=data["version"], cases=len(data["rows"]), samples=samples,
                maxError=worst, failures=failures)


def verify(base, previous):
    pair = read(base / "pair.json")
    before, after = pair["previous"], pair["current"]
    reports = []
    for directory, sha in ((previous, before), (base, after)):
        page = directory / "check/萌芽保卫战.html"
        meta = read(directory / "pair.json")
        require(digest(page) == meta["current"] == sha and meta["bytes"] == page.stat().st_size
                and (directory / "sound.done").read_text().strip().lower() == sha, "release archive")
        path = directory / "audio-next/release" / (sha + ".json")
        reports.append(check(read(path), sha, baseline=directory == previous))
    require(reports[0]["edge"] == reports[1]["edge"] and before != after, "release pair")
    return dict(sha256=after, previous=before, probeSha256=digest(PROBE), tolerance=TOLERANCE,
                before=reports[0], after=reports[1])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("previous", type=Path)
    args = parser.parse_args()
    result = verify(args.archive, args.previous)
    target = args.archive / "audio-next/release-audit.json"
    target.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    for key in ("before", "after"):
        r = result[key]
        print(r["sha256"], r["samples"], "samples,", len(r["failures"]), "failures of",
              r["cases"], "max error", r["maxError"])
