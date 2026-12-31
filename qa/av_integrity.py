"""Check archived wave ink and interruption boundaries without recapturing."""
import argparse
from array import array
import json
import math
import sys

from PIL import Image, ImageChops

if __package__:
    from . import audio_focus as focus, wave_dense_audit as dense, wave_retained as retained
    from .audio_audit import RATE, read, require
    from .audio_pcm import pcm16
    from .current_archive import current_archive
else:
    import audio_focus as focus
    import wave_dense_audit as dense
    import wave_retained as retained
    from audio_audit import RATE, read, require
    from audio_pcm import pcm16
    from current_archive import current_archive


def same_report(path, expected):
    require(path.read_text("utf-8-sig") == expected, f"stale report {path.name}")


def ink_size(on, off, label, dpr, safe):
    """Measure whole wave-caption ink. Bounds are pixel centers, not outer edges."""
    left, top, right, bottom = [math.floor(v*dpr) for v in label["bounds"]]
    rect = left, top, right+1, bottom+1
    crops = []
    for image in (on, off):
        crop = image.crop(rect)
        if "A" in crop.getbands():
            require(crop.getchannel("A").getextrema() == (255, 255), "nonopaque caption")
        crops.append(crop.convert("RGB"))
    red, green, blue = ImageChops.difference(*crops).split()
    mask = ImageChops.lighter(red, ImageChops.lighter(green, blue)).point(
        lambda v: 255 if v > 24 else 0)
    require(mask.getbbox() == (0, 0, *mask.size) and mask.histogram()[255] == label["painted"],
            "caption extent or pixel count")
    x, y, w, h = safe
    margin = min(left/dpr-x, top/dpr-y, x+w-(right+1)/dpr, y+h-(bottom+1)/dpr)
    require(margin >= 0, "ink edge beyond safe area")
    return dict(text=label["value"], pixels=label["painted"], sizePx=list(mask.size),
                heightCss=mask.height/dpr, edgeMarginCss=margin)


