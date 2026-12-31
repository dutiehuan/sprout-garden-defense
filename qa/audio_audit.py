"""Cross-check an existing audio archive. Never starts a browser or marks a group done."""
import argparse
import hashlib
import itertools
import json
import math
import sys
import wave
from array import array
from pathlib import Path


RATE = 44100
RATES = (RATE, 48000)
EVENTS = ((0, "shoot"), (.26, "hit"), (.65, "frost"), (.91, "hit"), (1.27, "chomp"),
          (1.7, "fall"), (2.26, "blast"), (2.96, "ultimate"), (4.12, "nova"), (4.74, "thunder"))


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def require(valid, label):
    if not valid:
        raise ValueError(label)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def matrix(data, sha, **dimensions):
    require(data["sha256"] == sha, "stale audio report")
    remaining = set(itertools.product(*dimensions.values()))
    for row in data["rows"]:
        key = tuple(row[k] for k in dimensions)
        require(type(row["legacy"]) is bool and type(row["rate"]) is int and key in remaining,
                f"duplicate or invalid case {key}")
        remaining.remove(key)
    require(not remaining, f"missing cases {remaining}")


def check_returns(data, sha, *, baseline=False):
    matrix(data, sha, rate=RATES, legacy=(True, False),
           scenario=("fresh", "afterHit", "afterResume"), gap=(.017, .104))
    errors = []
    for r in data["rows"]:
        require(all(number(r[k]) for k in ("mute", "unmute", "volume", "level", "from", "cachedGain",
                                           "heldPeak", "settled", "maxError", "fullError")),
                "invalid click reading")
        for key, time in (("mute", .3), ("unmute", .3 + r["gap"])):
            frame = 128 * math.ceil(time * r["rate"] / 128)
            require(abs(r[key] * r["rate"] - frame) < 1e-6, "click schedule")
        gap = r["unmute"] - r["mute"]
        # The OfflineAudioContext suspension times are rounded to render blocks.
        require(abs(gap - r["gap"]) < 128 / r["rate"] and
                abs(max(0, 1 - gap / .035) - r["from"]) < 1e-10, "interrupted fade")
        require(r["muted"] is True and r["restored"] is True and r["volume"] == .48
                and 0 <= r["cachedGain"] <= r["volume"] + 1e-6 and .01 < r["level"] < 1
                and r["heldPeak"] == 0 and 0 <= r["settled"] < 1e-6, "missing click or mute")
        # Both errors are infinity norms of the same signal against two
        # references, which differ by at most the gain still to fade in.
        require(r["fullError"] >= 0 and r["maxError"] >= r["settled"]
                and abs(r["fullError"] - r["maxError"]) <= r["level"] * (1 - r["from"]) + 1e-10,
                "invalid click error")
        if r["maxError"] >= 1e-6:
            errors.append({k: r[k] for k in ("rate", "legacy", "scenario", "gap")} |
                          {"message": "click envelope"})
    require(data["errors"] == errors and (baseline or not errors), "click errors")
    return {"cases": len(data["rows"]), "failures": len(errors),
            "peakError": max(r["maxError"] for r in data["rows"])}


# Scheduled times in milliseconds from the two offline probes. A shift of all
# timestamps preserves window sizes, but would measure the wrong audio blocks.
ARENA_MS = dict(setup0=150, setup1=300, setup2=450, setup3=600, beforeWindup=750,
                volley=1780, hide=1809, earlyShow=1828, **{"return": 1862}, hideAgain=1878,
                earlyVisible=1915, mutedReturn=1952, unmute=2100, launch=2350, strike=2450,
                newHit=2500, switchSeats=2580, secondImpact=2910, frozen=2940, firstCue=2948)
SWITCH_MS = dict(switch=250, hide=280, premature=310, **{"return": 420}, musicOnly=470,
                 swap=800, effectsOnly=970, hideAgain=1010, early=1090, reopen=1170,
                 restored=1240, enable=1510, both=1570)


