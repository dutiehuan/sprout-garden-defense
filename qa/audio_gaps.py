"""Locate native/fallback mix differences between the standard offline arena windows."""
import argparse
import json
import math
from pathlib import Path

if __package__:
    from .audio_audit import RATE, check_mix, check_windows, number, read, require, verify
else:
    from audio_audit import RATE, check_mix, check_windows, number, read, require, verify


BUSES = ("master", "effects", "music")
THRESHOLD = 1e-6  # Diagnostic resolution, not a hearing or release criterion.


def blocks(row):
    f = row["frames"]
    spans = dict(setup=(0, f["volley"]),
                 fadeIn=(f["unmute"], f["unmute"] + math.ceil(RATE * .125)),
                 seatChange=(f["switchSeats"], f["switchSeats"] + math.ceil(RATE * .015)),
                 ending=(f["firstCue"] + math.ceil(RATE * .015), row["master"]["samples"]))
    gaps = row["gaps"]
    require(set(gaps) == set(spans), "missing gap")
    meters = [b["master"] for b in row["windows"].values()]
    for name, (start, end) in spans.items():
        for block in gaps[name]:
            size = min(end - start, 128)
            require(size > 0 and type(block["start"]) is int and block["start"] == start,
                    name + " block position")
            for bus in BUSES:
                m = block[bus]
                require(type(m["samples"]) is int and m["samples"] == size and number(m["rms"])
                        and number(m["peak"]) and 0 <= m["rms"] <= m["peak"] < 1
                        and m["peak"] <= m["rms"] * math.sqrt(size) + 1e-12, name + " " + bus)
            meters.append(block["master"])
            start += size
        require(start == end, name + " incomplete")
    n = sum(m["samples"] for m in meters)
    rms = math.sqrt(math.fsum(m["rms"] ** 2 * m["samples"] for m in meters) / n)
    require(n == row["master"]["samples"] and max(m["peak"] for m in meters) == row["master"]["peak"]
            and abs(rms - row["master"]["rms"]) < 1e-10, "inconsistent full render")
    return gaps


def compare(report, original, sha, *, baseline=False):
    require(report["sha256"] == sha and report["passed"] is True and report["errors"] == []
            and report["edge"] == original["edge"] and len(report["rows"]) == 2
            and all(r["rate"] == RATE for r in report["rows"]), "gap capture provenance")
    # Reuse the complete scenario and meter validation with the existing 48 kHz controls.
    check_windows(original, sha, "audio-arena")
    controls = [r for r in original["rows"] if r["rate"] != RATE]
    check_windows(report | {"rows": report["rows"] + controls}, sha, "audio-arena")
    rows = sorted(report["rows"], key=lambda r: r["legacy"])
    for row in rows:
        previous = next(r for r in original["rows"] if r["rate"] == RATE and r["legacy"] == row["legacy"])
        require(previous["checks"] == row["checks"] and previous["refusals"] == row["refusals"],
                "different replay scenario")
        meters = [(previous["master"], row["master"])]
        meters.extend((previous["windows"][name][bus], meter)
                      for name, buses in row["windows"].items() for bus, meter in buses.items())
        require(all(abs(a[k] - b[k]) <= THRESHOLD for a, b in meters for k in ("peak", "rms")),
                "different replay levels")
    native, fallback = map(blocks, rows)
    seat_change = []
    for legacy, capture in ((False, native), (True, fallback)):
        # 12 ms at 44.1 kHz spans five blocks. The final 22 frames of the
        # 15 ms excerpt fall entirely after the expected release. Two paths
        # can agree even if both are silent or both leak into the next scene.
        levels = [b["effects"] for b in capture["seatChange"]]
        silent = levels[-1]["samples"] if levels[-1]["peak"] == 0 else 0
        active = sum(m["rms"] > 0 for m in levels[:-1])
        seat_change.append(dict(legacy=legacy, firstRms=levels[0]["rms"], activeBlocks=active,
                                silentEndSamples=silent))
        require(baseline or (active == 5 and silent == 22 and levels[0]["rms"] > .01), "seat release")
    differences = []
    for name in native:
        for a, b in zip(native[name], fallback[name]):
            for block in (a, b):
                check_mix(block, f"{name} {block['start']}")
            for bus in BUSES:
                if max(abs(a[bus][k] - b[bus][k]) for k in ("peak", "rms")) > THRESHOLD:
                    differences.append(dict(interval=name, bus=bus, start=a["start"],
                                            native=a[bus], fallback=b[bus]))
    return dict(sha256=sha, edge=report["edge"], rate=RATE, diagnosticThreshold=THRESHOLD,
                scope="Per-block mix statistics for the four gaps only. No audibility verdict.",
                blocks=sum(map(len, native.values())), differences=differences, seatChange=seat_change)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--baseline", action="store_true", help="Report a known pre-fix release for comparison")
    args = parser.parse_args()
    sha = verify(args.archive)["sha256"]
    report = compare(read(args.directory / (sha + ".gaps.json")),
                     read(args.archive / "audio-arena" / (sha + ".json")), sha, baseline=args.baseline)
    (args.directory / "gaps-audit.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(sha, report["blocks"], "block pairs,", len(report["differences"]), "bus differences")
