"""Verify an existing release in place. No build, group launches or marker writes."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile

if __package__:
    from .current_archive import ROOT, current_archive
    from .webkit_tail import check, read
else:
    from current_archive import ROOT, current_archive
    from webkit_tail import check, read

ENTRY = "萌芽保卫战.html"
ENGINES = ("chromium", "webkit")


def dual(names):
    return [f"{key}-{engine}" for engine in ENGINES for key in names.split()]


# Matches the release's verify.ps1. Fixed and release timing jobs are separate.
JOBS = {
    "unit": "static-art unit slot-compat skill-slot shield-slot cross-version sky-slot leap-slot".split(),
    "windows": ["windows", "verify-package"],
    "mobile": "android-build ios-build mobile android ios-tests".split(),
    "electron": ["ui", "orientation", "mobile-ui"],
    "sound": ["audio-ui", *dual("mix")],
    "arena": [*dual("people skill"), "mobile-webkit"],
    "input": dual("art paint input grid sliver cards hud plants foes wave effects panel"),
    "map": dual("map lineup"),
    "perf": dual("perf"),
    **{f"gallery-{e}": [f"gallery-{e}", f"verify-{e}"] for e in ENGINES},
    **{f"dense-{e}": [f"dense-{e}"] for e in ENGINES},
}


def verify_groups(archive, sha):
    tasks = (archive / "tasks.log").read_text("utf-8-sig").splitlines()
    check(sorted(tasks) == sorted(f"{group} 0" for group in JOBS), "tasks.log incomplete or ambiguous")
    for group, names in JOBS.items():
        done = archive / f"{group}.done"
        check(done.read_text("utf-8-sig").strip().lower() == sha, done.name)
        log = archive / f"{group}-jobs.log"
        lines = log.read_text("utf-8-sig").splitlines()
        check(len(lines) == len(names), f"{log.name} job count")
        duration = "" if group == "electron" else r" [0-9]+(?:\.[0-9]+)?s"
        for tag, line in zip(names, lines):
            check(re.fullmatch(re.escape(tag) + " 0" + duration, line), f"{log.name} {tag}")
    return sum(map(len, JOBS.values()))


def manifest(rows):
    result = {}
    for row in rows:
        path = Path(row["Path"]).resolve()
        check(path.is_relative_to(ROOT), "manifest outside project")
        check(path not in result, f"duplicate manifest row {path.name}")
        check(re.fullmatch("[0-9a-fA-F]{64}", row["Hash"]), f"invalid digest {path.name}")
        result[path] = row["Hash"].lower()
    return result


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_artifacts(archive, sha, rows):
    files = manifest(rows)
    pages = {ROOT / ENTRY, archive / "apk.html", archive / "ipa.html",
             ROOT / "dist/萌芽保卫战/resources/app" / ENTRY, ROOT / "mobile/www/index.html",
             ROOT / "mobile/ios/App/App/public/index.html",
             ROOT / "mobile/android/app/src/main/assets/public/index.html"}
    mobile = ROOT / "dist/mobile"
    packages = {mobile / "萌芽保卫战-安卓-3.1.0-debug-sideload.apk": "assets/public/index.html",
                mobile / "萌芽保卫战-iOS-3.1.0-unsigned.ipa": "Payload/App.app/public/index.html"}
    expected = pages | packages.keys() | {ROOT / "dist/萌芽保卫战-安装版-x64.exe", mobile / "android-build.json"}
    check(files.keys() == expected, "artifact inventory")
    for path, saved in files.items():
        check((path not in pages or saved == sha) and digest(path) == saved, f"artifact {path.name}")
    for path, entry in packages.items():
        with ZipFile(path) as bundle:
            check(bundle.namelist().count(entry) == 1 and hashlib.sha256(bundle.read(entry)).hexdigest() == sha,
                  f"package page {path.name}")
    return dict(artifacts=len(files), pages=len(pages), packages=len(packages))


def audit(archive):
    archive = current_archive(override=archive)
    pair = read(archive / "pair.json")
    sha = pair["current"]
    jobs = verify_groups(archive, sha)
    sources = manifest(read(archive / "sources.json"))
    base = manifest(read(archive / "baseline/sources.json"))
    originals = manifest(read(archive / "originals.json"))
    check(sources.keys() == base.keys() == {p for d in ("src", "scripts", "tests")
                                           for p in (ROOT / d).rglob("*") if p.is_file()}, "source inventory")
    check(originals.keys() == {p for p in (ROOT / "assets-art").iterdir() if p.is_file()}, "art inventory")
    for path, saved in originals.items():
        check(digest(path) == saved, f"art {path.name}")
    for path, saved in sources.items():
        rel = path.relative_to(ROOT)
        check(digest(path) == saved == digest(archive / "check" / rel), f"current {rel}")
        check(digest(archive / "baseline" / rel) == base[path], f"baseline {rel}")
    changed = sorted(p.relative_to(ROOT).as_posix() for p in sources if sources[p] != base[p])
    check(changed == sorted(pair["changed"]), "changed source list")
    check(digest(archive / "check" / ENTRY) == sha and
          digest(archive / "baseline" / ENTRY) == pair["previous"] != sha, "HTML pair")
    counts = verify_artifacts(archive, sha, read(archive / "artifacts.json"))
    return dict(archive=archive.name, sha256=sha, bytes=pair["bytes"], groups=len(JOBS), jobs=jobs,
                sources=len(sources), originals=len(originals), changed=changed, **counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default="")
    args = parser.parse_args()
    print(json.dumps(audit(args.archive), ensure_ascii=False, indent=2))
