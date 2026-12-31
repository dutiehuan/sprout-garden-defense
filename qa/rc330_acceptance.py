"""Read the 3.3.0 release and existing test evidence without building or launching games."""
import hashlib
import json
import plistlib
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / ".build/rc330-close"
CHECKS = BASE / "checks"
WEB = ROOT / "萌芽保卫战.html"
APK = ROOT / "dist/mobile/萌芽保卫战-安卓-3.3.0-debug-sideload.apk"
IPA = ROOT / "dist/mobile/萌芽保卫战-iOS-3.3.0-unsigned.ipa"
APP = "com.sproutgarden.defense"
PAGE = "889e3ae0e2d7c3de40efd31484d0ad82007a457158203b5c4ec3af841c8be952"
ENGINES = ("chromium", "webkit")
LANES = {
    "core": ["unit", "audio", "bridge"] + [f"{t}-{e}" for e in ENGINES for t in ("mix", "impact", "fx", "input")],
    "layout": [f"{t}-{e}" for e in ENGINES for t in ("quiz", "skill")],
    "arena": [f"{t}-{e}" for e in ENGINES for t in ("arena", "boss")],
}


def require(ok, label):
    if not ok:
        raise ValueError(label)


def read(path):
    return path.read_text(encoding="utf-8-sig")


def load(path):
    return json.loads(read(path))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def lane_codes(lane, lines):
    rows = [json.loads(line) for line in lines]
    require(Counter(r["name"] for r in rows) == Counter(LANES[lane]), f"{lane}: missing or duplicate task")
    for row in rows:
        require(row["hash"] == PAGE and type(row["code"]) is int and row["code"] == 0, row["name"])
    return {r["name"]: r["code"] for r in rows}


def packages():
    page = WEB.read_bytes()
    verify = read(CHECKS / "verify-mobile.log")
    require(sha(page) == PAGE and b'name="application-version" content="3.3.0"' in page, "root HTML")
    require("PASS mobile packages 3.3.0 (30300)" in verify and PAGE in verify, "mobile preflight")
    for entry in ("mobile/www/index.html", "mobile/android/app/src/main/assets/public/index.html",
                  "mobile/ios/App/App/public/index.html", CHECKS / "ipa-bridge/index.html",
                  CHECKS / "mobile-apk-electron/index.html"):
        require((ROOT / entry).read_bytes() == page, str(entry))
    files = {}
    for path in (WEB, APK, IPA):
        key = path.relative_to(ROOT).as_posix()
        data = path.read_bytes()
        require(data == (BASE / "release" / key).read_bytes(), "archive mismatch: " + key)
        files[key] = {"bytes": len(data), "sha256": sha(data)}
        if path == WEB:
            continue
        build = read(CHECKS / ("build-android.log" if path == APK else "build-ios.log"))
        require(sha(data) in build.lower() and sha(data) in verify, "unverified build: " + key)
        prefix = "assets/" if path == APK else "Payload/App.app/"
        with ZipFile(path) as z:
            entry = prefix + "public/index.html"
            require(z.namelist().count(entry) == 1 and z.read(entry) == page, entry)
            require(json.loads(z.read(prefix + "capacitor.config.json"))["appId"] == APP, key)
            files[key]["webSha256"] = sha(z.read(entry))
            if path == APK:
                meta = APK.with_name("android-build.json")
                require(meta.read_bytes() == (BASE / "release/dist/mobile/android-build.json").read_bytes(), "APK metadata")
                m = load(meta)
                require((m["versionName"], m["versionCode"], m["buildType"], m["applicationId"], m["file"],
                         m["sha256"].lower()) == ("3.3.0", 30300, "debug", APP, APK.name, sha(data)), key)
                android = read(CHECKS / "verify-android.log")
                require("BUILD SUCCESSFUL" in build and f"PASS {APP} 3.3.0 (30300) debug" in android
                        and "v2 signature" in android and sha(data) in android.lower(), "Android verifier")
            else:
                info = plistlib.loads(z.read(prefix + "Info.plist"))
                require((info["CFBundleIdentifier"], info["CFBundleShortVersionString"], info["CFBundleVersion"])
                        == (APP, "3.3.0", "30300"), key)
                require("IPA: unsigned arm64" in verify and not any("_CodeSignature/" in n for n in z.namelist()), key)
                bridge = load(CHECKS / "ipa-bridge/report.json")
                script = z.read(prefix + "Frameworks/Capacitor.framework/native-bridge.js")
                require((bridge["ipaSha256"], bridge["pageSha256"], bridge["bridgeSha256"])
                        == (sha(data), PAGE, sha(script)), "IPA bridge provenance")
    text = page.decode()
    require(text.count("多人防御战") == 5 and "对人防御战" not in text and "sprout.garden.v2" in text, "names")
    art = re.compile(rb'<img alt="" data-clay="([^"]+)" src="data:image/webp;base64,([^"]+)">')
    previous = (ROOT / ".build/rc320-r2/release" / WEB.name).read_bytes()
    require(len(dict(art.findall(page))) == 24 and art.findall(page) == art.findall(previous), "R2 art continuity")
    return files


