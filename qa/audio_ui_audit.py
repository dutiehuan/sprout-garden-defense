"""Audit the captured tests/audio-ui.cjs timeline. Never starts a browser."""
import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .audio_audit import number, read, require
else:
    from audio_audit import number, read, require


RECOVERY = ("earlyRecovery", "touchAfterRejection", "nativeTouchRecovery")
CUES = ("hit", "hit", "nova", "hit", "thunder")
COMBO = tuple(f"strike{i}" for i in range(1, len(CUES) + 1))
SUSPENDED = {"suspended", "hiddenDeviceRecovery", "visibleInterruption"}
ROTATIONS = {"menuPortrait": "nativeTouchRecovery", "arenaLandscape": "arena",
             "adventurePortrait": "bossWave"}
# Page reloads or explicitly replaced audio devices reset the clock. Each inner
# tuple records the actual order in the UI fixture, including out-of-band samples.
CONTEXTS = (
    (("menu", ("firstGesture", "touchRecovery", *RECOVERY, "menuPortrait", "sfxOnly", "musicOnly")),),
    (("menu", ("reloaded",)),
     ("battle", ("arena", "arenaLandscape", "arenaHit", "suspended", "hiddenDeviceRecovery",
                 "resumed", "fourPlayers", *COMBO)),
     ("menu", ("backHome", "deployment", "gestureRecovery")),
     ("battle", ("adventureStart", "adventureHit", "bossWave", "adventurePortrait",
                 "bossNova", "bossFire", "muted", "unmuted")),
     ("menu", ("savedMenu",)),
     ("battle", ("restoredPause", "visibleInterruption", "visibleRecovery", "continuedBattle", "pausedMap")),
     ("menu", ("restart", "confirm-p", "confirm-Space", "confirm-r")),
     ("battle", ("restarted",)), (None, ("loss",)), ("menu", ("resultMap",)),
     (None, ("backToResult",)), ("menu", ("lossRetry",)), ("battle", ("retryBattle",)),
     (None, ("victory",)), ("menu", ("winRetry",)), ("battle", ("quickRetryBattle",)),
     ("menu", ("quickRetry",))),
    (("battle", ("recovered-createOscillator",)),),
    (("battle", ("recovered-createBuffer",)),),
    (("menu", ("beforeQuit",)), (None, ("quit",)), ("menu", ("quitToHome",))),
)


def timeline(data):
    expected = {key for context in CONTEXTS for _, names in context for key in names}
    require(set(data["samples"]) == expected.difference(COMBO, RECOVERY)
            and set(data["combo"]) == set(COMBO) and all(k in data for k in RECOVERY),
            "missing or extra snapshots")
    rows = data["samples"] | data["combo"] | {k: data[k] for k in RECOVERY}
    for context in CONTEXTS:
        previous = 0
        for mode, names in context:
            for name in names:
                s = rows[name]
                frozen = name in SUSPENDED
                require(s["mode"] == mode and type(s["loops"]) is int and s["loops"] == int(mode is not None)
                        and s["state"] == ("suspended" if frozen else "running"), name + " track")
                require(number(s["time"]) and s["time"] >= previous, name + " clock")
                previous = s["time"]
                require(type(s["voices"]) is int and s["voices"] >= 0 and
                        all(number(s[k]) and s[k] >= 0 for k in ("music", "sfx", "musicGain", "sfxGain")),
                        name + " meters")
                if frozen:
                    # getFloatTimeDomainData may retain old samples when the clock
                    # is stopped. Only inspect source cleanup, not these meters.
                    require(s["voices"] == 0 and "warning" not in s and "hit" not in s, name + " cleanup")
                elif mode is None or name in ("sfxOnly", "muted"):
                    require(s["music"] == 0, name + " music leak")
                else:
                    require(s["music"] > 0 and s["musicGain"] > 0, name + " silent music")
                if name in ("resumed", "fourPlayers", "visibleRecovery", "quickRetry", "muted", "quit"):
                    require(s["sfx"] == 0 and s["voices"] == 0 and "warning" not in s, name + " effect leak")
                if name in SUSPENDED or name in ROTATIONS or name in COMBO or name in (
                        "resumed", "fourPlayers", "visibleRecovery", "unmuted", "continuedBattle", "pausedMap"):
                    require(s["sameTrack"] is True, name + " restarted")
                if name in ROTATIONS:
                    require(s["time"] > rows[ROTATIONS[name]]["time"] + .15, name + " clock stalled")
    return rows


def levels(rows):
    initial = rows["firstGesture"]
    for key in ("sfxOnly", "musicOnly", "reloaded", "arena", "muted", "unmuted"):
        s = rows[key]
        require(s["musicMuted"] is (key == "sfxOnly") and s["sfxMuted"] is (key in ("musicOnly", "reloaded")),
                key + " mute settings")
        for bus in ("music", "sfx"):
            level = bus + "Volume"
            # The slider for effects is moved first, then the music slider.
            step = 0 if key == "sfxOnly" and bus == "music" else .01
            require(number(s[level]) and number(initial[level]) and
                    abs(s[level] - initial[level] - step) < 1e-6, key + " " + level)
            if key == "muted" or s[bus + "Muted"]:
                require(s[bus + "Gain"] == s[bus] == 0, key + " mute leak")
            elif key in ("reloaded", "arena"):
                require(abs(s[bus + "Gain"] - s[level]) < .001, key + " gain")
    require(rows["sfxOnly"]["sfx"] > .005, "sfxOnly missing effect")


