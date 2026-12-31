"""Replay the archived 3.2.0 seed without a browser. Never sample, build or touch the original evidence."""
import argparse
import importlib
from itertools import pairwise
import json
from pathlib import Path
import runpy
import subprocess

from webkit_tail import BUILDS, PERF, blocks, check, digest, q, read, unique_windows

RC = PERF["ROOT"] / ".build/rc320"
OUT = RC / "tail"
SAMPLER = PERF["ROOT"] / "tests/battle-render.cjs"
PAGES = [RC / name / "萌芽保卫战.html" for name in ("before", "release")]
PINS = ["6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8",
        "ad40b2a02eb807b873014851196be022160eb335d85dd78e6959be4df9d85f5c",
        "28176ee23248996278b38e11429eb99a34a0438e3b9989288bb3be7b6d61b52c"]

# Run the original campaign, drawGarden and drawPlantBed in an offline VM. Only
# the branch decisions and bitmap reuse are observable on this mock context.
REPLAY = r"""
const fs=require('node:fs'),vm=require('node:vm');
const page=fs.readFileSync(process.argv[2],'utf8');
const sampler=fs.readFileSync(process.argv[3],'utf8');
function section(s,a,b){
 const i=s.indexOf(a),j=s.indexOf(b,i);
 if(i<0||j<=i)throw Error('missing replay marker '+a);
 return s.slice(i,j);
}
const code=(page.includes('function createGardenEngine(')?
 section(page,'function createGardenEngine(','const view=document'):'')+
 section(page,'const view=document','function landscape(')+
 section(page,'const SLOT_COUNT=','const Study =')+
 section(sampler,'function campaign(','window.fixedBattle=');
let reads=0, previous=0;
const el={addEventListener(){},getContext:()=>({getTransform:()=>({e:0,f:0}),setTransform(){},
 save(){},restore(){},resetTransform(){},drawImage(){reads++}})};
const replay=vm.runInNewContext(code+`
function showResult(){throw Error('unexpected result')}
function sound(){}function musicScene(){}
function clayImage(key){return key}
function drawSpriteShadow(){}function drawPlant(){}function shadow(){}function bar(){}
function baseLeaves(){fills++}function note(){}function box(){}function disk(){}function glow(){}
const writes=[],states=[],changes=[],target=[];
let frame=0,fills=0;
const bed=drawPlantBed;
drawPlantBed=p=>{
 const slot=p.row*COLS+p.col;
 const miss=!plantBeds?.slots[slot];
 const before=fills,hit=frame===9168&&slot===32;
 const info=(miss||hit)&&{frame,slot,type:p.t,name:seeds[p.t].name,age:p.age,...countReads()};
 if(miss)writes.push(info);
 if(!bed(p))throw Error('unexpected fallback');
 if(fills!==before)changes.push({frame,slot,added:fills-before,
   cached:plantBeds.slots.filter(Boolean).length,...info});
 if(hit)target.push({...info,miss,added:fills-before});
 return true;
};
const advance=campaign(true);
start();drawGarden();
for(const first of [7171,9131]){
 while(frame<first-25)advance(frame++);
 for(let i=-24;i<60;i++){
  resetReads();advance(frame++);drawGarden();
  if(i>=0)states.push([game.time,game.plants.length,game.foes.length,game.shots.length,game.fx.length,
   game.drops.length,game.kills,game.wave,game.fx.filter(f=>f.kind==='spark').length,
   game.foes.some(e=>e.t>=48),game.gold,game.foes.reduce((s,e)=>s+e.hp,0)]);
 }
}
({states,writes,changes,target})
`,{document:{getElementById:()=>el,createElement:()=>el},
 resetReads(){previous=reads;reads=0},countReads:()=>({previous,earlier:reads})});
console.log(JSON.stringify(replay));
"""


def trace(page, expected_states):
    result = subprocess.run(["node", "-", page, SAMPLER], input=REPLAY.encode(), capture_output=True, check=True)
    data = json.loads(result.stdout)
    check(data["states"] == expected_states, "seeded replay differs from measured game states")
    return {key: data[key] for key in ("writes", "changes", "target")}


def replay(page, expected_states):
    return trace(page, expected_states)["writes"]