def report(name):
    data = load(CHECKS / name)
    browser = data.get("engine", data.get("kind"))
    require(data["sha256"] == PAGE and not data.get("errors") and data.get("passed", True)
            and browser in ENGINES and browser in str(name), str(name))
    return data


def check_fixture(test, function, file):
    # Reconstruct only the instrumented test page in memory. The release page remains untouched.
    code = (ROOT / "tests" / test).read_bytes()
    start = b"reset(profile.last,profile.deck);"
    block = re.search(rb"function " + function + rb"\(\)\{.*?\n\}", code, re.S).group()
    expected = WEB.read_bytes().replace(start, b"(" + block + b")();" + start, 1)
    require((CHECKS / file).read_bytes() == expected, file)


def engine_results(engine):
    gait = report(f"gait-{engine}/gait.json")
    check_fixture("gait-render.cjs", b"fixture", f"gait-{engine}/probe.html")
    walkers = gait["results"]
    require([w["id"] for w in walkers] == [*range(50), 1, 2] and all(len(w["frames"]) == 6 for w in walkers)
            and [w["id"] for w in walkers if w["unarmoured"]] == [1, 2], "gait " + engine)
    bosses = {r["id"] for r in gait["bosses"]}
    require(len(bosses) == 20 and all(len(r["frames"]) == 10 and len(r["steps"]) == 4 for r in gait["bosses"])
            and "20 arena patrols pass" in read(CHECKS / f"gait-{engine}.log"), "patrol " + engine)
    for mode in ("no-preference", "reduce"):
        impact = report(f"impact-{engine}/{mode}.json")
        rows = impact["checks"]
        require(impact["reducedMotion"] == mode and len(rows) == 116
                and {(r["seed"], r["manual"]) for r in rows} == {(i, m) for i in range(58) for m in (False, True)}
                and Counter(r["tier"] for r in rows) == {1: 13, 2: 29, 3: 74} and len({r["type"] for r in rows}) == 7
                and all(r["lit"] > 1500 and r["leak"] == 0 and 0 <= r["recoil"] < 4
                        and (r["recoil"] > 0) == (r["shake"] and mode != "reduce") for r in rows),
                f"impact {engine} {mode}")
    report(f"fx-{engine}/effects.json")
    require(len(report(f"input-{engine}/input.json")["turns"]) == 12, "rotation input")
    quiz = report(f"quiz-{engine}/report.json")
    counts = {}
    for mode, full in (("solo", 1392), ("quad", 2784)):
        rows = [r for r in quiz["results"] if r["mode"] == mode]
        require(len(rows) == 9 and all(not r["bad"] for r in rows)
                and [r["states"] for r in rows if r["view"][:2] == [568, 320]] == [full], mode)
        counts[mode] = sum(r["states"] for r in rows)
    require(counts == {"solo": 1472, "quad": 2944} and len(quiz["rotation"]) == 5
            and all(not r["bad"] for r in quiz["rotation"]), "quiz coverage")
    require(len(re.findall(r"^\d+x.* PASS$", read(CHECKS / f"skill-{engine}.log"), re.M)) == 21, "skill layouts")
    extra = report(f"quiz-sources-{engine}/report.json")
    result = load(CHECKS / f"quiz-sources-{engine}/exit.json")
    origin = "mobile-apk-electron" if engine == "chromium" else "ipa-bridge"
    require(result["code"] == 0 and result["engine"] == engine and result["origin"] == origin
            and result["test"] == sha((ROOT / "tests/quiz-sources.cjs").read_bytes()), "quiz exit")
    sources = {"random", "revive", "unlock", "ultimate", "practice", "review"}
    require(extra["passed"] and [v["view"][:2] for v in extra["views"]] == [[480, 280], [568, 260], [568, 320], [844, 390]] and all(
        {r["source"]: r["states"] for r in view["rows"]} == dict.fromkeys(sources, 16)
        for view in extra["views"]), "other quiz sources")
    picker = report(f"boss-{engine}/boss.json")
    unlocked = {s["n"]: sum(not b["locked"] for b in s["list"]) for s in picker["checks"]}
    require(unlocked == {0: 0, 1: 1, 5: 3, 25: 10, 50: 20} and picker["passed"] and len(picker["layouts"]) == 13
            and {r["id"] for r in picker["encounters"]} == bosses
            and all({b["id"] for b in s["list"]} == bosses for s in picker["checks"]), "boss selection")
    arena = read(CHECKS / f"arena-{engine}.log")
    require(len(re.findall("^PASS ", arena, re.M)) == 33 and arena.rstrip().endswith("errors []"), "arena")
    mix = report(f"mix-{engine}/mix.json")
    events = load(CHECKS / "ipa-bridge/report.json")[engine]
    returns = [r for r in events["events"] if r["stage"] == "automaticReturn"]
    require(not events["errors"] and [r["pauses"] for r in returns] == [1, 2] and all(r["paused"] for r in returns),
            "bridge " + engine)
    if engine == "chromium":
        require(mix["passed"] and all(r["state"] == "running" and r["loops"] == 1 for r in returns), "audio resume")
    else:
        require(mix["status"] == "score-only" and not any(mix["capabilities"].values()), "WebKit limitation")
    perf = report(BASE / f"perf/final/{engine}.json")
    require(perf["probe"] == sha((BASE / "perf/final/probe.html").read_bytes()) and len(perf["runs"]) == 16
            and all(len(r["frames"]) == 78 for r in perf["runs"]), "performance evidence")
    return {"quizStates": counts, "otherQuizStates": sum(r["states"] for v in extra["views"] for r in v["rows"]),
            "bossUnlocks": unlocked, "audio": mix["capabilities"],
            "tripleCastCallbackP99Ms": {mode: perf["summary"]["3-" + mode]["callbackMs"]["p99"]
                                        for mode in ("r2", "enhanced")}}


