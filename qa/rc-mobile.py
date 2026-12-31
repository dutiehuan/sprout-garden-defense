"""Compare two local mobile builds. Validate every embedded page independently."""
import argparse
import hashlib
import json
import plistlib
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
INFO = "Payload/App.app/Info.plist"
ENTRIES = {"apk": "assets/public/index.html", "ipa": "Payload/App.app/public/index.html"}


def require(value, message):
    if not value:
        raise SystemExit(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def describe(path):
    data = path.read_bytes()
    return {"path": path.relative_to(ROOT).as_posix(), "bytes": len(data), "sha256": digest(data)}


def collect(folder, name, version, page):
    rows = {"html": describe(page)}
    for kind, entry in ENTRIES.items():
        path = folder / (f"{name}-安卓-{version}-debug-sideload.apk" if kind == "apk"
                         else f"{name}-iOS-{version}-unsigned.ipa")
        row = rows[kind] = describe(path)
        with ZipFile(path) as package:
            require(package.namelist().count(entry) == 1 and package.testzip() is None, f"{path.name} ZIP")
            require(package.read(entry) == page.read_bytes(), f"{path.name} web mismatch")
            row["entrySha256"] = digest(package.read(entry))
            row["entryCompressedBytes"] = package.getinfo(entry).compress_size
            if kind == "ipa":
                info = plistlib.loads(package.read(INFO))
                require(info["CFBundleShortVersionString"] == version, f"{path.name} version mismatch")
                row["version"] = version
                row["build"] = info["CFBundleVersion"]
                row["nativeSha256"] = digest(package.read("Payload/App.app/" + info["CFBundleExecutable"]))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="directory containing the previous HTML and dist/")
    parser.add_argument("output", type=Path, help="output JSON under .build/")
    args = parser.parse_args()
    before, output = args.baseline.resolve(), args.output.resolve()
    require(output.is_relative_to(ROOT / ".build") and output.suffix == ".json", "choose .build/*.json")
    project = json.loads((ROOT / "package.json").read_text("utf-8"))
    name, version = project["productName"], project["version"]
    prior = json.loads((before / "android-build.json").read_text("utf-8-sig"))["versionName"]
    require(prior != version, "expected a new release version")
    old = collect(before / "dist", name, prior, before / f"{name}.html")
    new = collect(ROOT / "dist/mobile", name, version, ROOT / f"{name}.html")
    require(old["html"]["sha256"] != new["html"]["sha256"], "unchanged web page")
    require(old["ipa"]["nativeSha256"] == new["ipa"]["nativeSha256"], "iOS native executable changed")
    deltas = {}
    for kind in old:
        a, b = old[kind]["bytes"], new[kind]["bytes"]
        deltas[kind] = {"bytes": b - a, "percent": round((b - a) * 100 / a, 4)}
        print(f"{kind} {a:,} -> {b:,} ({b-a:+,} bytes, {deltas[kind]['percent']:+.4f}%)")
    evidence = {"prior": prior, "version": version, "before": old, "after": new, "delta": deltas,
                "nativeDeviceTested": False, "iosSigned": False, "androidBuild": "debug"}
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