def check_scenario(row, arena):
    expected = ARENA_MS if arena else SWITCH_MS
    frames = row["frames"]
    require(set(frames) == set(expected) and
            all(type(frames[k]) is int and frames[k] == math.ceil(t * row["rate"] / 128000) * 128
                for k, t in expected.items()), "audio block schedule")
    c = row["checks"]
    if arena:
        flags = ("paused", "stillHidden", "launch", "chomp", "hit", "sameTrack",
                 "suspended", "recovered", "fresh")
        counts = dict(hurt=4, newSeats=2, dropped=0, hiddenEffects=0)
        require(c.get("charging") in ("meteor", "frost", "shadow")
                and c.get("streaks") == [5, 3, 1, 0] and all(type(v) is int for v in c["streaks"])
                and row.get("voices") == dict(correct=3, wrong=2, warning=2, thunder=4, nova=4, hit=3),
                "arena volley")
        # Virtual battle time at the volley is 4*440 + 6830 + 390 ms.
        require(number(c.get("clock")) and abs(c["clock"] - 8.98) < 1e-9
                and c.get("clockAfter") == c["clock"], "arena paused clock")
    else:
        flags = ("overlap", "hidden", "pageHidden", "preserved")
        counts = dict(voices=6, retired=0)
        require(c.get("mode") == row["mode"] and type(c.get("delayed")) is int
                and 2 <= c["delayed"] <= counts["voices"], "switch mode or delayed voices")
    require(all(c.get(k) is True for k in flags) and
            all(type(c.get(k)) is int and c[k] == v for k, v in counts.items()), "audio scenario")


def check_mix(buses, label):
    # Energy must include at least the peak, and no nonzero sample can
    # contribute more than peak squared. Check each signal independently.
    for bus in ("music", "effects", "master"):
        m = buses[bus]
        energy = m["samples"] * m["rms"] ** 2
        square = m["peak"] ** 2
        require(square <= energy + 1e-10
                and energy <= square * m.get("nonzero", m["samples"]) + 1e-10,
                f"{label} {bus} mix energy")

    # The master sums the two buses, then applies a non-amplifying WaveShaper.
    # Its last linear knot is 409/512. Below it both triangle inequalities
    # apply to the peak and RMS norms. Allow float32 mixing/interpolation error.
    linear = buses["music"]["peak"] + buses["effects"]["peak"] <= 409 / 512
    for key in ("peak", "rms"):
        music, effects, master = (buses[bus][key] for bus in ("music", "effects", "master"))
        require(master <= music + effects + 1e-6 and (not linear or
                master >= abs(music - effects) - 1e-6), f"{label} mix {key}")


def check_total(row, arena):
    # The disjoint windows cover part of the render. Even the frames outside
    # them cannot exceed the full-render peak or erase the measured energy.
    total = row["master" if arena else "total"]
    n, peak, rms = (total[k] for k in ("samples", "peak", "rms"))
    windows = [b["master"] for b in row["windows"].values()]
    remaining = n - sum(w["samples"] for w in windows)
    require(type(n) is int and n == row["rate"] * (3.25 if arena else 2) and remaining >= 0
            and number(peak) and number(rms) and 0 < rms <= peak < 1
            and max(w["peak"] for w in windows) <= peak, "audio total size or peak")
    if not arena:
        nz = total["nonzero"]
        measured = sum(w["nonzero"] for w in windows)
        require(type(nz) is int and measured <= nz <= measured + remaining, "total nonzero")
        remaining = nz - measured
    energy = rms ** 2 * n - math.fsum(w["samples"] * w["rms"] ** 2 for w in windows)
    require(-1e-8 <= energy <= remaining * peak ** 2 + 1e-8, "audio total energy")