def compare(old, new, peak):
    check(len(old) == len(new) == 60 and 0 < peak < 59, "only one complete wave per version")
    gaps = [[b["raf"] - a["raf"] for a, b in pairwise(r)] for r in (old, new)]
    check(all(g > 0 for row in gaps for g in row), "invalid callback order")
    out = {}
    for name, frames, row in zip(BUILDS, (old, new), gaps):
        late = [i for i, g in enumerate(row) if g > 19]
        adjacent = (peak-1, peak)
        out[name] = dict(
            late=len(late), over25=sum(g > 25 for g in row),
            shortStart=sum(frames[i]["ms"] <= 2 for i in late),
            excess=sum(row[i]-19 for i in late),
            nearExcess=sum(max(row[i]-19, 0) for i in adjacent),
            peakMs=frames[peak]["ms"],
            uniquePeak=all(f["ms"] < frames[peak]["ms"] for i, f in enumerate(frames) if i != peak),
            lateStarts=[9131+i for i in late],
            nearGaps=[row[i] for i in adjacent])
    out["sameLateStarts"] = sorted(set(out["previous"]["lateStarts"]) & set(out["current"]["lateStarts"]))
    out["delta"] = out["current"]["excess"] - out["previous"]["excess"]
    return out


def batch(data, peak):
    samples = {n: blocks(data, "844x390", 4, n) for n in BUILDS}
    pairs = [compare(a, b, peak) for a, b in zip(*samples.values(), strict=True)]
    check(len(pairs) == 6, "expected six pairs")
    total = {"sameLateStarts": sum(len(r["sameLateStarts"]) for r in pairs)}
    for name in BUILDS:
        row = total[name] = {k: sum(p[name][k] for p in pairs) for k in
                             ("late", "over25", "shortStart", "excess", "nearExcess", "uniquePeak")}
        row["peakMs"] = [p[name]["peakMs"] for p in pairs]
        rest = [b["raf"] - a["raf"] for run in samples[name] for i, (a, b) in enumerate(pairwise(run))
                if i not in (peak-1, peak)]
        row.update(restP95=q(rest), restCount=len(rest), restExcess=row["excess"] - row["nearExcess"])
    return dict(order=data["order"], total=total, pairs=pairs)


def audit():
    check([digest(f) for f in [*PAGES, SAMPLER]] == PINS, "archived page or sampler changed")
    verifier = runpy.run_path(str(Path(__file__).with_name("rc-perf.py")))
    inputs = {file.relative_to(PERF["ROOT"]).as_posix(): pin for file, pin in zip([*PAGES, SAMPLER], PINS)}
    records, hashes = {}, {}
    for order in ("previous-first", "current-first"):
        folder = RC / "perf" / ("webkit-" + order)
        verifier["verify_pages"](folder, PAGES[1])
        raw, meta = folder / "battle.json", read(folder / "run.json")
        hashes[order] = digest(raw)
        check(inputs == meta["inputs"] and hashes[order] == meta["raw"], "raw data or inputs changed")
        d = records[order] = read(raw)
        PERF["audit_battle"](d, *PINS[:2], "webkit", crossing=True, expected_order=order)
    a, b = records.values()
    check(unique_windows(records) == 96 and all(a[k] == b[k] for k in ("version", "states", "crossings")),
          "WebKit batches differ or repeat")
    old, new = [replay(p, a["states"]) for p in PAGES]
    check(old == new, "different plant bed writes")
    hit, = [w for w in new if 9131 <= w["frame"] <= 9190]
    check(hit["frame"] == 9168 and hit["type"] == 38 and hit["slot"] == 32 and hit["age"] == .3
          and hit["previous"] == hit["earlier"] == 7, "unexpected bed cache transition")
    return dict(inputs=inputs, raw=hashes, writes=new,
                batches=[batch(d, hit["frame"]-9131) for d in records.values()])


def check_transition(previous, current):
    for item, misses in ((previous, True), (current, False)):
        check(len(item["target"]) == 1, "expected one frame 9168 draw for slot 32")
        hit = item["target"][0]
        check(hit["frame"] == 9168 and hit["slot"] == 32 and hit["type"] == 38
              and hit["age"] == .3 and hit["previous"] == hit["earlier"] == 7
              and hit["miss"] is misses and hit["added"] == int(misses), "unexpected bed cache transition")
    check([w["frame"] for w in previous["changes"]] == [7147]*5 + [9107]*2 + [9168]
          and all(w["added"] == 1 for w in previous["changes"]), "control bed sequence changed")
    changes = current["changes"]
    check(len(changes) == 1 and changes[0]["frame"] == 7147 and changes[0]["earlier"] == 0
          and changes[0]["cached"] == changes[0]["added"] == 45, "candidate atlas not fully built before reads")


