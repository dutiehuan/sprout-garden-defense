"""Audit the 3.4.0 release offline. Run with python -B -X utf8 qa/rc340_mobile.py."""
import base64
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION, BUILD = "3.4.0", 30400
APP = "com.sproutgarden.defense"
PAGE = ROOT / "萌芽保卫战.html"
APK = ROOT / f"dist/mobile/萌芽保卫战-安卓-{VERSION}-debug-sideload.apk"
IPA = ROOT / f"dist/mobile/萌芽保卫战-iOS-{VERSION}-unsigned.ipa"
ENTRIES = ("mobile/www/index.html", "mobile/android/app/src/main/assets/public/index.html",
           "mobile/ios/App/App/public/index.html")
BASELINE = ROOT / ".build/rc330-close/release" / PAGE.name
BASELINE_SHA = "889e3ae0e2d7c3de40efd31484d0ad82007a457158203b5c4ec3af841c8be952"


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_art(page, previous):
    require(sha(previous) == BASELINE_SHA, "Unexpected 3.3.0 reference page")
    images = re.compile(rb'<img alt="" data-clay="([^"]+)" src="data:image/webp;base64,([^"]+)">')
    pairs = images.findall(page)
    require(len(pairs) == len(dict(pairs)) == 24 and dict(pairs) == dict(images.findall(previous)),
            "Expected the 24 original WebP images from 3.3.0")
    return {"referenceSha256": BASELINE_SHA, "pendingBossReview": len(pairs),
            "webpSha256": {key.decode(): sha(base64.b64decode(data, validate=True)) for key, data in pairs}}


def check_page(page):
    require(re.findall(rb'<meta name="application-version" content="([^"]+)">', page) == [VERSION.encode()],
            "Root HTML version mismatch")
    # The generic verifier permits missing generated public folders. Require both for this release.
    for name in ENTRIES:
        require((ROOT / name).read_bytes() == page, "Outdated " + name)
    return check_art(page, BASELINE.read_bytes())


def run(*args):
    result = subprocess.run(args, cwd=ROOT, encoding="utf-8", stdout=subprocess.PIPE)
    require(result.returncode == 0, f"{args[-1]} exited with status {result.returncode}")
    return result.stdout


def audit():
    page = PAGE.read_bytes()
    art = check_page(page)
    files = {}
    for file in (PAGE, APK, IPA):
        data = file.read_bytes()
        files[file.relative_to(ROOT).as_posix()] = {"bytes": len(data), "sha256": sha(data)}

    # Reuse isolated web build, ZIP integrity, Android DEX and pinned iPhone native bundle checks.
    mobile = run(sys.executable, "-B", "-X", "utf8", "tests/verify-mobile.py",
                 "--original", ".build/mobile/ios-unsigned-run3.zip")
    android = run("pwsh", "-NoProfile", "-File", "tests/verify-android.ps1")
    require(f"PASS mobile packages {VERSION} ({BUILD})" in mobile, "Unexpected release version")
    require(f"PASS {APP} {VERSION} ({BUILD}) debug" in android and "v2 signature" in android
            and files[APK.relative_to(ROOT).as_posix()]["sha256"] in android.lower(), "Android verifier mismatch")
    for item in files.values():
        require(item["sha256"] in mobile, "Artifact hash changed during verification")
    for file, name in ((APK, "assets/public/index.html"), (IPA, "Payload/App.app/public/index.html")):
        with ZipFile(file) as package:
            embedded = package.read(name)
            require(embedded == page, f"Incorrect web entry in {file.name}")
            files[file.relative_to(ROOT).as_posix()].update(entries=len(package.namelist()), webSha256=sha(embedded))
    return {"passed": True, "version": VERSION, "build": BUILD, "appId": APP, "files": files,
            "projectPages": list(ENTRIES), "art": art, "mobile": mobile.splitlines(), "android": android.splitlines()}


if __name__ == "__main__":
    print(json.dumps(audit(), ensure_ascii=False, indent=2))