def path_deltas(rows, arena):
    # Compare matching offline runs, including all three buses. Allow for
    # float32 summation order. These aggregate readings cannot prove PCM identity.
    indexed = {(None if arena else r["mode"], r["rate"], r["legacy"]): r for r in rows}
    pairs = []
    for (mode, rate, legacy), native in indexed.items():
        if legacy:
            continue
        fallback = indexed[mode, rate, True]
        total = "master" if arena else "total"
        meters = []
        for key, buses in native["windows"].items():
            meters.extend((v, fallback["windows"][key][bus]) for bus, v in buses.items())
        peak = max(abs(a["peak"] - b["peak"]) for a, b in meters)
        rms = max(abs(a["rms"] - b["rms"]) for a, b in meters)
        require(max(peak, rms) <= 1e-6, f"{mode or 'arena'} {rate} fallback level drift")
        # These windows leave gaps (e.g. the first 15 ms after switching seats).
        # Preserve any disagreement in the full render as a diagnostic.
        total_peak = abs(native[total]["peak"] - fallback[total]["peak"])
        total_rms = abs(native[total]["rms"] - fallback[total]["rms"])
        pairs.append(dict(scene=mode or "arena", rate=rate, windows=len(native["windows"]),
                          meters=len(meters), maxPeakDelta=peak, maxRmsDelta=rms,
                          totalPeakDelta=total_peak, totalRmsDelta=total_rms,
                          investigate=max(total_peak, total_rms) > 1e-6))
    return pairs


def check_windows(data, sha, name, *, pairs=None):
    arena = name == "audio-arena"
    modes = {} if arena else {"mode": ("menu", "battle")}
    matrix(data, sha, rate=RATES, legacy=(True, False), **modes)
    require(data["passed"] is True and data["errors"] == [], name)
    hidden_samples = 0
    for row in data["rows"]:
        f, rate = row["frames"], row["rate"]
        require(type(row["refusals"]) is int and row["refusals"] >= 2, "suspend refusal not exercised")
        check_scenario(row, arena)
        # Values give the expected frame interval and which buses must be audible.
        spans = {"hidden": (f["hide"], f["return"], ""),
                 "hiddenAgain": (f["hideAgain"], f["mutedReturn" if arena else "reopen"], "")}
        if arena:
            require(row["residual"] == {"count": 0, "afterBlock": 0}, "effect tail")
            spans.update({
                "volley": (f["volley"], f["hide"], "ME"),
                "briefReturn": (f["return"], f["hideAgain"], "M"),
                "muted": (f["mutedReturn"], f["unmute"], ""),
                "resumed": (f["unmute"] + math.ceil(rate * .125), f["launch"], "M"),
                "bossLaunch": (f["launch"], f["strike"], "ME"),
                "bossStrike": (f["strike"], f["newHit"], "ME"),
                "newHit": (f["newHit"], f["switchSeats"], "ME"),
                "newRound": (f["switchSeats"] + math.ceil(rate * .015), f["secondImpact"], "M"),
                "secondImpact": (f["secondImpact"], f["frozen"], "ME"),
                "frozen": (f["frozen"], f["firstCue"], "M"),
                "firstCue": (f["firstCue"], f["firstCue"] + math.ceil(rate * .015), "ME")})
        else:
            spans.update({
                "switch": (f["switch"], f["hide"], "ME"),
                "returned": (f["return"], f["musicOnly"], "M"),
                "musicOnly": (f["musicOnly"], f["swap"], "M"),
                "effectsOnly": (f["effectsOnly"], f["hideAgain"], "E"),
                "restored": (f["restored"], f["enable"], "M"),
                "both": (f["both"], f["both"] + round(rate * .08), "ME")})
        require(row["windows"].keys() == spans.keys(), f"{name} window list")
        for key, (start, end, signal) in spans.items():
            buses = row["windows"][key]
            require(set(buses) == {"master", "music", "effects"}, f"{key} buses")
            if key.startswith("hidden"):
                hidden_samples += end - start
            for bus, meter in buses.items():
                label = f"{name} {key} {bus}"
                samples, rms, peak = (meter[x] for x in ("samples", "rms", "peak"))
                require(type(samples) is int and samples == end - start > 0, label + " length")
                require(number(rms) and number(peak) and 0 <= rms <= peak < 1, label + " range")
                audible = {"master": bool(signal), "music": "M" in signal, "effects": "E" in signal}[bus]
                require(rms > .0001 if audible else peak == 0, label + " activity")
                if not arena:
                    nz = meter["nonzero"]
                    require(type(nz) is int and 0 <= nz <= samples and bool(nz) == audible,
                            label + " nonzero count")
        check_total(row, arena)
    deltas = path_deltas(data["rows"], arena)
    for row in data["rows"]:
        for key, buses in row["windows"].items():
            check_mix(buses, f"{name} {key}")
    if pairs is not None:
        pairs.extend(deltas)
    return hidden_samples