def audit():
    files = packages()
    codes = {lane: lane_codes(lane, read(CHECKS / (lane + ".jsonl")).splitlines()) for lane in LANES}
    tap = read(CHECKS / "unit.log")
    require(all(f"# {line}\n" in tap for line in ("tests 185", "pass 185", "fail 0", "skipped 0")), "unit")
    require("OK (3 tests)" in read(CHECKS / "jvm.log") and "Ran 5 tests" in read(CHECKS / "ios-tests.log")
            and read(CHECKS / "ios-tests.log").rstrip().endswith("OK"), "native tests")
    audio = load(CHECKS / "audio/audio-ui.json")
    require(audio["sourceSha256"] == PAGE and not audio["errors"] and audio["passed"] and len(audio["samples"]) == 61
            and audio["samples"]["shellLateRecovery"]["state"] == "running", "audio UI")
    electron = load(CHECKS / "mobile-apk-electron/result.json")
    require(electron["code"] == 0 and electron["html"] == PAGE and electron["apk"] == sha(APK.read_bytes())
            and electron["test"] == sha((ROOT / "tests/mobile-ui.cjs").read_bytes()), "Electron exit")
    for name, fixture, logfile in (("mobile-fixed", "mobile-webkit-test.html", "mobile-webkit.log"),
                                   ("mobile-apk-electron", "mobile-test.html", "mobile-ui.log")):
        check_fixture("mobile-ui.cjs", b"fixtures", f"{name}/{fixture}")
        log = read(CHECKS / name / logfile)
        require(len(re.findall(r"^\d+x\d+ insets=\S+ PASS$", log, re.M)) == 27 and "FAIL" not in log
                and log.rstrip().endswith("发奖和重载续玩"), name)
    return {"version": "3.3.0", "versionCode": 30300, "applicationId": APP, "files": files, "exitCodes": codes,
            "engines": {e: engine_results(e) for e in ENGINES},
            "pending": ["device interruptions and playback", "device rotation and multitouch", "device frame tails",
                        "24 art approvals", "iOS signing"]}


if __name__ == "__main__":
    print(json.dumps(audit(), ensure_ascii=False, indent=2))
