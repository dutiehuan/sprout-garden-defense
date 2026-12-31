"""Audit the 3.7.0 release offline. Run with python -B -X utf8 qa/rc370_mobile.py."""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
VERSION, BUILD = "3.7.0", 30700
APP = "com.sproutgarden.defense"
PAGE = ROOT / "萌芽保卫战.html"
APK = ROOT / f"dist/mobile/萌芽保卫战-安卓-{VERSION}-debug-sideload.apk"
IPA = ROOT / f"dist/mobile/萌芽保卫战-iOS-{VERSION}-unsigned.ipa"
ENTRIES = ("mobile/www/index.html", "mobile/android/app/src/main/assets/public/index.html",
           "mobile/ios/App/App/public/index.html")


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_art(page):
    images = re.compile(rb'<img alt="" data-clay="([^"]+)" src="data:image/webp;base64,([^"]+)">')
    pairs = images.findall(page)
    art = {key.decode(): base64.b64decode(data, validate=True) for key, data in pairs}
    require(len(pairs) == len(art) == len(set(art.values())) == 24, "Expected 24 distinct WebP images")
    require(art.keys() == {p.stem for p in (ROOT / "assets-art").glob("*.jpg")}, "Wrong JPEG inventory")
    sizes = {}
    for name, data in art.items():
        require(data == (ROOT / "src/art" / (name + ".webp")).read_bytes(), "Stale texture " + name)
        with Image.open(BytesIO(data)) as im:
            im.load()
            require(im.format == "WEBP", "Wrong texture format " + name)
            if name.startswith("bg-"):
                require(im.mode == "RGB" and im.size == (1280, 720), "Backdrop mismatch " + name)
            else:
                # 3.5 keeps the original crop plus two clear pixels on every edge.
                require(im.mode == "RGBA" and min(im.size) >= 500 and
                        im.getchannel("A").getbbox() == (2, 2, im.width - 2, im.height - 2),
                        "Expected full resolution padded cutout " + name)
            sizes[name] = im.size
    return {"pendingBossReview": len(pairs), "dimensions": sizes,
            "webpSha256": {name: sha(data) for name, data in art.items()}}


def check_page(page):
    require(re.findall(rb'<meta name="application-version" content="([^"]+)">', page) == [VERSION.encode()],
            "Root HTML version mismatch")
    # The generic verifier permits missing generated public folders. Require both for this release.
    for name in ENTRIES:
        require((ROOT / name).read_bytes() == page, "Outdated " + name)
    return check_art(page)


def run(*args):
    # An inherited PYTHONIOENCODING can override -X utf8 for a piped child.
    result = subprocess.run(args, cwd=ROOT, encoding="utf-8", stdout=subprocess.PIPE,
                            env={**os.environ, "PYTHONIOENCODING": "utf-8"})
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
    require("萌芽保卫战" in android, "Android verifier lost the UTF-8 application label")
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
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(audit(), ensure_ascii=False, indent=2))