def preview(path, seconds):
    with wave.open(str(path), "rb") as wav:
        n = round(seconds * RATE)
        require(wav.getparams()[:4] == (1, 2, RATE, n), f"{path.name} PCM format")
        pcm = array("h", wav.readframes(n))
    if sys.byteorder != "little":
        pcm.byteswap()
    require(len(pcm) == n and pcm[-1] == 0 and max(map(abs, pcm)) < 32767,
            f"{path.name} truncated, missing fade or clipped")
    return pcm


def compare_pcm(pcm, time, stats, name):
    start = round(time * RATE)
    part = pcm[start:start + round(.08 * RATE)]
    peak = max(map(abs, part)) / 32767
    rms = math.sqrt(sum(x*x for x in part) / len(part)) / 32767
    # The preview has a 150 ms fade at the very end. Compare only the unmodified
    # 80 ms attacks, to within half a signed 16-bit quantization step.
    require(stats["overs"] == 0 and peak > .01 and rms > .001 and
            max(abs(peak - stats["peak"]), abs(rms - stats["rms"])) <= .5 / 32767,
            f"{name} at {time}s differs from the rendered signal")
    return dict(name=name, seconds=time, peak=peak, rms=rms)


def check_onsets(pcm, stats):
    onsets = stats["onsets"]
    require(tuple((x["time"], x["name"]) for x in onsets) == EVENTS, "effects cue order")
    return [compare_pcm(pcm, x["time"], x, x["name"]) for x in onsets]


def control_signal(mode):
    """Half-scale reference for the 1 s constant-input runs in tests/audio-mix.cjs."""
    opening = [.5 * min(1, i / (.065 * RATE)) for i in range(RATE)]
    if mode == "transition":
        # Battle fades out over 350 ms. Menu joins 50 ms later and takes
        # exactly the remaining 300 ms to reach full gain.
        return [v * min(1, max(0, (.85 * RATE - i) / (.35 * RATE)))
                + .5 * min(1, max(0, (i - .55 * RATE) / (.30 * RATE)))
                for i, v in enumerate(opening)]

    music = mode == "musicVolume"
    duration = (.12 if music else .035) * RATE
    level = 1.
    starts = [math.ceil((250 + 17 * k) * RATE / 128000) * 128 for k in range(15)]
    for k, (start, end) in enumerate(zip(starts, starts[1:] + [RATE])):
        slope = (k % 2 - level) / duration
        for i in range(start, end):
            opening[i] *= level + slope * min(duration, i - start)
        # Music reads the last rendered gain. Effects reconstruct the gain
        # at the upcoming block boundary, independent of the cached value.
        level += slope * min(duration, end - start - int(music))
    return opening


