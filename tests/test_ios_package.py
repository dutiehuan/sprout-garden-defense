"""Exercise the unsigned iPhone preflight with an in-memory executable fixture."""

import io
import plistlib
import runpy
import struct
import unittest
from pathlib import Path
from zipfile import ZipFile, ZipInfo

checker = runpy.run_path(str(Path(__file__).with_name("verify-mobile.py")))
check_unsigned = checker["check_unsigned"]
versioned_info = checker["REPACK"]["versioned_info"]


def build_version(platform=2, minimum=15, tools=0):
    return struct.pack("<6I", 0x32, 24, platform, minimum << 16, 0, tools)


class IPhonePreflight(unittest.TestCase):
    def test_web_entry_version(self):
        check = checker["REPACK"]["check_web_version"]
        meta = b'<meta name="application-version" content="3.9.0">'
        check(b"<head>" + meta + b"</head>")
        for page in (b"", b"<head></head>", meta.replace(b"3.9.0", b"3.3.0"), meta * 2):
            with self.subTest(page=page), self.assertRaisesRegex(SystemExit, "Expected web version"):
                check(page)

    def test_bundle_version_update(self):
        original = dict(CFBundleIdentifier="com.sproutgarden.defense", CFBundleShortVersionString="3.1.0",
                        CFBundleVersion="30100", CFBundleExecutable="App", UIDeviceFamily=[1, 2])
        changed = versioned_info(plistlib.dumps(original))
        self.assertTrue(changed.startswith(b"bplist00"))
        self.assertEqual(plistlib.loads(changed), dict(original, CFBundleShortVersionString="3.9.0",
                                                       CFBundleVersion="30900"))
        for key in ("CFBundleIdentifier", "CFBundleShortVersionString", "CFBundleVersion"):
            with self.subTest(key=key), self.assertRaisesRegex(SystemExit, "bundle identity"):
                versioned_info(plistlib.dumps({**original, key: "unexpected"}))

    def check(self, commands=(build_version(),), mode=0o100755, **overrides):
        info = dict(CFBundleSupportedPlatforms=["iPhoneOS"], MinimumOSVersion="15.0",
                    UIDeviceFamily=[1, 2], CFBundleExecutable="App",
                    UISupportedInterfaceOrientations=["UIInterfaceOrientationPortrait",
                                                       "UIInterfaceOrientationLandscapeLeft",
                                                       "UIInterfaceOrientationLandscapeRight"])
        info.update(overrides)
        entry = ZipInfo("Payload/App.app/App")
        entry.external_attr = mode << 16
        table = b"".join(commands)
        header = struct.pack("<8I", 0xFEEDFACF, 0x0100000C, 0, 2, len(commands), len(table), 0, 0)
        with ZipFile(io.BytesIO(), "w") as package:
            package.writestr(entry, header + table)
            check_unsigned(package, info)

    def test_device(self):
        self.check()

    def test_incompatible_plist(self):
        for values, reason in [
            (dict(CFBundleSupportedPlatforms=["iPhoneSimulator"]), "iPhoneOS"),
            (dict(MinimumOSVersion="16.0"), "minimum iOS"),
            (dict(UIDeviceFamily=[2]), "iPhone support"),
            (dict(UISupportedInterfaceOrientations=["UIInterfaceOrientationPortrait"]), "orientation"),
            (dict(UISupportedInterfaceOrientations=None), "orientation"),
        ]:
            with self.subTest(reason=reason, values=values), self.assertRaisesRegex(SystemExit, reason):
                self.check(**values)

    def test_bad_permissions(self):
        with self.assertRaisesRegex(SystemExit, "permissions"):
            self.check(mode=0o100644)

    def test_incompatible_binary(self):
        for commands, reason in [
            ([build_version(platform=7)], "device binary"),
            ([build_version(minimum=16)], "binary minimum OS"),
            ([build_version(tools=1)], "tool list"),
            ([build_version(), build_version()], "invalid LC_BUILD_VERSION"),
            ([struct.pack("<II", 0x32, 8)], "invalid LC_BUILD_VERSION"),
            ([struct.pack("<II", 0x1B, 8)], "missing LC_BUILD_VERSION"),
            ([build_version(), struct.pack("<II", 0x1D, 8)], "LC_CODE_SIGNATURE"),
        ]:
            with self.subTest(reason=reason, commands=commands), self.assertRaisesRegex(SystemExit, reason):
                self.check(commands)


if __name__ == "__main__":
    unittest.main()