def crossing_profile(data, view, wave):
    slots = [v["i"] % 60 for v in data["crossings"] if v["i"] // 60 == wave-3]
    check(len(set(slots)) == len(slots) > 1, "missing or repeated crossings")
    first = PERF["STARTS"][wave-3]
    row = dict(view=view, wave=wave, frames=[first+i for i in slots])
    for name in BUILDS:
        runs = blocks(data, view, wave, name)
        check(len(runs) == 6 and all(len(run) == 60 for run in runs), "missing crossing samples")
        by_slot = [[run[i]["ms"] for run in runs] for i in slots]
        # Drop one simulation position across all six pairs, not one noisy observation.
        row[name] = dict(p95=q(sum(by_slot, [])), msBySlot=by_slot,
                         withoutSlot=[q(sum(by_slot[:i]+by_slot[i+1:], [])) for i in range(len(slots))])
    row["deltaWithoutSlot"] = [round(b-a, 3) for a, b in zip(
        row["previous"]["withoutSlot"], row["current"]["withoutSlot"], strict=True)]
    return row


def audit_r2():
    import rc_revision as r2
    verifier = importlib.import_module("rc-perf")
    check([digest(f) for f in [PAGES[0], r2.PAGE, SAMPLER]] == [PINS[0], r2.PIN, PINS[2]],
          "wrong R2 page, control or sampler")
    # Run the same checks as the serial timing report, including the injected
    # pages, simulation fields, order and unique callback windows.
    prior = verifier.RC
    try:
        verifier.RC = r2.RC
        records, evidence, windows = verifier.audit(r2.RC / "perf", r2.PAGE)
    finally:
        verifier.RC = prior
    edge = records["chromium-current-first"]
    previous, current = [trace(p, edge["states"]) for p in (PAGES[0], r2.PAGE)]
    check_transition(previous, current)
    return dict(evidence=evidence, windows=windows, previous=previous, current=current,
                crossings=[crossing_profile(edge, view, wave) for view in PERF["VIEWS"] for wave in (3, 4)],
                batches=[batch(records["webkit-"+order], 9168-9131) for order in ("previous-first", "current-first")])


def markdown_r2(data):
    import rc_revision as r2
    lines = ["# 3.2.0 R2 跨价帧和 WebKit 长回调", "",
             f"[R2](../release/萌芽保卫战.html) `{r2.PIN}` 与 [3.1.0](../../rc320/before/萌芽保卫战.html) "
             f"按[独立采样报告](../perf/summary.md)复算 {data['windows']} 个不重复窗口。所有差值均为 R2 减旧版，单位为毫秒。", "",
             "## Edge 跨价帧", "",
             "每批 6 对。逐个移除同一模拟帧在两版全部 6 对中的记录，再计算其余跨价帧的合并 P95。"
             "这些重叠子样本只用于检查敏感度。", "",
             "| 视口 | 波 | 跨价帧号 | 旧版 → R2 跨价 P95 | 依次移除各帧后的 P95 差 |",
             "|---|---:|---|---|---|"]
    for row in data["crossings"]:
        removed = "、".join(f"{x:+g}" for x in row["deltaWithoutSlot"])
        lines.append(f"| {row['view']} | {row['wave']} | {'、'.join(map(str,row['frames']))} | "
                     f"{row['previous']['p95']} → {row['current']['p95']} | {removed} |")
    lines += ["", "## WebKit 横屏第四波", "",
              "在 Node 中用两版原关卡和种植分支重放，逐帧核对 120 帧的 12 项状态。模拟上下文只计数并假设插图已加载。"
              "旧版在第 9168 帧第 8 次取图前补画第 4 行第 6 列蒲公英底座。R2 在第 7147 帧预热时首次取图前已画完 45 格，"
              "第 9168 帧直接命中。计时窗口未包含预生成的成本。", "",
              "| 首对顺序 | 版本 | 9168 独占最高耗时 | 9168 耗时范围 | >19 次数 | 其中起点耗时 ≤2 | 总超额 | 邻接超额 | 其余间隔 P95 |",
              "|---|---|---:|---|---:|---:|---:|---:|---:|"]
    details = []
    for row in data["batches"]:
        label = "先旧版" if row["order"] == "previous-first" else "先 R2"
        total = row["total"]
        for key, version in zip(BUILDS, ("旧版", "R2")):
            m = total[key]
            lines.append(f"| {label} | {version} | {m['uniquePeak']}/6 | {min(m['peakMs'])}–{max(m['peakMs'])} | "
                         f"{m['late']} | {m['shortStart']} | {m['excess']:g} | {m['nearExcess']:g} | {m['restP95']} |")
        old, new = (total[k] for k in BUILDS)
        details.append(f"- {label}批次总超额差 {new['excess']-old['excess']:+g}，移除邻接后为 "
                       f"{new['restExcess']-old['restExcess']:+g}。两版同一对、同一帧均超 19 ms 的间隔有 {total['sameLateStarts']} 个。")
    lines += ["", "各批每版 354 个间隔，超额仅累计严格超过 19 ms 的部分。邻接为 9167→9168 与 9168→9169，"
              "排除这 12 个间隔后，每版每批剩余 342 个，未跨缺口拼接。", "", *details, "",
              "提交耗时覆盖更新与绘制。两版还存在其他代码差异，无法将耗时变化单独归因于底座缓存。"
              "本次未测 GPU、系统调度或真机帧率。", "",
              "[逐对长间隔、跨价及缓存读写记录](summary.json) · 只读复算 `python -B -X utf8 qa/rc_tail.py --r2`", ""]
    return "\n".join(lines)


def markdown(data):
    lines = ["# WebKit 第四波横屏的提交峰值和长回调", "",
             "仅分析 [3.2.0 原候选](../release/萌芽保卫战.html) " + PINS[1] + "。"
             "对照页是 3.1.0。使用[已保存的两批计时](../perf/summary.md)，未重新采样。"
             "每批 6 对，首对顺序相反，其余交替。只配对相同批次、相同对号、相同模拟帧的间隔起点。", "",
             "## 蒲公英底座何时写回", "",
             "用 Node 在两版归档页运行原采集脚本的关卡逻辑及 drawGarden、drawPlantBed 分支。"
             "绘图上下文仅计数，假设插图已加载。逐一核对两波 120 帧各 12 个状态字段。"
             "两版在预热结束后仅第 9168 帧新增底座，位置为第 4 行第 6 列的蒲公英。"
             "此时株龄达到 0.3 秒，前一帧及本帧写入前已分别从同一画布取图 7 次。"
             "这是缓存读写顺序的离线重放，没有记录 GPU 或具体图层耗时。", "",
             "| 批次 | 版本 | 9168 独占峰值 | 该帧耗时 ms | >19 ms | 其中起点提交 ≤2 ms | 总超额 ms | 邻接超额 ms | 其余间隔 P95 ms |",
             "|---|---|---:|---:|---:|---:|---:|---:|---:|"]
    details = []
    for batch_row in data["batches"]:
        label = "先旧版" if batch_row["order"] == "previous-first" else "先候选"
        total = batch_row["total"]
        for key, version in zip(BUILDS, ("旧版", "候选")):
            row = total[key]
            lines.append(f"| {label} | {version} | {row['uniquePeak']}/6 | "
                         f"{min(row['peakMs'])}–{max(row['peakMs'])} | {row['late']} | {row['shortStart']} | "
                         f"{row['excess']} | {row['nearExcess']} | {row['restP95']} |")
        diffs = [r["delta"] for r in batch_row["pairs"]]
        rest = total["current"]["restExcess"] - total["previous"]["restExcess"]
        details.append(f"- {label}批次每对超额差依次为 " + "、".join(f"{v:+d}" for v in diffs) +
                       f" ms，共 {sum(diffs):+d} ms。排除邻接后为 {rest:+d} ms。"
                       f"两版同对同帧均超过 19 ms 的有 {total['sameLateStarts']} 个。")
    lines += ["", "每版每批 354 个间隔，超额逐个累计严格超过 19 ms 的部分。邻接仅含 9167→9168 和 "
              "9168→9169 两个间隔，每批移去 12 个，剩余 342 个，未跨缺口拼接。差值按候选减旧版计算。", "",
              *details, "", "两批在排除邻接间隔后仍反向。第 9168 帧是稳定的提交峰值，无法解释大多数回调长尾。"
              "可单独对照每格独立缓存和共享画布，验证读后写对提交峰值的影响。回调长尾还需独立记录合成及调度时间，"
              "现有数据无法区分，也无法推断真机表现。", "",
              "[逐对长间隔、缓存写入和来源哈希](summary.json) · 只读复算 `python -B -X utf8 qa/rc_tail.py`", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--r2", action="store_true", help="audit the independent second candidate")
    args = parser.parse_args()
    if args.r2:
        import rc_revision as r2
        OUT = r2.RC / "tail"
    data = audit_r2() if args.r2 else audit()
    if args.write:
        OUT.mkdir(exist_ok=True)
    for name, content in [("summary.json", json.dumps(data, ensure_ascii=False, indent=2) + "\n"),
                          ("summary.md", markdown_r2(data) if args.r2 else markdown(data))]:
        target = OUT / name
        if args.write and not target.exists():
            with target.open("xb") as stream:
                stream.write(content.encode())
        check(target.read_bytes() == content.encode(), f"report changed: {name}")
    print("Verified two archived WebKit batches and 120 replayed states per build.")