def check_controls(samples):
    # Compare metering windows, not individual PCM samples. All input gains
    # here stay in the linear range. Allow float32 automation/interpolation.
    tolerance = 1e-6
    results = {}
    for mode in ("transition", "musicVolume", "sfxVolume"):
        signal = control_signal(mode)
        windows = {"total": signal, "attack": signal[:round(.08 * RATE)]}
        if mode == "transition":
            windows["overlap"] = signal[round(.55 * RATE):round(.85 * RATE)]
        windows["settled"] = signal[round((.86 if mode == "transition" else .7) * RATE):round(.99 * RATE)]
        reference = {key: (max(w), math.sqrt(math.fsum(x*x for x in w) / len(w)))
                     for key, w in windows.items()}
        for name in ([mode] if mode == "transition" else [mode, mode + "Fallback"]):
            row = samples.get(name)
            label = "mixer control " + name
            require(isinstance(row, dict), label)
            errors = []
            for key, (peak, rms) in reference.items():
                m = row if key == "total" else row.get(key)
                require(isinstance(m, dict) and type(m.get("overs")) is int and m["overs"] == 0
                        and number(m.get("peak")) and number(m.get("rms"))
                        and 0 <= m["rms"] <= m["peak"] < 1
                        and (peak > 0 or m["peak"] == 0), f"{label} {key}")
                errors.extend((abs(peak - m["peak"]), abs(rms - m["rms"])))
            require(max(errors) <= tolerance, label + " envelope")
            results[name] = dict(rms=row["rms"], expectedRms=reference["total"][1],
                                 windows=len(windows), maxMeterError=max(errors))
            if mode != "transition":
                # The first uninterrupted ramp reaches this per-frame step.
                # Holding the preceding music sample can add one step on reversal.
                step = .5 / ((.12 if mode == "musicVolume" else .035) * RATE)
                upper = step * (2 if mode == "musicVolume" else 1)
                require(number(row.get("maxStep")) and step - tolerance <= row["maxStep"] <= upper + tolerance,
                        label + " step")
                results[name]["maxStep"] = row["maxStep"]
    return results


def verify(base):
    pair = read(base / "pair.json")
    sha = pair["current"]
    require((base / "sound.done").read_text().strip().lower() == sha, "sound.done")
    for folder, expected in (("check", sha), ("baseline", pair["previous"])):
        require(hashlib.sha256((base / folder / "萌芽保卫战.html").read_bytes()).hexdigest()
                == expected, folder)
    before = check_returns(read(base / "audio-before.json"), pair["previous"], baseline=True)
    after = check_returns(read(base / "audio-after.json"), sha)
    count = samples = mix_windows = 0
    pairs = []
    for name in ("audio-arena", "audio-switch"):
        data = read(base / name / (sha + ".json"))
        samples += check_windows(data, sha, name, pairs=pairs)
        mix_windows += sum(len(r["windows"]) for r in data["rows"])
        count += len(data["rows"]) * 2
    mix = read(base / "mix-chromium/mix.json")
    other = read(base / "mix-webkit/mix.json")
    require(mix["sha256"] == other["sha256"] == sha and mix["passed"] is True
            and mix["engine"] == "chromium" and mix["capabilities"]["offline"] is True, "mix build")
    require(other["engine"] == "webkit" and other["status"] == "score-only"
            and other["capabilities"]["offline"] is False
            and not other["samples"] and other["scores"] == mix["scores"], "WebKit score evidence")
    controls = check_controls(mix["samples"])
    directory = base / "mix-chromium"
    tracks = {}
    for name in ("menu", "battle"):
        stats = mix["samples"][name]
        duration = mix["scores"][name]["duration"]
        require(stats["loop"] == duration and stats["repeat"]["error"] < .001
                and stats["repeat"]["seamJump"] < .001, f"{name} loop")
        pcm = preview(directory / (name + ".wav"), duration)
        tracks[name] = dict(duration=duration, attack=compare_pcm(pcm, 0, stats["attack"], name),
                            seamJump=stats["repeat"]["seamJump"])
    onsets = check_onsets(preview(directory / "effects.wav", 5.5), mix["samples"]["effects"])
    return dict(sha256=sha, previous=pair["previous"], before=before, after=after,
                hiddenWindows=count, hiddenSamplesPerBus=samples, mixWindows=mix_windows, webkit=other["status"],
                tracks=tracks, onsets=onsets, nativeFallback=pairs, controls=controls)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, help="JSON report path")
    args = parser.parse_args()
    result = verify(args.archive)
    output = args.out or args.archive / "audio-audit.json"
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(result["sha256"], result["after"], result["hiddenSamplesPerBus"], "hidden samples per bus")
    for pair in result["nativeFallback"]:
        if pair["investigate"]:
            print("WARNING full-render levels differ:", pair)
