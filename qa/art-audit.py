"""Recompute archived evidence and optionally compare a packaged build. Requires Pillow."""
from base64 import b64decode
from collections import Counter
from hashlib import sha256
from pathlib import Path
from statistics import median
import json
import os
import re

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

ROOT = Path(__file__).resolve().parents[1]
Z = ROOT / os.environ.get('ART_SNAPSHOT_DIR', '.build/zinnia')
PREVIOUS = ROOT / os.environ.get('ART_PREVIOUS_DIR', '.build/yarrow')
OUT = ROOT / os.environ.get('ART_OUT_DIR', '.build/aster/art')
PAGE = ROOT/os.environ['ART_PAGE'] if os.environ.get('ART_PAGE') else None
RELEASE = ROOT/os.environ['ART_RELEASE_DIR'] if os.environ.get('ART_RELEASE_DIR') else None
REPLAY = ROOT/os.environ['ART_REPLAY_DIR'] if os.environ.get('ART_REPLAY_DIR') else None
CONTROL = ROOT/os.environ['ART_CONTROL_DIR'] if os.environ.get('ART_CONTROL_DIR') else None
BASE = ROOT/os.environ['ART_BASE_DIR'] if os.environ.get('ART_BASE_DIR') else None
ENGINES = ('chromium', 'webkit')
FOCUS = ('plant-peashooter', 'zombie-giant', 'plant-snowpea')
ARCHIVE = sha256((Z/'check/萌芽保卫战.html').read_bytes()).hexdigest()
BUILD = os.environ.get('ART_BUILD_SHA256', ARCHIVE)


def load(p):
    return json.loads(p.read_text('utf-8-sig'))


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def image(p, expected=None):
    if expected:
        assert digest(p) == expected, p.name
    with Image.open(p) as im:
        return im.convert('RGB')


def delta(a, b):
    assert a.size == b.size
    r, g, b = ImageChops.difference(a, b).split()
    return ImageChops.lighter(r, ImageChops.lighter(g, b))


def css(im, dpr):
    return im.resize(tuple(round(n/dpr) for n in im.size), Image.Resampling.LANCZOS)


def count(im, threshold):
    return sum(im.histogram()[threshold+1:])


def sample_ratio(row):
    return row['strong'] / row['visible']


