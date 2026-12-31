"""Audit the 3.9.0 release offline. Run with python -B -X utf8 qa/rc390_mobile.py."""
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
VERSION, BUILD = "3.9.0", 30900
APP = "com.sproutgarden.defense"
PAGE = ROOT / "萌芽保卫战.html"
APK = ROOT / f"dist/mobile/萌芽保卫战-安卓-{VERSION}-debug-sideload.apk"
IPA = ROOT / f"dist/mobile/萌芽保卫战-iOS-{VERSION}-unsigned.ipa"
ENTRIES = ("mobile/www/index.html", "mobile/android/app/src/main/assets/public/index.html",
           "mobile/ios/App/App/public/index.html")
FIXED_ART = {
    "plant-cactus": "8456a86999db14268c6af1e1bb56f7cd3b9e620000d98169ff0dfc930020dd7d",
    "plant-cherrybomb": "39b5b7a5a81a65f7212e500cf9e874addaaf51fc025154117cd3e879b534467a",
    "plant-mushroom": "46b744d544fb6876c799c4442cda9ba9222e4c78928fbdbf5dd04d882b76f925",
    "plant-peashooter": "d10fdae15c72f69f7f3b2ec49526ab8a3e61ee84447c534b614116afc83f0a22",
    "plant-repeater": "d9d05603e7560f7f26fb1c3ab7920801771826ae7a35bb8216684491e3114b12",
    "plant-snowpea": "6099448c6c60c1c423b75188cd93ca7cad9cfc88c49ead28b5491a1eb9368b98",
}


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
    for name, expected in FIXED_ART.items():
        require(name in art and sha(art[name]) == expected, "Missing corrected texture " + name)
    sizes = {}
    for name, data in art.items():
        require(data == (ROOT / "src/art" / (name + ".webp")).read_bytes(), "Stale texture " + name)
        with Image.open(BytesIO(data)) as im:
            im.load()
            require(im.format == "WEBP", "Wrong texture format " + name)
            if name.startswith("bg-"):
                require(im.mode == "RGB" and im.size == (1280, 720), "Backdrop mismatch " + name)
            else:
                # The broad bases of these two plants need three extra clear pixels.
                pad = 5 if name in ("plant-cactus", "plant-cherrybomb") else 2
                require(im.mode == "RGBA" and min(im.size) >= 500 and
                        im.getchannel("A").getbbox() == (pad, pad, im.width - pad, im.height - pad),
                        "Expected full resolution padded cutout " + name)
            sizes[name] = im.size
    return {"pendingBossReview": len(pairs), "dimensions": sizes,
            "webpSha256": {name: sha(data) for name, data in art.items()}}


def check_features(page):
    html = page.decode("utf-8")
    require(not re.search(r"(?:对人|双人)\s*对战", html), "Old arena label in page")
    for label in ("双人擂台战", "同屏双线", "攻防互换", "多人防御战"):
        require(label in html, "Missing mode " + label)
    # Guard the actual declarations. Co-op can reference optional globals via typeof.
    declarations = re.findall(r"(?m)^[ \t]*(?:const|let|var|function|class)\s+(\w+)\b", html)
    modules = ("PlantPickDuel", "ArenaDual", "ArenaSwap", "PeopleDefenseDraft", "PeopleDefenseRound",
               "PeopleDefenseDifficulty", "peopleDefensePick", "QuestionBankCN", "QuestionBankMath",
               "QuestionBankEN", "QuestionBankLegacy", "QuestionBank", "Study", "FamilyBank",
               "GameSettings", "GameSettingsDifficulty", "GameSettingsRules", "GameSettingsPanel",
               "GameSettingsCampaign")
    for symbol in modules:
        require(declarations.count(symbol) == 1, "Missing or duplicated module " + symbol)
    for hook in ("GameSettingsPanel.entry(redraw)", "GameSettingsCampaign.prepare(config)",
                 "GameSettingsRules.restore(game,s)", "GameSettingsCampaign.unlock(id,back)",
                 "PeopleDefenseDifficulty.options(base,lineup.difficulty,lineup.bossHealth)"):
        require(html.count(hook) == 1, "Integration hook missing or duplicated " + hook)
    require(html.count("Study.record(profile.data,q,i,source)") == 1, "Incorrect number of grading calls")
    require("familyWindow" in html, "Missing family question weighting")

    # Measure the bundled browser registry, independent of the legacy CommonJS path.
    first = re.search(r"(?m)^[ \t]*const\s+QuestionBankCN\s*=", html).start()
    end = re.search(r"(?m)^[ \t]*const\s+FamilyBank\s*=", html).start()
    js = html[first:end] + """
    JSON.stringify({
      subjects: Object.fromEntries(Object.keys(Study.subjects).map(s =>
        [s, Array.from({length:6}, (_,i) => Study.sizeFor(s,i+1))])),
      total: Study.builtins().length,
      unique: new Set(Study.builtins().map(q => q.id)).size
    })"""
    runner = ("const js = require('node:fs').readFileSync(0,'utf8');"
              "console.log(require('node:vm').runInNewContext(js, {}, {timeout:5000}));")
    counts = json.loads(subprocess.check_output(["node", "-e", runner], cwd=ROOT, input=js.encode("utf-8")))
    require(counts == {"subjects": {"cn": [50] * 6, "math": [200, 168, 272, 164, 224, 148], "en": [56] * 6},
                       "total": 1812, "unique": 1812}, "Incorrect embedded question counts")
    return {"modules": modules, "questions": counts, "settingsIntegrated": True, "bossHealthIntegrated": True}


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
    features = check_features(page)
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
            require([n for n in package.namelist() if n.endswith("/public/index.html")] == [name],
                    f"Ambiguous web entry in {file.name}")
            embedded = package.read(name)
            require(embedded == page, f"Incorrect web entry in {file.name}")
            files[file.relative_to(ROOT).as_posix()].update(entries=len(package.namelist()), webSha256=sha(embedded))
    return {"passed": True, "version": VERSION, "build": BUILD, "appId": APP, "files": files,
            "projectPages": list(ENTRIES), "art": art, "features": features,
            "mobile": mobile.splitlines(), "android": android.splitlines()}


if __name__ == "__main__":
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(audit(), ensure_ascii=False, indent=2))
