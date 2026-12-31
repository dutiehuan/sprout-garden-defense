"""Refresh the web entry and bundle versions in the pinned unsigned iOS build."""

import argparse
import hashlib
import io
import plistlib
import re
import subprocess
import tempfile
from copy import copy
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
VERSION, BUILD = "3.9.0", "30900"
OUTPUT = ROOT / f"dist/mobile/萌芽保卫战-iOS-{VERSION}-unsigned.ipa"
ENTRY = "Payload/App.app/public/index.html"
INFO = "Payload/App.app/Info.plist"
# Pin the entire unsigned 3.1.0 (30100) artifact, including its native executable.
REVISION = "d9830b276f5842d4f9dfe445fd305c8943883d4e"
ARTIFACT_SHA256 = "325c512f164249d5ad5b261ad8523c2bdfe8871c7b3be96f4c31893528abd8dc"
NATIVE = ["mobile/ios", "mobile/capacitor.config.json", "mobile/package.json",
          "mobile/package-lock.json", "mobile/scripts/prepare.cjs"]
VERSION_EDITS = {
    "mobile/ios/App/App.xcodeproj/project.pbxproj": (
        ("CURRENT_PROJECT_VERSION = 30100;", f"CURRENT_PROJECT_VERSION = {BUILD};", 2),
        ("MARKETING_VERSION = 3.1.0;", f"MARKETING_VERSION = {VERSION};", 2),
    ),
    "mobile/ios/build-unsigned-ipa.sh": (("3.1.0-unsigned.ipa", f"{VERSION}-unsigned.ipa", 3),),
    "mobile/package.json": (('"version":"3.1.0"', f'"version":"{VERSION}"', 1),),
    "mobile/package-lock.json": (('"version": "3.1.0"', f'"version": "{VERSION}"', 2),),
}


def verify_sources():
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=ROOT)

    changed = git("diff", "--name-only", "--no-renames", "-z", REVISION, "--", *NATIVE)
    names = {item.decode("utf-8") for item in changed.split(b"\0") if item}
    if (names != VERSION_EDITS.keys() or git("diff", "--summary", REVISION, "--", *NATIVE)
            or git("ls-files", "--others", "--exclude-standard", "--", *NATIVE)):
        raise SystemExit("Unexpected iOS source, dependency or mode change. Rebuild with Xcode.")
    for name, edits in VERSION_EDITS.items():
        expected = git("show", f"{REVISION}:{name}").decode("utf-8").replace("\r\n", "\n")
        for before, after, count in edits:
            if expected.count(before) != count:
                raise SystemExit(f"Unexpected version markers in {name}")
            expected = expected.replace(before, after)
        if (ROOT / name).read_text("utf-8") != expected:
            raise SystemExit(f"Non-version change in {name}. Rebuild with Xcode.")


def versioned_info(original):
    info = plistlib.loads(original)
    if (info.get("CFBundleIdentifier"), info.get("CFBundleShortVersionString"),
            info.get("CFBundleVersion")) != ("com.sproutgarden.defense", "3.1.0", "30100"):
        raise SystemExit("Unexpected source bundle identity or version")
    info.update(CFBundleShortVersionString=VERSION, CFBundleVersion=BUILD)
    return plistlib.dumps(info, fmt=plistlib.FMT_BINARY, sort_keys=False)


def check_web_version(html):
    versions = re.findall(rb'<meta name="application-version" content="([^"]*)">', html)
    if versions != [VERSION.encode("ascii")]:
        raise SystemExit(f"Expected web version {VERSION}. Run node scripts/build.cjs first.")


def repack(artifact, output):
    if output.suffix.lower() != ".ipa" or artifact.resolve() == output.resolve():
        raise SystemExit("Choose a separate .ipa output file.")
    html = (ROOT / "萌芽保卫战.html").read_bytes()
    check_web_version(html)
    data = artifact.read_bytes()
    if hashlib.sha256(data).hexdigest() != ARTIFACT_SHA256:
        raise SystemExit("Expected the original ios-unsigned-ipa ZIP from Actions run #3.")
    verify_sources()

    with ZipFile(io.BytesIO(data)) as bundle:
        (ipa,) = bundle.namelist()
        original = io.BytesIO(bundle.read(ipa))

    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(original) as source, tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        staged = Path(tmp) / output.name
        edits = {ENTRY: html, INFO: versioned_info(source.read(INFO))}
        with ZipFile(staged, "w") as target:
            for item in source.infolist():
                content = edits[item.filename] if item.filename in edits else source.read(item)
                target.writestr(copy(item), content)
        with ZipFile(staged) as check:
            if check.namelist() != source.namelist() or any(check.read(k) != v for k, v in edits.items()):
                raise SystemExit("IPA contents or web entry did not match.")
            for item in source.infolist():
                name = item.filename
                if check.getinfo(name).external_attr != item.external_attr or (
                    name not in edits and check.read(name) != source.read(item)
                ):
                    raise SystemExit(f"IPA file or permission mismatch: {name}")
        staged.replace(output)
    print("Unsigned IPA:", output)
    print("SHA-256:", hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", type=Path, help="Original ios-unsigned-ipa.zip")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    repack(args.artifact, args.output)
