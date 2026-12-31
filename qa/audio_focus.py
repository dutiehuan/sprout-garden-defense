"""Replay the visible-interruption captures without starting a browser."""
import argparse
from array import array
from hashlib import sha256
import json
import math
from pathlib import Path
import sys

if __package__:
    from .audio_audit import read, require
    from .current_archive import current_archive
else:
    from audio_audit import read, require
    from current_archive import current_archive


RATES = (44100, 48000, 96000)
MODES = ("clean", "notice", "combat", "gesture")
PROBE = Path(__file__).with_name("audio-focus.cjs")
LIMIT = 1e-6


def digest(data):
    return sha256(data).hexdigest()


def schedule(rate):
    first = math.ceil(rate / (8 * 128)) * 128
    stop = first + math.ceil(rate / (50 * 128)) * 128
    return [first, stop, stop+128]


def validate(report, build, module):
    require(report["build"] == build and report["module"] == digest(module)
            and report["script"] == digest(PROBE.read_bytes()) and report["engine"] == "chromium"
            and isinstance(report["version"], str) and report["version"].strip(), "focus provenance")
    rows = {}
    for row in report["rows"]:
        key = rate, mode = row["rate"], row["mode"]
        require(type(rate) is int and rate in RATES and mode in MODES and key not in rows
                and row["file"] == f"{rate}-{mode}.f32", "focus matrix")
        clean = mode == "clean"
        require(all(type(x) is int for x in [*row["frames"], *row["counts"], row["delayed"], row["resumes"]])
                and row["frames"] == schedule(rate) and row["counts"] == [0 if clean else 5, 0, 3]
                and row["delayed"] == int(not clean) and row["resumes"] == int(mode == "gesture")
                and all(row[f] is True for f in ("cleared", "fresh", "visible", "sameTrack", "running")),
                "focus clock or recovery")
        rows[key] = row
    require(len(rows) == len(RATES)*len(MODES), "missing focus capture")
    return rows


def decode(raw, row):
    length = 115*row["rate"]//100
    require(len(raw) == length*12 and digest(raw) == row["sha256"], "focus PCM size or hash")
    samples = array("f", raw)
    if sys.byteorder != "little":
        samples.byteswap()
    require(all(math.isfinite(x) for x in samples), "nonfinite PCM")
    return samples[:length], samples[length:length*2], samples[length*2:]


