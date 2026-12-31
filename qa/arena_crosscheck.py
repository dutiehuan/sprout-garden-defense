"""Cross-check full-screen battle evidence across independent captures.

This is a read-only bridge between the existing arena audits.  It checks that
the coverage, rotation, interruption, and short-screen records describe the
same release and agree on the engine mode and skill damage.  It never starts a
browser and never writes into an archive.
"""
import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .arena_audit import DAMAGE, check
    from .current_archive import current_archive
else:
    from arena_audit import DAMAGE, check
    from current_archive import current_archive


ENGINES = ("chromium", "webkit")
PACKAGE = {"chromium": "apk.html", "webkit": "ipa.html"}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def records(base):
    base = Path(base)
    return {
        engine: {
            "coverage": read(base / f"arena-coverage/{engine}.json"),
            "rotation": read(base / f"arena-followup/rotation/{engine}.json"),
            "interruption": read(base / f"interruption/{engine}.json"),
            "layout": read(base / f"arena-layout/{engine}.json"),
        }
        for engine in ENGINES
    }


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _coverage(data, engine, sha):
    check(data["sha"] == sha and data["engine"] == engine and data["file"] == PACKAGE[engine],
          f"coverage provenance {engine}")
    check(data["passed"] is True and data["errors"] == [] and data["fullscreen"] is (engine == "chromium"),
          f"coverage status {engine}")
    frames = data["frames"]
    check(len(frames) == 9 and frames[0]["boss"] == 3600 and frames[1]["boss"] == 3600,
          f"coverage opening {engine}")
    check([f["boss"] for f in frames[6:]] == [3416, 3208, 3208], f"coverage damage {engine}")
    check(frames[3]["warning"] == "冰晶风暴" and all(s["targeted"] for s in frames[3]["seats"]),
          f"coverage charge {engine}")
    check(all(a["hp"] - b["hp"] == DAMAGE["冰晶风暴"]
              for a, b in zip(frames[7]["seats"], frames[8]["seats"])),
          f"coverage impact {engine}")
    return dict(fullscreen=data["fullscreen"], chargeDamage=DAMAGE["冰晶风暴"], frames=len(frames))


def _rotation(data, engine, sha):
    check(data["sha"] == sha and data["engine"] == engine,
          f"rotation provenance {engine}")
    check(len(data["cases"]) == 3 and all(c["passed"] is True and not c["errors"] for c in data["cases"]),
          f"rotation status {engine}")
    expected_fullscreen = engine == "chromium"
    for case in data["cases"]:
        check(case["fullscreen"] is expected_fullscreen and case["damage"] == DAMAGE[case["skill"]],
              f"rotation mode or damage {engine}")
        check(all(frame["fullscreen"] is expected_fullscreen for frame in case["frames"]),
              f"rotation frame mode {engine}")
    skills = {case["skill"]: case["damage"] for case in data["cases"]}
    check(skills == DAMAGE, f"rotation skill inventory {engine}")
    return dict(fullscreen=expected_fullscreen, skills=skills, cases=len(data["cases"]))


def _interruption(data, engine, sha):
    check(data["sha"] == sha and data["engine"] == engine and data["name"] == PACKAGE[engine],
          f"interruption provenance {engine}")
    expected_fullscreen = engine == "chromium"
    check(data["complete"] is True and data["errors"] == [] and data["fullscreen"] is expected_fullscreen,
          f"interruption status {engine}")
    rows = data["observations"]
    check(len(rows) == 8 and all(row["fullscreen"] is expected_fullscreen for row in rows),
          f"interruption frames {engine}")
    check([row["stage"] for row in rows] == [
        "charge", "hidden", "rotated while hidden", "visible but paused",
        "resume", "impact", "first answers after impact", "settled"],
          f"interruption stages {engine}")
    check(rows[1]["paused"] and rows[2]["paused"] and rows[3]["paused"]
          and rows[1]["status"] == rows[2]["status"] == rows[3]["status"],
          f"interruption pause state {engine}")
    skill = rows[0]["status"]["warning"]
    check(skill in DAMAGE and not rows[5]["status"]["warning"], f"interruption skill {engine}")
    before, after = rows[4]["status"]["hp"], rows[5]["status"]["hp"]
    check([a - b for a, b in zip(before, after)] == [DAMAGE[skill]] * 4,
          f"interruption damage {engine}")
    check(rows[2]["viewport"] == [390, 844] and rows[3]["viewport"] == rows[2]["viewport"],
          f"interruption rotation {engine}")
    return dict(fullscreen=expected_fullscreen, skill=skill, damage=DAMAGE[skill])


def _layout(data, engine, sha):
    check(data["sha"] == sha and data["engine"] == engine and data["file"] == PACKAGE[engine],
          f"layout provenance {engine}")
    check(data["errors"] == [] and len(data["frames"]) == 13,
          f"layout status {engine}")
    check(data["charge"]["warning"] == "冰晶风暴" and data["impact"]["warning"] == "",
          f"layout skill state {engine}")
    check([s["hp"] for s in data["impact"]["seats"]] == [156, 138, 156, 156],
          f"layout impact damage {engine}")
    check(all(s["targeted"] is False for s in data["impact"]["seats"]),
          f"layout impact targets {engine}")
    check(data["frames"][-1]["settled"]["warning"] == "冰晶风暴"
          and all(s["targeted"] for s in data["frames"][-1]["settled"]["seats"]),
          f"layout settled charge {engine}")
    return dict(frames=len(data["frames"]), impactDamage=DAMAGE["冰晶风暴"])


def verify(base, captured=None):
    """Verify one archive and return a compact cross-report summary."""
    base = Path(base).resolve()
    pair = read(base / "pair.json")
    sha = pair["current"]
    check(_sha(base.parent.parent / "萌芽保卫战.html") == sha, "root page provenance")
    captured = captured or records(base)
    result = {}
    for engine in ENGINES:
        data = captured[engine]
        result[engine] = dict(
            coverage=_coverage(data["coverage"], engine, sha),
            rotation=_rotation(data["rotation"], engine, sha),
            interruption=_interruption(data["interruption"], engine, sha),
            layout=_layout(data["layout"], engine, sha),
        )
        check(result[engine]["coverage"]["fullscreen"] == result[engine]["rotation"]["fullscreen"]
              == result[engine]["interruption"]["fullscreen"] == (engine == "chromium"),
              f"fullscreen disagreement {engine}")
        check(result[engine]["coverage"]["chargeDamage"] == result[engine]["layout"]["impactDamage"] ==
              DAMAGE["冰晶风暴"], f"ice damage disagreement {engine}")
    return dict(sha256=sha, engines=result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default="")
    args = parser.parse_args()
    result = verify(current_archive(override=args.archive))
    print(json.dumps(result, ensure_ascii=False, indent=2))