def waves(base):
    results = []
    for group, audit, dpr in (("wave-dense", dense.audit, dense.DPR),
                              ("wave-retained", retained.audit, retained.first.DPR)):
        folder = base / group
        # Both auditors re-read each normal and control PNG, validate hashes,
        # events and thresholds, then rebuild the archived Markdown in memory.
        same_report(folder / "summary.md", audit(base))
        for engine in ("chromium", "webkit"):
            capture = read(folder / (engine+".json"))
            for row in capture["rows"]:
                data, files = row["data"], row["files"]
                # Stricter than comparing only sufficiently contrasting pixels.
                # This equality is specific to the unobstructed archived PNGs.
                require([f["sha256"] for f in files[:2]] == [f["sha256"] for f in files[2:]],
                        "normal screenshot differs from hidden-DOM reference")
                on, off = [folder / f["name"] for f in files[:2]]
                with Image.open(on) as shown, Image.open(off) as hidden:
                    ink = ink_size(shown, hidden, data["labels"][0], dpr, data["safe"])
                if "index" in row:
                    i = row["index"]
                    step = dense.STARTS[i//60] + i%60
                    viewport = [row["width"], row["height"]]
                else:
                    step, viewport = row["ticks"], [844, 844]
                results.append(dict(group=group, engine=engine, dpr=dpr, step=step,
                                    viewport=viewport, layout=data["actual"], **ink,
                                    allLabels=sum(c["expected"] for c in data["composite"]),
                                    shown=on.relative_to(base).as_posix(),
                                    erased=off.relative_to(base).as_posix()))
    return results


def battle_preview(base, build):
    pcm = read(base / "audio-next/pcm.json")
    edge = read(base / "mix-chromium/mix.json")
    webkit = read(base / "mix-webkit/mix.json")
    track = pcm["tracks"]["battle"]
    require(pcm["sha256"] == edge["sha256"] == webkit["sha256"] == build
            and pcm["engine"] == edge["engine"] == "chromium" and edge["passed"] is True
            and edge["capabilities"]["offline"] is True and pcm["rate"] == RATE
            and pcm["channels"] == 1 and pcm["musicToleranceLsb"] == .51
            and track["mismatches"] == 0 and track["worstLsb"] <= .51
            and track["score"] == edge["scores"]["battle"], "battle preview provenance")
    require(webkit["engine"] == "webkit" and webkit["status"] == "score-only"
            and webkit["samples"] == {} and webkit["capabilities"]["offline"] is False
            and webkit["scores"] == edge["scores"], "WebKit score or scope")
    raw = (base / "mix-chromium/battle.wav").read_bytes()
    require(focus.digest(raw) == track["wavSha256"] == track["referenceWavSha256"],
            "battle preview digest")
    samples = array("h", pcm16(raw, track["samples"]))
    if sys.byteorder != "little":
        samples.byteswap()
    return samples


def preview_error(music, rate, preview):
    """Compare only saved data. Integer offsets keep time aligned across rates."""
    worst = 0
    for i, sample in enumerate(music):
        index, remainder = divmod(i*RATE, rate)
        require(index+1 < len(preview), "short preview")
        reference = preview[index] + (preview[index+1]-preview[index])*remainder/rate
        error = abs(sample*32767 - reference)
        require(error <= .51, f"battle preview mismatch at {rate} Hz, frame {i}")
        worst = max(worst, error)
    return worst


def boundary(channels, rate):
    master, effects, _ = channels
    first, stop, fresh = focus.schedule(rate)
    require(not any(effects[stop:fresh]), "residual effect in restart block")
    before = max(abs(effects[i]-effects[i-1]) for i in range(first+1, stop))
    require(before > 0, "no prior effect")
    step = abs(effects[stop]-effects[stop-1])
    onset = next((i-fresh for i in range(fresh, fresh+rate//50) if effects[i]), None)
    require(onset is not None, "no fresh onset")
    return dict(stop=stop, effectStep=step, priorMaxStep=before, ratio=step/before,
                masterStep=abs(master[stop]-master[stop-1]), firstNonzeroOffset=onset)


def audio(base, build):
    folder = base / "audio-focus"
    checked = focus.inspect(base)
    require(checked == read(folder / "audit.json"), "stale focus audit")
    same_report(folder / "summary.md", focus.markdown(checked))
    preview = battle_preview(base, build)
    results = []
    for row in read(folder / "frames.json")["rows"]:
        channels = focus.decode((folder / row["file"]).read_bytes(), row)
        rate, mode = row["rate"], row["mode"]
        details = {} if mode == "clean" else boundary(channels, rate)
        results.append(dict(rate=rate, mode=mode, frames=len(channels[2]),
                            worstLsb=preview_error(channels[2], rate, preview), **details))
    return results


def inspect(base):
    sha = read(base / "pair.json")["current"]
    sources = ["check/src/canvas.js", "check/src/audio.js",
               "wave-dense/summary.md", "wave-retained/summary.md", "audio-focus/frames.json",
               "audio-focus/audit.json", "audio-focus/summary.md", "audio-next/pcm.json",
               "mix-chromium/battle.wav", "mix-chromium/mix.json", "mix-webkit/mix.json"]
    sources += [f"{g}/{e}.json" for g in ("wave-dense", "wave-retained") for e in ("chromium", "webkit")]
    return dict(sha256=sha, waves=waves(base), audio=audio(base, sha),
                inputs={p: focus.digest((base/p).read_bytes()) for p in sources})


def markdown(report):
    records, tracks = report["waves"], report["audio"]
    n = len(records)
    lines = ["# 波数字形与模拟中断前后的音频", "", f"归档网页 `{report['sha256']}`。"
             "只读已留存的截图与音频。[逐项数据和输入哈希](summary.json)。", "",
             "## 波数有没有被挡住", "",
             f"[密集战斗](../wave-dense/summary.md)和[安全区切换](../wave-retained/summary.md)共 {n} 次首触，"
             f"{3*n} 个字段的 {sum(r['allLabels'] for r in records):,} 个参考像素未检出超限差异。"
             f"正常显示和擦除图与各自隐藏其他页面元素的参考图逐文件一致，共 {2*n} 对。"
             "原半遮反例仍能检出。两份原报告均已从事件与图片重算并逐字核对。", "",
             "下表只列波数字段。步号在密集战斗中为模拟帧号，在安全区切换中为推进步数。"
             "高度按显示与擦除之间任一 RGB 通道差大于 24 的整行字形外接框计算，含首尾两行。"
             "边距从最外像素边缘量至安全区，较原报告的像素中心口径少半个物理像素。", "",
             "| 组别 | 引擎 | 步号 | 视口 | 布局 | 字形高 CSS px | 边距 CSS px |",
             "|---|---|---:|---|---|---:|---:|"]
    for r in records:
        group = "密集" if r["group"] == "wave-dense" else "安全区"
        w, h = r["viewport"]
        lines.append(f"| {group} | {r['engine']} | [{r['step']}](../{r['shown']}) | {w}×{h} | "
                     f"{r['layout']} | {r['heightCss']:.2f} | {r['edgeMarginCss']:.2f} |")
    smallest = min(r["heightCss"] for r in records)
    lines += ["", f"最小字形高 {smallest:g} CSS px。截图可排除这些状态的页面遮挡，"
              "小屏易读性仍待实机观察。320×480 的上下安全区各占 24 CSS px，可用区为 320×432。"
              "[归档画布代码](../check/src/canvas.js)选中方形布局，宽度限制了缩放。"
              "progress() 里的 22 个设计单位按 320 / 1216 缩放后约为 5.79 CSS px。"
              "截图的字形外接框另受描边和栅格化影响。", "",
              "## 音乐和音效能否连续恢复", "",
              f"将 [Edge 音频中断](../audio-focus/summary.md)的 {len(tracks)} 条音乐轨（含对照）"
              f"与[战斗曲试听](../audio-next/pcm.json)开头 1.15 秒按时间对齐。"
              f"共比较 {sum(t['frames'] for t in tracks):,} 个采样，最大差 {max(t['worstLsb'] for t in tracks):.6f} "
              "个 PCM16 量化单位，沿用试听误差界限 0.51。按录制时钟在 44.1 kHz 试听采样之间线性插值。"
              "这项独立对照能发现所有中断路径和对照组一起发生的音乐错位。", "",
              "音频时钟冻结时，截断前最后一个采样和恢复后第一个采样在文件中相邻。表中均取绝对差。"
              "前段最大步差从首次预警与命中开始计算，到冻结前最后一个采样为止。"
              "倍数用音效截断步差除以前段最大步差。", "",
              "| Hz | 路径 | 前段最大步差 | 音效截断步差 | 倍数 | 主输出步差 |",
              "|---:|---|---:|---:|---:|---:|"]
    modes = {"notice":"状态通知", "combat":"战斗先感知", "gesture":"触摸先恢复"}
    interrupted = [t for t in tracks if t["mode"] != "clean"]
    for t in interrupted:
        lines.append(f"| {t['rate']} | {modes[t['mode']]} | {t['priorMaxStep']:.6f} | "
                     f"{t['effectStep']:.6f} | {t['ratio']:.2f} | {t['masterStep']:.6f} |")
    lines += ["", f"{len(interrupted)} 次模拟中断恢复首块的 128 个音效采样均为零。"
              f"其中 {sum(t['ratio'] > 1 for t in interrupted)} 次截断步差超过此前的最大相邻差。"
              "[归档音频代码](../check/src/audio.js)在 retireEffects('suspend') 中立即断开旧音源，"
              "避免恢复后仍有滤波尾音。需留意中断时的瞬态。文件没有录下冻结期间的物理输出，"
              "无法据此判断真机会不会出现爆音。"
              "真实系统音频焦点和听感仍待验证。[WebKit](../mix-webkit/mix.json)仅有曲谱统计，未测混音。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    base = current_archive(override=args.archive)
    report = inspect(base)
    folder = base / "av-integrity"
    if args.write:
        folder.mkdir(exist_ok=True)
    for name, contents in (("summary.json", json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)+"\n"),
                           ("summary.md", markdown(report))):
        file = folder/name
        if args.write:
            file.write_text(contents, encoding="utf-8")
        same_report(file, contents)
    print(report["sha256"], len(report["waves"]), "wave captions,", len(report["audio"]), "music tracks")