def impact(s, name, cue, start):
    stamp = s.get(cue)
    require(number(stamp) and start <= stamp < s["time"] - .015 and s["sfx"] > .01,
            name + " missing fresh " + cue)
    return stamp


def strikes(rows):
    result = []
    for series, start in (([("arenaHit", "hit")], "arenaLandscape"),
                          (zip(COMBO, CUES), "fourPlayers")):
        last = rows[start]["time"]
        seen = {}
        for name, cue in series:
            s = rows[name]
            require(s["panel"] == "people-defense" and number(s.get("correct")) and
                    s["correct"] >= last and s["sameTrack"] is True, name + " stale answer")
            stamp = impact(s, name, cue, s["correct"])
            seen[cue] = stamp
            # A previous audioState.last entry can persist over later shots.
            # It must not count as a new skill or hide another unexpected cue.
            require(stamp > s["correct"] and {k: s[k] for k in set(CUES) if k in s} == seen,
                    name + " unexpected impact")
            result.append(dict(name=name, cue=cue, answerToCueMs=round(1000 * (stamp - s["correct"]), 3),
                               effectsPeak=s["sfx"]))
            last = s["time"]
    return result


def check(data, sha):
    require(data["sourceSha256"] == sha and data["errors"] == [] and data["passed"] is True,
            "audio UI source or status")
    rows = timeline(data)
    levels(rows)
    last = rows["firstGesture"]["time"]
    for key, cue in zip(("touchRecovery", *RECOVERY), ("coin", "coin", "correct", "correct")):
        s = rows[key]
        require(number(s.get(cue)) and last <= s[cue] < s["time"] - .015 and s["sfx"] > .005
                and s["sameTrack"] is True and "warning" not in s and "hit" not in s, key + " cue")
        last = s["time"]
    require(rows["nativeTouchRecovery"]["trusted"] is True, "nativeTouchRecovery event")
    for before, after, cue in (("adventureStart", "adventureHit", "hit"), ("adventureHit", "bossWave", "blast"),
                               ("adventurePortrait", "bossNova", "blast"), ("bossNova", "bossFire", "blast")):
        impact(rows[after], after, cue, rows[before]["time"])
    hits = strikes(rows)
    return dict(sha256=sha, engine="Edge", snapshots=len(rows), arenaHit=hits[0], combo=hits[1:],
                rotations=list(ROTATIONS), recovered=["resumed", "visibleRecovery"],
                muted=["sfxOnly", "musicOnly", "reloaded", "muted"],
                bossEffects={k: rows[k]["sfx"] for k in ("bossWave", "bossNova", "bossFire")})


def verify(base):
    pair = read(base / "pair.json")
    page = (base / "check/萌芽保卫战.html").read_bytes()
    sha = hashlib.sha256(page).hexdigest()
    require(sha == pair["current"] == (base / "sound.done").read_text().strip().lower()
            and len(page) == pair["bytes"], "audio UI archive")
    return check(read(base / "audio/audio-ui.json"), sha)


def markdown(result):
    lines = ["# 音乐、连击与中断恢复", "", f"打包网页 SHA-256 `{result['sha256']}`。"
             "使用 [Edge 原始记录](../audio/audio-ui.json) 离线复核。", "",
             f"共 {result['snapshots']} 个快照，含 49 个场景、3 次额外手势恢复和四人局的 5 次连续命中。"
             "菜单、多人战和冒险旋屏后各保留原曲的一个循环音源。重载后两个音量设置保留，"
             "静音总开关生效时两路增益和仪表均为零。", "",
             "| 命中记录 | 音效 | 答对提示至命中提示（毫秒） | 音效总线峰值 |",
             "|---|---|---:|---:|"]
    for hit in [result["arenaHit"], *result["combo"]]:
        lines.append(f"| {hit['name']} | {hit['cue']} | {hit['answerToCueMs']:.3f} | {hit['effectsPeak']:.4f} |")
    lines += ["", "四人局只操作第一个席位。计时取自音频上下文，包含投射物飞行，不能解释为扬声器延迟。"
              "峰值来自音效总线，可能包含其他声音。冒险的三次首领攻击均有新的 blast 标记和总线信号。", "",
              "模拟页面隐藏及音频设备中断后，恢复快照保留原曲、音效总线为零且无残余音源。"
              "暂停时分析仪可能保留非零旧帧，仅核对暂停状态及音源回收。"
              "这些快照不能证明暂停期间逐样本静音、真实手机音频焦点或真人听感。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = verify(args.archive)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "ui.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    (args.out / "ui.md").write_text(markdown(report), encoding="utf-8")
    print(report["sha256"], report["snapshots"], "snapshots")