def compare(rate, mode, channels, reference):
    master, effects, music = channels
    first, stop, fresh = schedule(rate)
    # The original cooldown is 85 ms and the delayed warning starts 310 ms
    # after the first cue. Keep the full warning release inside the capture.
    require(fresh-first < .085*rate and len(effects)-first > .9*rate, "focus observation period")
    require(not any(effects[:first]) and not any(effects[stop:fresh])
            and not any(effects[fresh+rate//4:]), "effect leak in a silent interval")
    old_peak = max(map(abs, effects[first:stop]))
    new_peak = max(map(abs, effects[fresh:fresh+rate//50]))
    require((old_peak == 0 if mode == "clean" else old_peak > .01) and new_peak > .01, "hit signal")
    require(max(map(abs, music[:stop])) > .001 and max(map(abs, music[stop:])) > .001, "silent music")
    # This fixture never reaches the master's soft knee. Exclude clipped inputs
    # before treating the sum as the expected signal.
    require(max(map(abs, music)) + max(map(abs, effects)) < .79, "mix outside linear range")
    mix = max(abs(m-e-s) for m,e,s in zip(master,effects,music))
    require(mix <= LIMIT, "master sum")
    summary = dict(rate=rate, mode=mode, oldPeak=old_peak, freshPeak=new_peak, mixError=mix,
                   frames=len(master), quietFrames=fresh-stop, afterFrames=len(master)-stop)
    if mode != "clean":
        def delta(index, offset):
            return max(abs(a-b) for a,b in zip(channels[index][offset:], reference[index][offset:]))
        summary.update(masterError=delta(0,stop), effectError=delta(1,stop), musicError=delta(2,0))
        require(summary["musicError"] == 0, "battle music shifted or interrupted")
        require(max(summary["masterError"], summary["effectError"]) <= LIMIT, "recovery PCM mismatch")
    return summary


def inspect(base):
    directory = base / "audio-focus"
    build = read(base / "pair.json")["current"]
    module = (base / "check/src/audio.js").read_bytes()
    entry = (base / "apk.html").read_bytes()
    require(digest(entry) == build and (base / "sound.done").read_text().strip().lower() == build
            and module == (base.parent.parent / "src/audio.js").read_bytes()
            and entry.count(module.replace(b"\r\n", b"\n")) == 1, "focus source")
    report = read(directory / "frames.json")
    rows = validate(report, build, module)
    results = []
    for rate in RATES:
        reference = None
        for mode in MODES:
            row = rows[rate,mode]
            channels = decode((directory / row["file"]).read_bytes(), row)
            results.append(compare(rate, mode, channels, reference))
            if mode == "clean":
                reference = channels
    return dict(sha256=build, edge=report["version"], tolerance=LIMIT,
                manifest=digest((directory / "frames.json").read_bytes()), results=results)


def markdown(data):
    interrupted = [r for r in data["results"] if r["mode"] != "clean"]
    labels = dict(notice="状态通知", combat="战斗先感知", gesture="触摸先恢复")
    lines = ["# 页面可见时的音频中断恢复", "",
             f"网页 SHA-256 `{data['sha256']}`。Edge {data['edge']} 离线混音。"
             "设备状态由探针模拟，页面一直可见，音频时钟在模拟中断时冻结。没有调用真实音频设备。", "",
             "战斗曲播放时同时触发预警和命中，共五个音源。其中一个预警音延迟 310 毫秒。约 20 毫秒后，"
             "分别让状态通知、战斗逻辑或触摸事件先处理设备变化。恢复后的第一个 128 帧音频块留空，"
             "随后在原 85 毫秒冷却期内再次触发命中。对照组不创建旧音源，预先将噪声位置和音高序号调到第二击。", "",
             "| 采样率 Hz | 恢复路径 | 中断后帧数 | 第二击起音后 20 毫秒内峰值 | 音效最大误差 | 主输出最大误差 |",
             "|---:|---|---:|---:|---:|---:|"]
    for r in interrupted:
        lines.append(f"| {r['rate']} | {labels[r['mode']]} | {r['afterFrames']} | {r['freshPeak']:.5f} | "
                     f"{r['effectError']:.3g} | {r['masterError']:.3g} |")
    lines += ["", f"9 次中断共对比每路 {sum(r['afterFrames'] for r in interrupted):,} 个恢复后采样。"
              "9 × 128 个空隙采样的音效均为零，第二击均创建三个音源。第二击后 250 毫秒至录制结束也未检出音效。"
              "全段战斗曲与对照逐样本相同。音效与主输出的绝对误差限值为 10⁻⁶。"
              "未检测冻结期间的物理输出、手机系统音频焦点、真人听感或 WebKit 混音。", "",
              "[采集清单](frames.json) · [独立复算](audit.json) · [其他音频场景](../audio-next/summary.md)", "",
              "每份 .f32 按主输出、音效、音乐顺序连续存放三条等长的小端浮点轨，每条 1.15 秒。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    base = current_archive(override=args.archive)
    data = inspect(base)
    for name, content in (("audit.json", json.dumps(data, indent=2, allow_nan=False)+"\n"),
                          ("summary.md", markdown(data))):
        target = base / "audio-focus" / name
        if args.write and not target.exists():
            with target.open("x", encoding="utf-8") as stream:
                stream.write(content)
        require(target.read_text(encoding="utf-8") == content, "stale focus " + name)
    print(data["sha256"], len(data["results"]), "captures replayed")
