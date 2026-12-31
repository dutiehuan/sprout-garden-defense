"""Check 3.2.0 offline PCM, saved test results and the packaged audio bridge.

No browser, playback, device connection or build. Only --write adds new reports.
"""
import argparse
import json
import math
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

if __package__:
    from .audio_focus import LIMIT, MODES, PROBE, RATES, decode, digest, read, require, schedule
else:
    from audio_focus import LIMIT, MODES, PROBE, RATES, decode, digest, read, require, schedule

ROOT = Path(__file__).resolve().parents[1]
RC = ROOT / ".build/rc320"
OUT = RC / "focus-review"
PCM = RC / "checks/pcm"
JAVA = ROOT / "mobile/android/app/src"
PACKAGE = "com/sproutgarden/defense"


def capture_code(fixture):
    source = fixture.decode("utf8")
    body = source[source.index("async function render("):source.index("async function main()")]
    resume = "async resume() { this.state = 'running'; resumes++; }"
    require(body.count(resume) == 1, "unexpected audio clock")
    return body.replace(resume, resume + ", async suspend() { this.state = 'suspended'; }").encode()


def metrics(channels, reference, rate, mode):
    master, effects, music = channels
    start, stop, fresh = schedule(rate)
    require(music == reference[2] and max(map(abs, music)) > .001, "battle music drift")
    require(max(abs(m-e-s) for m, e, s in zip(*channels, strict=True)) < LIMIT, "master mismatch")
    require(not any(effects[:start]) and not any(effects[fresh+rate//4:]), "late or early effect")
    old = max(map(abs, effects[start:stop]))
    require(old == 0 if mode == "clean" else old > .01, "first impact")
    post = max(abs(v-w) for channel, baseline in zip(channels[:2], reference[:2], strict=True)
               for v, w in zip(channel[fresh:], baseline[fresh:], strict=True))
    peak = max(map(abs, effects[fresh:]))
    require(peak > .01 and post < LIMIT, "second impact drift")
    tail = max((i+1 for i, v in enumerate(effects[stop:fresh]) if v), default=0)
    cut = abs(music[stop]-master[stop-1])
    actual = abs(master[stop]-master[stop-1])
    pre = max(abs(master[i]-master[i-1]) for i in range(start, stop))
    step = max(abs(master[i]-master[i-1]) for i in range(stop, fresh))
    if mode == "clean":
        require(tail == 0, "reference leak")
    else:
        require(0 < tail <= math.ceil(rate/1000)+1 and step < pre and actual < cut, "release")
    return dict(cut=cut, actual=actual, pre=pre, step=step, tail=tail, post=post, peak=peak)


def matrix(rows):
    require([(r["rate"], r["mode"]) for r in rows] == [(r, m) for r in RATES for m in MODES],
            "missing, reordered or duplicate recording")
    for row in rows:
        rate, mode = row["rate"], row["mode"]
        require(row["file"] == f"{rate}-{mode}.f32" and row["frames"] == schedule(rate)
                and row["counts"] == [0 if mode == "clean" else 5, 0, 3]
                and row["delayed"] == int(mode != "clean") and row["resumes"] == int(mode == "gesture")
                and all(row[k] is True for k in ("cleared", "fresh", "visible", "sameTrack", "running")),
                "recording schedule")


def recordings(page, module):
    audit = read(PCM / "audit.json")
    fixture = PROBE.read_bytes()
    expected = dict(build=digest(page), module=digest(module), fixture=digest(fixture),
                    render=digest(capture_code(fixture)), script=digest(PROBE.with_name("rc-audio.cjs").read_bytes()))
    require(all(audit[k] == v for k, v in expected.items()) and audit["browser"], "capture provenance")
    matrix(audit["rows"])
    for row in audit["rows"]:
        channels = decode((PCM / row["file"]).read_bytes(), row)
        if row["mode"] == "clean":
            reference = channels
        stats = metrics(channels, reference, row["rate"], row["mode"])
        require(all(row[k] == v for k, v in stats.items()), "saved metrics")
    return audit


def check_dex(output):
    def ordered(*markers):
        position = 0
        for marker in markers:
            index = output.find(marker, position)
            require(index >= 0, "APK bridge missing " + marker)
            position = index + len(marker)

    ordered("MainActivity.onCreate:", f"L{PACKAGE}/SproutAudio;", ".registerPlugin:", "BridgeActivity;.onCreate:")
    ordered('CapacitorPlugin; name="SproutAudio"', "'setActive'", "VISIBILITY_RUNTIME Lcom/getcapacitor/PluginMethod;")
    ordered("SproutAudio.lambda$setActive", '"generation"', '"active"', "AudioFocusState;.setActive:(IZ)V")
    ordered("SproutAudio.report:", '"generation"', '"state"', '"focus"', "SproutAudio;.notifyListeners:")
    for action in ("Pause", "Resume", "Destroy"):
        ordered("SproutAudio.handleOn" + action + ":", "AudioFocusState;." + action.lower() + ":")
    for method in ("abandonAudioFocusRequest", "abandonAudioFocus", "requestAudioFocus"):
        ordered("AudioManager;." + method + ":")
    ordered(".setWillPauseWhenDucked:", "AudioManager;.requestAudioFocus:(Landroid/media/AudioFocusRequest;",
            "AudioManager;.requestAudioFocus:(Landroid/media/AudioManager$OnAudioFocusChangeListener;")


def packaged_bridge(page):
    manifest = read(RC / "checks/size.json")
    require(manifest["version"] == "3.2.0", "package version")
    for label, entry in (("ipa", "Payload/App.app/public/index.html"), ("apk", "assets/public/index.html")):
        item = manifest["after"][label]
        # Multiple revisions have the same product version and filenames.
        # Pair the archived bridge with its own page, and still check the
        # installed output whenever this is the working tree's candidate.
        current = ROOT / item["path"]
        archived = RC / "release/dist" / current.name
        path = archived if archived.is_file() else current
        if page == (ROOT / "萌芽保卫战.html").read_bytes():
            require(digest(current.read_bytes()) == item["sha256"], label + " distribution changed")
        require(digest(path.read_bytes()) == item["sha256"], label + " changed")
        with ZipFile(path) as package:
            require(package.namelist().count(entry) == 1 and package.read(entry) == page, label + " page")
            if label == "ipa":
                require(item["nativeSha256"] == manifest["before"]["ipa"]["nativeSha256"], "changed iOS wrapper")
                continue
            parts = [(name, package.read(name)) for name in package.namelist() if re.fullmatch(r"classes\d*\.dex", name)]
            name, dex = next((k, data) for k, data in parts if f"L{PACKAGE}/SproutAudio;".encode() in data)
    # Limit the SDK tool to the small app DEX. No disassembly is retained.
    tool = ROOT / ".build/mobile/sdk/build-tools/36.0.0/dexdump.exe"
    with TemporaryDirectory(dir=OUT) as temp:
        file = Path(temp) / "bridge.dex"
        file.write_bytes(dex)
        proc = subprocess.run([tool, "-a", "-n", "-d", file], check=True, capture_output=True, timeout=30)
        check_dex(proc.stdout.decode("utf8", errors="replace"))
    return dict(dex=name, sha256=digest(dex), nativeIOS=manifest["after"]["ipa"]["nativeSha256"])


def tests():
    log = (RC / "checks/audio-test.log").read_text("utf8")
    tap = (RC / "checks/unit.tap").read_text("utf8")
    totals = dict(re.findall(r"^# (tests|pass|fail|skipped|cancelled) (\d+)$", tap, re.M))
    require(totals.get("tests") == totals.get("pass") and int(totals.get("pass", 0)) > 0
            and all(totals.get(k) == "0" for k in ("fail", "skipped", "cancelled")), "source unit summary")
    for key, total in (("tests", 54), ("pass", 54), ("fail", 0), ("skipped", 0), ("cancelled", 0)):
        require(f"ℹ {key} {total}" in log.splitlines(), "audio unit summary")
    for title in ("Android focus waits", "iOS ambient session"):
        require(f"✔ {title}" in log and re.search(r"^ok \d+ - " + title, tap, re.M), "focus tests")
    jvm = (RC / "mobile/jvm-focus.log").read_text("utf8")
    require(jvm.strip().endswith("OK (3 tests)") and "FAIL" not in jvm, "JVM focus tests")
    files = [RC / "checks" / n for n in ("audio-test.log", "unit.tap", "size.json", "pcm/audit.json")]
    files += [RC / "mobile/jvm-focus.log", ROOT / "tests/audio-engine.test.cjs"]
    files += [JAVA / "main/java" / PACKAGE / (s + ".java") for s in ("AudioFocusState", "MainActivity", "SproutAudio")]
    files += [JAVA / "test/java" / PACKAGE / "AudioFocusStateTest.java"]
    files += [RC / "mobile/jvm" / PACKAGE / (s + ".class") for s in
              ("AudioFocusState", "AudioFocusState$1", "AudioFocusState$Service", "AudioFocusStateTest")]
    return {p.relative_to(ROOT).as_posix(): digest(p.read_bytes()) for p in files}


def inspect():
    page = (RC / "release/萌芽保卫战.html").read_bytes()
    module = (ROOT / "src/audio.js").read_bytes().replace(b"\r\n", b"\n")
    require(digest(page) == (RC / "release/build.sha256").read_text("utf-8-sig").strip().lower()
            and page.count(module) == 1 and page == (ROOT / "萌芽保卫战.html").read_bytes(), "candidate source")
    capture = recordings(page, module)
    return dict(build=capture["build"], browser=capture["browser"], bridge=packaged_bridge(page),
                evidence=tests(), rows=capture["rows"])


def markdown(data):
    lines = ["# 3.2.0 音频焦点与中断恢复", "",
             f"候选页 `{data['build']}`。两包内页字节一致。[复算明细与证据摘要](summary.json)", "",
             "## 可见页面的时钟中断", "",
             f"Edge {data['browser']} 的 [12 份离线混音](../checks/pcm/audit.json) 已逐样本复算。"
             "每档含无中断对照、状态通知、战斗先感知和触摸先恢复。比较预警与第一击尚未结束时的接缝。"
             "硬切估计是假设中断点只剩音乐的单步差值。实测取三个中断场景的最大值。", "",
             "| 采样率 Hz | 硬切估计 | 实际接缝 | 首块最大相邻差 | 尾音最长采样数 | 第二击后最大误差 |",
             "|---:|---:|---:|---:|---:|---:|"]
    for rate in RATES:
        group = [r for r in data["rows"] if r["rate"] == rate and r["mode"] != "clean"]
        values = [max(r[k] for r in group) for k in ("cut", "actual", "step", "tail", "post")]
        lines.append(f"| {rate} | " + " | ".join(f"{v:.5g}" for v in values) + " |")
    lines += ["", "战斗音乐全程匹配。可见页面恢复时，只在首个 128 采样块中短暂释放旧音效。"
              "下一块重击后，音效和主输出均与对照相差小于 10⁻⁶。隐藏或失焦走立即静音路径。"
              "早期探针关闭页面时报缺少 suspend()，上表使用已补齐时钟方法的记录。", "",
              "## 系统焦点证据", "",
              f"- Android 调试包 {data['bridge']['dex']} 已静态核对插件注册、setActive、focus 通知、"
              "暂停、恢复、销毁和新版与旧版 AudioManager 申请释放调用。"
              "[JVM 状态机记录](../mobile/jvm-focus.log) 通过 3 个测试，使用替身服务覆盖晚到回调、永久失焦和服务异常。",
              "- [音频单测记录](../checks/audio-test.log) 通过 54 项，包括 Android 授权与过期通知、"
              "iOS ambient 中断与页面可见顺序。iOS 复用原生壳，网页在支持的系统使用 Audio Session，"
              "其余依赖页面可见性与 Web Audio 状态。", "",
              "待真机验证其他应用抢焦、来电、耳机切换、静音键、锁屏及恢复，另需听审菜单、战斗曲与打击声。"
              "静态调用、模拟时钟及日志不能证明物理设备的回放表现。", ""]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write:
        OUT.mkdir(exist_ok=True)
    data = inspect()
    for name, text in (("summary.md", markdown(data)),
                       ("summary.json", json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+"\n")):
        path = OUT / name
        if args.write and not path.exists():
            with path.open("xb") as stream:
                stream.write(text.encode())
        require(path.read_bytes() == text.encode(), "stale " + name)
    print(data["build"], len(data["rows"]), "PCM captures, Android focus bridge and test records verified")


if __name__ == "__main__":
    main()