def check_pose(sample, measurement, pose, full, region):
    assert sample['compare'] == pose
    on, off = (image(Z/pose[k], pose[k+'Hash']) for k in ('on', 'off'))
    shot = full.crop(region)
    area = on.width * on.height
    assert area == sample['areaPixels']
    similarity = 1 - count(delta(shot, on), 24)/area
    assert similarity > .99 and round(similarity, 5) == pose['similarity']
    raw = delta(on, off)
    assert abs(count(raw, 24)-sample['visible']) <= area*.01
    diff = delta(css(on, 1.5), css(off, 1.5))
    top = diff.crop((0, 0, diff.width, diff.height//3))
    assert diff.size == (pose['w'], pose['h'])
    assert pose['n'] == count(diff, 24) and pose['strong'] == count(diff, 60)
    assert measurement == dict(css=list(diff.size), strong=pose['strong'], visible=pose['n'],
                               topVisible=count(top, 24), topStrong=count(top, 60))


def check_legacy(build):
    docs = {name: load(Z/(name+'.json')) for name in
            ('matte', 'art-assessment', 'art-review', 'contrast', 'decisions', 'edge-sensitivity')}
    assert all(v['build'] == build for v in docs.values())
    assert all(docs[n]['humanReview'] is False for n in ('matte', 'art-assessment', 'decisions'))
    review = (Z/'art-review.html').read_text('utf8')
    blank = load(OUT/'blank-review.json')
    assert blank['build'] == build and blank['reviewHash'] == digest(Z/'art-review.html')
    assert set(blank['engines']) == set(ENGINES)
    for check in blank['engines'].values():
        assert check['emptyNotes'] == check['pending'] == check['exported'] == 24
    def embedded(name):
        return json.JSONDecoder().raw_decode(review.split('const '+name+'=', 1)[1])[0]
    markup = (Z/'decisions.md').read_text('utf8').splitlines()
    rows = docs['decisions']['rows']
    edges = docs['matte']['results']
    assert embedded('decisions') == rows and embedded('edges') == edges
    entries = embedded('entries')
    details = docs['art-review']['details']
    assessments = docs['art-assessment']['records']
    for records in (entries, details, assessments):
        assert len(records) == 24 and {r['key'] for r in records} == set(rows)
    assert Counter(r['decision'] for r in rows.values()) == {'保留':20, '已调整':1, '复核':3}
    assert {k for k, v in rows.items() if v['decision']=='复核'} == set(FOCUS)
    assert (Z/'medal.png').is_file() and 'medal.png' in review
    html = (Z/'check/萌芽保卫战.html').read_text('utf8')
    pattern = r'data-clay="([\w-]+)" src="data:image/webp;base64,([^"]+)"'
    art = re.findall(pattern, html)
    assert len(art) == 24 and set(dict(art)) == set(edges) == set(rows)
    if PAGE:
        assert digest(PAGE) == BUILD
        assert sorted(re.findall(pattern, PAGE.read_text('utf8'))) == sorted(art), 'replay assets differ'
    for k, payload in art:
        assert sha256(b64decode(payload, validate=True)).hexdigest() == edges[k]['webp']
        assert digest(Z/'check/src/art'/(k+'.webp')) == edges[k]['webp']
        assert digest(ROOT/'assets-art'/(k+'.jpg')) == edges[k]['jpg']
        if not edges[k].get('background'):
            mask = image(Z/'matte'/(k+'.png'))
            assert mask.size == tuple(edges[k]['size'])
            palette = mask.getcolors(mask.width*mask.height)
            assert sum(n for n, color in palette if color==(255,0,115)) == edges[k]['white']
    frames = {e: load(Z/f'art-{e}/art.json') for e in ENGINES}
    assert all(v['sha256']==build and v['engine']==e and not v['errors'] for e,v in frames.items())
    cuts = poses = 0
    for item in entries:
        k = item['key']
        d = rows[k]
        rec = next(r for r in assessments if r['key']==k)
        original = next(r for r in details if r['key']==k)
        assert item['title'] == rec['title'] == d['title'] == original['title']
        assert item['original'] == original['original'] == edges[k]['webp']
        assert item['note'] == rec['note'] and item['priority'] == rec['priority']
        actor = k.startswith(('plant-', 'zombie-'))
        metrics = rec['measurements']
        for e, frame in frames.items():
            samples = item['samples'][e]
            assert len(samples) == len(original['samples'][e]) == (2 if actor else 1)
            for i, s in enumerate(samples):
                assert original['samples'][e][i].items() <= s.items()
                scene = s['scene']
                assert s['path']==f'details/{k}-{e}-{scene}.png' and s['source']==f'art-{e}/{scene}.png'
                full = image(Z/s['source'], s['sourceHash'])
                cropped = image(Z/s['path'], s['hash'])
                assert delta(cropped, full.crop(s['area'])).getbbox() is None, s['path']
                cuts += 1
                if actor:
                    assert scene == ('day','night-landscape')[i]
                    exposure = next(a for a in frame['exposure'][scene] if a['key']==k)
                    assert (s['visible'],s['areaPixels'],s['noise']) == tuple(exposure[t] for t in ('visible','area','noise'))
                    box = exposure['box']
                else:
                    assert scene == frame['regions'][k]['scene']
                    box = frame['regions'][k]['box']
                physical = [round(v*1.5) for v in box]
                l,t,r,b = physical
                x,y,u,v = s['area']
                assert 0 <= x <= l < r <= u <= full.width and 0 <= y <= t < b <= v <= full.height
                if actor:
                    poses += 1
                    check_pose(s, metrics[e][i], docs['contrast']['rows'][k][e][scene], full, physical)
                else:
                    size = [round(box[i+2]-box[i],1) for i in (0,1)]
                    gray = round(ImageStat.Stat(full.crop(physical).convert('L')).stddev[0],1)
                    assert metrics[e] == dict(css=size,grayStd=gray)
                    if k=='icon-coin':
                        coin = docs['decisions']['coin'][e]
                        before = image(PREVIOUS/f'art-{e}/reward.png').crop(physical)
                        assert coin['box']==physical and coin['after']==gray
                        assert coin['before']==round(ImageStat.Stat(before.convert('L')).stddev[0],1)
        if actor:
            signal = ' / '.join(f'{min(sample_ratio(v[i]) for v in metrics.values()):.1%}' for i in (0,1))
            assert d['impact'] == str(max(t['over12'] for t in docs['edge-sensitivity']['rows'][k]['tests'])) + ' px'
        elif k=='icon-coin':
            signal = '，'.join(f"{e} {m['before']} → {m['after']}" for e,m in docs['decisions']['coin'].items())
        else:
            signal = ' × '.join(map(str, metrics['chromium']['css'])) + ' CSS px'
        assert d['signal']==signal, k
        link = item['samples']['chromium'][0]['path']
        assert f"| [{d['title']}]({link}) | {d['decision']} | {signal} | {d['impact']} | {d['note']} |" in markup
    assert cuts == 80 and poses == 64
    return rows, dict(items=len(rows), crops=cuts, comparisons=poses, blankReview=blank)


def compare_exposure(archive, current, repeats):
    """Retain archive differences only if both independent replays match exactly."""
    assert len(repeats) == 2, 'both replays required'
    assert all(row == current for row in repeats), 'replay exposure mismatch'
    assert set(archive) == set(current) == {'day', 'night-landscape'}, 'scene coverage'
    differences = []
    for scene, rows in archive.items():
        assert len(rows) == len(current[scene]) == len({r['key'] for r in rows}) == 16, 'actor coverage'
        for a, b in zip(rows, current[scene]):
            assert {**a, 'visible': 0} == {**b, 'visible': 0}, 'geometry or noise changed'
            assert b['noise'] == 0 and .08*b['area'] < b['visible'] <= b['area'], 'unstable or hidden'
            if a['visible'] != b['visible']:
                differences.append(dict(scene=scene, key=b['key'], archived=a['visible'], current=b['visible']))
    return differences


def check_replay(directory, build):
    assert BASE and CONTROL and REPLAY, 'specify ART_BASE_DIR, ART_CONTROL_DIR and ART_REPLAY_DIR'
    previous = load(directory/'pair.json')['previous']
    assert previous != build and load(BASE/'pair.json')['current'] == previous
    assert digest(BASE/'apk.html') == digest(BASE/'ipa.html') == previous
    source = directory/'art-chromium'
    assert len({p.resolve() for p in (source, BASE/'art-chromium', REPLAY, CONTROL)}) == 4
    actual = load(source/'art.json')
    archived = load(Z/'art-chromium/art.json')
    saved = load(BASE/'art-chromium/art.json')
    assert saved == {**archived, 'sha256': previous}, 'baseline manifest changed'
    copies, proof = [], []
    for folder, expected in ((REPLAY, previous), (CONTROL, build)):
        data = load(folder/'art.json')
        assert data == {**actual, 'sha256': expected}, 'replay manifest mismatch'
        copies.append(data['exposure'])
        frames = {}
        for name in ('menu','day','day-portrait','day-square','night-landscape'):
            file = name+'.png'
            assert delta(image(folder/file), image(source/file)).getbbox() is None, file
            frames[file] = digest(folder/file)
        proof.append(dict(build=expected, manifest=digest(folder/'art.json'), frames=frames))
    drift = compare_exposure(archived['exposure'], actual['exposure'], copies)
    return dict(previous=previous, captures=proof, differences=drift)


def check_release(directory, build):
    """Match the same packaged shots and regions, retaining every nonzero RGB difference."""
    for name in ('apk.html', 'ipa.html'):
        assert digest(directory/name) == build, name
    entries = load(Z/'art-review.json')['details']
    replay = check_replay(directory, build) if any((BASE, CONTROL, REPLAY)) else None
    samples = []
    for e in ENGINES:
        path = f'art-{e}/art.json'
        manifest = load(directory/path)
        archive = load(Z/path)
        assert manifest['engine'] == e and manifest['sha256'] == build and not manifest['errors'], path
        for key in ('assets', 'used', 'dom', 'regions'):
            assert manifest[key] == archive[key], f'{e}: {key} changed; review source measurements'
        if e != 'chromium' or replay is None:
            assert manifest['exposure'] == archive['exposure'], f'{e}: exposure changed; review source measurements'
        frames = {}
        for item in entries:
            for s in item['samples'][e]:
                src = s['source']
                if src not in frames:
                    frame = image(directory/src)
                    with Image.open(Z/src) as reference:
                        assert frame.size == reference.size, src
                    frames[src] = frame, digest(directory/src)
                frame, frame_hash = frames[src]
                before = image(Z/s['path'], s['hash'])
                after = frame.crop(s['area'])
                diff = delta(before, after)
                left, top = s['area'][:2]
                box = diff.getbbox()
                bounds = [v+offset for v,offset in zip(box, (left,top,left,top))] if box else None
                samples.append(dict(
                    key=item['key'], engine=e, scene=s['scene'], area=s['area'], source=src,
                    sourceHash=frame_hash, archiveCropHash=s['hash'], bounds=bounds,
                    pixels=diff.width*diff.height, changed=count(diff,0), over24=count(diff,24),
                    maxDelta=diff.getextrema()[1], grayStd=[round(ImageStat.Stat(im.convert('L')).stddev[0], 4)
                                                           for im in (before, after)]))
                if box:
                    x,y,r,b = box
                    region = (max(0,x-12), max(0,y-12), min(diff.width,r+12), min(diff.height,b+12))
                    plates = (before, after, diff.point(lambda v:min(255, v*8)).convert('RGB'))
                    w,h = region[2]-region[0], region[3]-region[1]
                    sheet = Image.new('RGB',(3*w+8,h),'#264856')
                    for i,plate in enumerate(plates):
                        sheet.paste(plate.crop(region), (i*(w+4),0))
                    samples[-1]['comparison'] = f'delta-{e}-{item["key"]}-{s["scene"]}.png'
                    sheet.save(OUT/samples[-1]['comparison'])
    assert len(samples) == 80
    result = dict(build=build, identical=sum(s['changed']==0 for s in samples), samples=samples)
    if replay:
        result['replay'] = replay
    return result


def release_notes(result, decisions):
    links = Path(os.path.relpath(RELEASE, OUT)).as_posix()
    samples = result['samples']
    lines = [
        '## 本版安装包与存档的逐项对照', '',
        f'APK 与 IPA 提取的网页哈希均为 `{result["build"]}`。两端的素材清单和投影框与存档一致。'
        f'按存档取样范围对比本版截图，{len(samples)} 个取样区中有 {result["identical"]} 个区域逐像素一致。'
        '范围使用整张截图的设备像素坐标，右下界不含在内。亮度标准差取整个取样区。', '']
    if result.get('replay'):
        replay = result['replay']
        lines += [
            f"Chromium 的 32 项显隐读数与存档有 {len(replay['differences'])} 项不同。WebKit 的读数与存档一致。",
            f"以同机重放前版 {replay['previous'][:8]} 和隔离重放本版交叉检查，Chromium 两次重放的全部显隐读数、菜单及四幅战场 RGB 都与本版一致。奖励与多人画面单独列差。", '',
            '| 场景 | 角色 | 存档显隐像素 | 本版显隐像素 |', '|---|---|---|---|',
            *(f"| {r['scene']} | {decisions[r['key']]['title']} | {r['archived']} | {r['current']} |" for r in replay['differences']), '']
    for s in samples:
        if s['changed']:
            name = decisions[s['key']]['title']
            before, after = s['grayStd']
            lines.append(f'- [{s["engine"]} · {name}]({links}/{s["source"]})，范围 {s["bounds"]}。'
                         f'{s["pixels"]} 个像素中有 {s["changed"]} 个发生变化，{s["over24"]} 个像素的最大通道差超过 24，'
                         f'最大差值 {s["maxDelta"]}。亮度标准差 {before} → {after}。'
                         f'[从左到右查看存档、本版与放大 8 倍的通道差]({s["comparison"]})。')
    lines.extend(['', '取样区包括叠加图层。差异仍需看图判断。未取样区域不在比对范围内。', ''])
    return lines


def check_pairs(build):
    data = load(OUT/'pairs.json')
    assert data['build']==build
    expected = {(e,w,k,c,lv) for e in ENGINES for w in (390,844) for k in FOCUS for c in (3,4) for lv in (1,6)}
    bounds = {}
    light = {}
    mask = image(Z/'matte/plant-snowpea.png')
    stem = [(162 if y==196 else 161,y) for y in range(196,232)]
    assert [(x,y) for y in range(196,232) for x in (161,162) if mask.getpixel((x,y))==(255,0,115)] == stem
    snow = Image.open(Z/'check/src/art/plant-snowpea.webp').convert('RGBA')
    assert median(snow.getpixel(p)[3] for p in stem)==110
    assert all(snow.getpixel((x-3,y))[3]>=225 for x,y in stem)
    for row in data['rows']:
        e,w,k,c,lv = (row[n] for n in ('engine','width','key','col','level'))
        expected.remove((e,w,k,c,lv))
        assert row['height']=={390:844,844:390}[w] and row['ratio']==2 and row['map']==(0 if lv==1 else 1)
        assert bounds.setdefault((e,w,k,c), row['bounds'])==row['bounds']
        l,t,r,b = row['bounds']
        assert 0 <= l < r <= 2*w and 0 <= t < b <= 2*row['height']
        pictures = {}
        assert set(row['files']) == ({'on','off','control','variant'} if k=='plant-snowpea' else {'on','off'})
        for name, f in row['files'].items():
            assert f['file']==f'{e}-{w}-{k}-{c}-{lv}-{name}.png'
            pictures[name] = image(OUT/f['file'], f['hash'])
            assert pictures[name].size==(r-l,b-t)
        scaled = {name:css(im,2) for name,im in pictures.items()}
        row['backgroundLuma'] = round(ImageStat.Stat(pictures['off'].convert('L')).mean[0], 1)
        light.setdefault((e,w,k,lv), {})[c] = row['backgroundLuma']
        diff = delta(scaled['on'], scaled['off'])
        row.update(css=list(diff.size), strong=count(diff,60),visible=count(diff,24))
        assert 0 < row['strong'] <= row['visible']
        if k=='plant-snowpea':
            native = delta(pictures['control'], pictures['variant'])
            if native.getbbox():
                assert native.getbbox()[2] <= native.width/2, 'stem is expected left of centre after mirroring'
            low = delta(scaled['control'], scaled['variant'])
            row.update(stemNativeMax=native.getextrema()[1], stemCssMax=low.getextrema()[1],
                       stemOver12=count(low,12), controlMax=delta(pictures['control'], pictures['on']).getextrema()[1])
    assert not expected and len(bounds)==24
    assert all(cols[3] < cols[4] for cols in light.values()), 'dark and light labels do not match the hidden poses'
    return data['rows']


def make_sheet(decisions, pairs):
    sheet = Image.new('RGB',(1130,1060),'#10232d')
    draw = ImageDraw.Draw(sheet)
    def label(x,y,text,size=18,color='#eaf5ee'):
        font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',size)
        draw.text((x,y), text, font=font, fill=color)
    label(28,18,'萌芽保卫战    /    明暗草格对照',28)
    label(28,64,'固定第 3 行　·　日夜同姿态　·　图为 CSS 尺寸 2 倍放大　·　数字为强差占比　·　未做真人判定',18,'#99d9bd')
    for i, (w,c) in enumerate(((844,3),(844,4),(390,3),(390,4))):
        x = 180+i*236
        label(x,111,('横屏' if w==844 else '竖屏')+' · '+('暗格' if c==3 else '亮格')+'   日 / 夜')
    for i, k in enumerate(FOCUS):
        for j, e in enumerate(ENGINES):
            y = 150+148*(2*i+j)
            draw.rounded_rectangle((20,y,1110,y+139),radius=10,fill='#183441' if j==0 else '#15303b')
            label(32,y+40,decisions[k]['title'],20)
            label(32,y+76,e.title(),16,'#99d9bd')
            for r in pairs:
                if (r['key'],r['engine'])!=(k,e):
                    continue
                x = 207 + (r['width']==390)*472 + (r['col']==4)*236 + (r['level']==6)*112
                im = css(image(OUT/r['files']['on']['file']),2)
                size = tuple(p*2 for p in im.size)
                assert size[0] <= 112 and size[1] <= 104
                tile = im.resize(size,Image.Resampling.NEAREST)
                sheet.paste(tile,(x-tile.width//2,y+54-tile.height//2))
                label(x-23,y+106,f'{sample_ratio(r):.1%}',16)
    sheet.save(OUT/'pairs.png')


def report(decisions, counts, pairs, release=None):
    make_sheet(decisions, pairs)
    audit = dict(build=BUILD, decisionBuild=ARCHIVE, humanReview=False, checked=counts, decisions=decisions,
                 matchedDayNightPairs=len(pairs)//2, samples=pairs)
    if release:
        audit['release'] = release
    (OUT/'audit.json').write_text(json.dumps(audit, ensure_ascii=False, indent=2), 'utf8')
    links = Path(os.path.relpath(Z, OUT)).as_posix()
    source = '同一份指定网页' if PAGE else '各自的安装包网页快照'
    setup = []
    for key,path in (('ART_SNAPSHOT_DIR',Z), ('ART_PREVIOUS_DIR',PREVIOUS), ('ART_OUT_DIR',OUT),
                     ('ART_PAGE',PAGE), ('ART_RELEASE_DIR',RELEASE), ('ART_BASE_DIR', BASE),
                     ('ART_REPLAY_DIR', REPLAY), ('ART_CONTROL_DIR', CONTROL)):
        if os.environ.get(key):
            rel = path.resolve().relative_to(ROOT).as_posix().replace("'", "''")
            setup.append(f"$env:{key}='{rel}'")
    if PAGE:
        setup.append(f"$env:ART_BUILD_SHA256='{BUILD}'")
    lines = [
        '# 三项角色美术复核与 24 项证据检查', '',
        f'三项日夜采样来自网页 `{BUILD}`。24 项技术意见及评审页来自存档网页 `{ARCHIVE}`。未填写真人判定，未修改游戏素材。', '',
        f'[日夜图板](pairs.png) · [逐项评审页]({links}/art-review.html) · [完整读数与像素文件](audit.json)', '',
        '在两种引擎的全新离线上下文中切换两套截图。每次均有 24 项待判定，备注为空，导出的 24 项也全部待判定且无备注。详见[空白栏检查](blank-review.json)。', '',
        '24 项插画在网页内嵌 WebP、存档资源和判定表间一一匹配，JPEG 原稿与登记哈希一致。80 张裁切逐像素对应整图，64 组角色显隐对照可复算。复核 3 项、已调整 1 项、建议保留 20 项。原评分来自两种视口，不宜单凭日夜差异推断草地影响。', '',
        *(release_notes(release, decisions) if release else []),
        '## 同一尺寸与姿态下的明暗草格', '',
        f'Edge 和 WebKit 读取{source}，DPR 2，固定第 3 行第 4、5 列。隐藏角色后第 4 列取样区平均亮度均低于第 5 列，分别记为暗格与亮格。使用第 1 关日景、第 6 关夜景。每个角色单独显示、隐藏、恢复，24 对日夜投影边界一致。画面按 CSS 尺寸缩小，比较各像素最大 RGB 通道差，强差占比取差值超过 60 的像素数除以超过 24 的像素数。表中区间覆盖两端和两种屏幕方向。', '',
        '| 角色 | 日间暗格 | 日间亮格 | 夜间暗格 | 夜间亮格 |', '|---|---|---|---|---|']
    for k in FOCUS:
        ranges = []
        for lv in (1,6):
            for col in (3,4):
                vals = [sample_ratio(r) for r in pairs if (r['key'],r['level'],r['col'])==(k,lv,col)]
                ranges.append(f'{min(vals):.1%}–{max(vals):.1%}')
        lines.append('| '+decisions[k]['title']+' | '+' | '.join(ranges)+' |')
    snow = [r for r in pairs if r['key']=='plant-snowpea']
    lines.extend(['',
        '单发射手优先看竖屏日间炮口和茎叶。巨型敌人优先看夜间亮格肩臂，不能把单格读数套用到所有夜间草格。静态单角色样本无法覆盖动态遮挡或真人辨识。', '',
        '寒冰射手原稿右侧 36 个近白候选像素在战场镜像后位于左侧。另用两份内存 PNG 对照，试验副本仅将这 36 点的 RGB 替换成向内 3 像素的色值，保留透明度。'
        f'16 次采样中，单次最多 {max(r["stemOver12"] for r in snow)} 个 CSS 像素通道差超过 12，最大差为 {max(r["stemCssMax"] for r in snow)}。'
        f'PNG 对照和实际 WebP 渲染的设备像素最大通道差为 {max(r["controlMax"] for r in snow)}，因此该试验只反映 PNG 副本的局部敏感性，不能判定实际素材需要削边。', '',
        '## 逐项技术意见与取样出处', '',
        '角色读数取存档日景与夜景的双引擎较低强差占比，金币为调整前后的亮度标准差，其他项目为投影尺寸。点击项目名可查看取样图。', '',
        '| 项目 | 原有技术意见 | 已复算读数 | 判定依据 |', '|---|---|---|---|'])
    links_by_key = {r['key']:r['samples']['chromium'][0]['path'] for r in load(Z/'art-review.json')['details']}
    for k,d in decisions.items():
        lines.append(f"| [{d['title']}]({links}/{links_by_key[k]}) | {d['decision']} | {d['signal']} | {d['note']} |")
    lines.extend(['','## 在项目根目录复现', '',
        '仅复算已有数据时设置下列环境变量并跳过 node 命令。重新采样会更新本目录的 PNG 和 pairs.json。需要本机 Edge、Playwright、WebKit、Pillow 和微软雅黑。', '',
        '~~~powershell', '$env:PLAYWRIGHT_BROWSERS_PATH=(Resolve-Path .build/webkit-check/browsers).Path',
        *setup, 'node qa/art-pairs.cjs', 'python -B -X utf8 qa/art-audit.py', '~~~', ''])
    (OUT/'review.md').write_text('\n'.join(lines),'utf8')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run without -O to enable audit checks')
    assert PAGE or BUILD == ARCHIVE, 'Specify ART_PAGE to replay a distinct build'
    if PAGE:
        assert OUT.resolve() != ROOT/'.build/aster/art', 'Specify a separate output directory'
    for name in ('apk.html','ipa.html'):
        assert digest(Z/name) == ARCHIVE, name
    decisions, counts = check_legacy(ARCHIVE)
    pairs = check_pairs(BUILD)
    release = check_release(RELEASE, BUILD) if RELEASE else None
    report(decisions, counts, pairs, release)
    if release:
        print('RGB-identical crops:', release['identical'], '/', len(release['samples']))
    print(counts, len(pairs), 'poses', BUILD[:8])
