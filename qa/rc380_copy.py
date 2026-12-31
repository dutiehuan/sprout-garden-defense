"""Verify release copy and the 3.8.0 settings boundary without a browser."""
import hashlib
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARENA = "双人擂台战"
MODES = ("轮流守关", "同屏双线", "攻防互换")
DOCS = ("README.md", "mobile/README.md", "qa/rc380_device_checklist.md")
# Check each surface separately. A correct home button alone cannot satisfy
# the title, pause screen, guide or either of the two collection hints.
COPY = {
    "menu.js": (ARENA + "',arenaMenu", "'arena-menu','" + ARENA, *MODES),
    "panels.js": (ARENA, *MODES),
    "collection.js": (ARENA + "·攻防互换", ARENA + "和多人防御战"),
    "arena-dual-screen.js": (ARENA + "·同屏双线",),
    "arena-swap-screen.js": (ARENA + "·攻防互换",),
    "plant-pick-panel.js": (ARENA + "选卡",),
    "plant-pick-duel.js": (ARENA + "暂停",),
    "people-defense-pick.js": ("合作选卡", "data-pd-level", "全员出战"),
    "people-defense-difficulty.js": ("简单", "普通", "困难"),
}
RETIRED = re.compile(r"(?:对人|双人|人对人|玩家对玩家|同机)对战|对人(?:战|选植物)|双人擂台(?!战)")
# Optional typeof references in quiz and co-op code are valid. The shipped
# page should have no independent settings store, settings panel or controls.
DEFERRED = re.compile(
    r"\b(?:const|let|var|function|class)\s+GameSettings\w*|sprout\.garden\.settings\."
    r"|data-gs-(?:field|page)|冒险设置|全局难度|技能弹题|技能答题频率"
)


def check_copy(name, text, required=()):
    # Account for JS string concatenation, Unicode escapes, inline tags and
    # zero-width separators. Do not print source or page content on failure.
    decoded = re.sub(r"\\u([0-9A-Fa-f]{4})", lambda m: chr(int(m[1], 16)), text)
    decoded = re.sub(r"</?[a-zA-Z][^<>]{0,200}>", "", html.unescape(decoded))
    if RETIRED.search(re.sub(r"""[\s'"＋+·\u200b\ufeff]""", "", decoded)):
        raise ValueError(f"{name} 仍有旧称")
    for label in required:
        if label not in text:
            raise ValueError(f"{name} 缺少 {label}")


def audit():
    project = json.loads((ROOT / "package.json").read_text("utf-8"))
    content = (ROOT / (project["productName"] + ".html")).read_bytes()
    page = content.decode("utf-8")
    check_copy("发行页", page, (label for labels in COPY.values() for label in labels))
    if DEFERRED.search(page):
        raise ValueError("发行页含本版应后补的设置模块或控件")
    sources = {p.name: p for p in (ROOT / "src").iterdir() if p.suffix in (".js", ".css", ".html")}
    if COPY.keys() - sources.keys():
        raise ValueError("缺少界面源文件")
    for name, path in sources.items():
        check_copy(name, path.read_text("utf-8"), COPY.get(name, ()))
    for doc in DOCS:
        text = (ROOT / doc).read_text("utf-8")
        check_copy(doc, text, (ARENA, *MODES, "多人防御战"))
        if not re.search(r"全局难度[^。\n]*技能答题频率[^。\n]*(?:后补|未接入|留待后续)", text):
            raise ValueError(f"{doc} 未标明全局设置后补")
    # Include mode names in the handoff examples and the TAP test title.
    # Archive exports and the hub's negative assertions keep their original input.
    notes = sorted(ROOT.glob("HANDOFF-并行-*.md")) + [ROOT / "tests/plant-pick.test.cjs"]
    for path in notes:
        check_copy(path.name, path.read_text("utf-8"))
    return dict(version=project["version"], sha256=hashlib.sha256(content).hexdigest(),
                sources=len(sources), documents=DOCS, surfaces=list(COPY),
                supportingFiles=len(notes), arena=ARENA, modes=MODES, retired=0, globalSettings=False)


if __name__ == "__main__":
    print(json.dumps(audit(), indent=2, ensure_ascii=False))
