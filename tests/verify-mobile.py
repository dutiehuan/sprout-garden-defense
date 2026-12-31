"""Verify local mobile artifacts without changing any web entry or package."""

import argparse
import hashlib
import io
import json
import plistlib
import re
import runpy
import shutil
import stat
import struct
import subprocess
import tempfile
from pathlib import Path
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / "mobile"
DIST = ROOT / "dist/mobile"
REPACK = runpy.run_path(str(MOBILE / "scripts/repack-ios.py"))
IOS_ENTRY = REPACK["ENTRY"]


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(label, data):
    sha = hashlib.sha256(data).hexdigest()
    print(f"{label}: {len(data)} bytes, SHA-256 {sha}")
    return sha


def build_web(entry):
    cache = ROOT / ".build"
    cache.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache, prefix="verify-mobile-") as tmp:
        work = Path(tmp)
        shutil.copytree(ROOT / "src", work / "src")
        # build.cjs embeds the project version in the standalone entry.
        shutil.copy2(ROOT / "package.json", work / "package.json")
        (work / "scripts").mkdir()
        shutil.copy2(ROOT / "scripts/build.cjs", work / "scripts")
        subprocess.run(["node", "scripts/build.cjs"], cwd=work, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        html = (work / entry).read_bytes()
    require(html.strip(), "Empty isolated web build")
    digest("Source HTML", html)
    for name in (entry, "mobile/www/index.html", "mobile/android/app/src/main/assets/public/index.html",
                 "mobile/ios/App/App/public/index.html"):
        path = ROOT / name
        if name.endswith("/public/index.html") and not path.exists():
            print(f"SKIP missing generated entry: {name}")
            continue
        require(path.read_bytes() == html, f"Stale web entry: {name}")
        print(f"Matched {name}")
    return html


def check_zip(package, label, entry, html):
    names = package.namelist()
    require(len(names) == len(set(names)), f"{label}: duplicate ZIP entries")
    require(package.testzip() is None, f"{label}: CRC mismatch")
    require(package.read(entry) == html, f"{label}: stale web entry")
    print(f"{label}: {len(names)} entries, CRC and web entry OK")


def check_app_config(package, path, config):
    embedded = json.loads(package.read(path))
    for key in ("appName", "appId"):
        require(embedded.get(key) == config[key], f"{path}: {key} mismatch")
    print(f"{path}: app name and ID OK")


def check_unsigned(package, info):
    require(info.get("CFBundleSupportedPlatforms") == ["iPhoneOS"], "IPA: expected iPhoneOS")
    require(info.get("MinimumOSVersion") == "15.0", "IPA: expected minimum iOS 15.0")
    families = info.get("UIDeviceFamily")
    require(isinstance(families, list) and 1 in families, "IPA: missing iPhone support")
    orientations = info.get("UISupportedInterfaceOrientations")
    required = ["UIInterfaceOrientation" + suffix for suffix in ("Portrait", "LandscapeLeft", "LandscapeRight")]
    require(isinstance(orientations, list) and all(item in orientations for item in required),
            "IPA: missing iPhone portrait or landscape orientation")

    # This project targets a thin arm64 iPhone executable. Check its load commands
    # as well as the signature files, since a missing profile alone is inconclusive.
    require(not any("_CodeSignature/" in name or name.endswith("embedded.mobileprovision")
                    for name in package.namelist()), "IPA: signature files present")
    executable = package.getinfo("Payload/App.app/" + info["CFBundleExecutable"])
    mode = executable.external_attr >> 16
    require(stat.S_ISREG(mode) and mode & 0o555 == 0o555, "IPA: invalid executable permissions")
    data = package.read(executable)
    magic, cpu, _, kind, count, size, _, _ = struct.unpack_from("<8I", data)
    require((magic, cpu, kind) == (0xFEEDFACF, 0x0100000C, 2), "IPA: expected arm64 executable")
    pos = 32
    require(count and pos + size <= len(data), "IPA: invalid load command table")
    has_build_version = False
    for _ in range(count):
        require(pos + 8 <= 32 + size, "IPA: truncated load command")
        command, length = struct.unpack_from("<II", data, pos)
        require(command != 0x1D, "IPA: LC_CODE_SIGNATURE present")
        require(length >= 8 and pos + length <= 32 + size, "IPA: invalid load command")
        if command == 0x32:  # LC_BUILD_VERSION distinguishes arm64 device and simulator builds.
            require(not has_build_version and length >= 24, "IPA: invalid LC_BUILD_VERSION")
            platform, minimum, _, tools = struct.unpack_from("<4I", data, pos + 8)
            require(length == 24 + 8 * tools, "IPA: malformed build tool list")
            require(platform == 2, "IPA: expected iOS device binary")
            require(minimum == 15 << 16, "IPA: binary minimum OS differs from iOS 15.0")
            has_build_version = True
        pos += length
    require(pos == 32 + size, "IPA: incomplete load command table")
    require(has_build_version, "IPA: missing LC_BUILD_VERSION")
    print("IPA: unsigned arm64 executable for iOS 15.0+, iPhone portrait and landscape OK")


def check_original(package, original):
    data = original.read_bytes()
    require(hashlib.sha256(data).hexdigest() == REPACK["ARTIFACT_SHA256"], "Original ZIP hash mismatch")
    with ZipFile(io.BytesIO(data)) as bundle:
        (name,) = bundle.namelist()
        source = io.BytesIO(bundle.read(name))
    with ZipFile(source) as base:
        require(base.namelist() == package.namelist(), "IPA: original file list changed")
        for item in base.infolist():
            name = item.filename
            require(item.external_attr == package.getinfo(name).external_attr, f"IPA: permissions changed: {name}")
            if name == REPACK["INFO"]:
                expected = plistlib.loads(base.read(item))
                expected.update(CFBundleShortVersionString=REPACK["VERSION"], CFBundleVersion=REPACK["BUILD"])
                require(expected == plistlib.loads(package.read(name)), "IPA: unexpected plist changes")
            elif name != IOS_ENTRY:
                require(base.read(item) == package.read(name), f"IPA: original content changed: {name}")
    print("IPA: original archive hash, native files, permissions and version-only plist changes OK")


def verify(original):
    project = read_json(ROOT / "package.json")
    version = project["version"]
    require(read_json(MOBILE / "package.json")["version"] == version, "Mobile project version mismatch")
    config = read_json(MOBILE / "capacitor.config.json")
    name, app_id = config["appName"], config["appId"]
    require(name == project["productName"], "Mobile display name mismatch")
    gradle = (MOBILE / "android/app/build.gradle").read_text(encoding="utf-8")
    code, = re.findall(r"(?m)^\s*versionCode\s+(\d+)\s*$", gradle)
    html = build_web(f"{name}.html")
    require(re.findall(r"<title>(.*?)</title>", html.decode("utf-8"), re.I | re.S) == [name],
            "Game page title mismatch")

    apk_name = f"{name}-安卓-{version}-debug-sideload.apk"
    apk = (DIST / apk_name).read_bytes()
    meta = read_json(DIST / "android-build.json")
    expected = dict(file=apk_name, versionName=version, versionCode=int(code), applicationId=app_id, buildType="debug")
    for key, value in expected.items():
        require(meta[key] == value, f"APK metadata mismatch: {key}")
    require(digest("APK", apk) == meta["sha256"].lower(), "APK hash mismatch")
    with ZipFile(io.BytesIO(apk)) as package:
        check_zip(package, "APK", "assets/public/index.html", html)
        check_app_config(package, "assets/capacitor.config.json", config)
        cls = b"Lcom/sproutgarden/defense/SproutAudio;"
        require(any(cls in package.read(n) for n in package.namelist() if re.fullmatch(r"classes\d*\.dex", n)),
                "APK: missing native audio focus plugin")
        print("APK: SproutAudio class descriptor in DEX")

    ipa = (DIST / f"{name}-iOS-{version}-unsigned.ipa").read_bytes()
    digest("IPA", ipa)
    with ZipFile(io.BytesIO(ipa)) as package:
        check_zip(package, "IPA", IOS_ENTRY, html)
        check_app_config(package, "Payload/App.app/capacitor.config.json", config)
        info = plistlib.loads(package.read("Payload/App.app/Info.plist"))
        require(info.get("CFBundleDisplayName") == name, "IPA display name mismatch")
        require(info["CFBundleIdentifier"] == app_id and info["CFBundleShortVersionString"] == version
                and info["CFBundleVersion"] == code, "IPA bundle ID or version mismatch")
        check_unsigned(package, info)
        if original:
            check_original(package, original)
    print(f"PASS mobile packages {version} ({code})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", type=Path, help="Compare against the pinned original iOS Actions ZIP")
    try:
        verify(parser.parse_args().original)
    except (OSError, ValueError, KeyError, BadZipFile, struct.error, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Verification failed: {error}") from None
