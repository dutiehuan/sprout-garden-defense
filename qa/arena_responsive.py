"""Rebuild the CSS-only candidate in memory and replay archived browser observations."""
import argparse
import hashlib
import json
import math

from PIL import Image

if __package__:
    from . import arena_layout as layout
else:
    import arena_layout as layout

ROOT, check, read = layout.ROOT, layout.check, layout.read
PAGE = '萌芽保卫战-四人战场.html'
CSS = ROOT/'qa/arena-responsive.css'
FIRST = '0d83843410c9'
LEFT = [320, 550, 0, 0, 0]
COMPACT = [321, 400, 59, 34, 0]
WIDE = [844, 390, 0, 21, 47]
TALL = [390, 844, 47, 34, 0]
SMALL = [568, 320, 0, 21, 44]
TABLET = [768, 1024, 24, 20, 0]
PLAN = [[*spec, 0] for spec in layout.PLAN[5:11]] + [
    [320, 600, 47, 34, 0], [320, 601, 47, 34, 0], [390, 601, 47, 34, 0],
    [390, 601, 0, 34, 0], [360, 640, 24, 24, 0], [480, 320, 0, 18, 34],
    SMALL, TABLET, [1024, 768, 24, 20, 0], WIDE, TALL, SMALL, TABLET, COMPACT]
TURNS = dict(landscape=WIDE, portrait=TALL, small=SMALL, returned=TABLET)
INPUTS = ['qa/arena-drag.cjs', 'qa/arena-layout.cjs', 'tests/people-ui.cjs', 'src/people-screen.js']
ICE = '冰晶风暴'


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def verify_page(base, folder, css, name=PAGE):
    original = (ROOT/'萌芽保卫战.html').read_text('utf8')
    source = (ROOT/'src/people-battle.css').read_text('utf8')
    check(source == (base/'check/src/people-battle.css').read_text('utf8')
          and original.count(source) == 1, 'stylesheet source')
    expected = original.replace(source, source+'\n'+css.read_text('utf8')).encode()
    check((folder/name).read_bytes() == expected and digest(css)[:12] == folder.name,
          'page must differ only by the candidate stylesheet')
    return digest(folder/name)


def provenance(data, engine, folder, sha, page, earlier, css):
    check(data['engine'] == engine and data['version'] and data['errors'] == []
          and data['sha'] == sha and data['page'] == page and data['previous'] == earlier
          and data['css'] == digest(css) and data['script'] == digest(css.with_suffix('.cjs'))
          and data['sources'] == {f: digest(ROOT/f) for f in INPUTS}, 'capture provenance')
    shots = dict(left=LEFT, charge=COMPACT, portrait=TALL)
    shots['old-left' if 'before' in data else 'tablet'] = LEFT if 'before' in data else TABLET
    check(set(data['shots']) == {f'{engine}-{key}.png' for key in shots}, 'shot list')
    for tag, (w, h, *_) in shots.items():
        file = folder/f'{engine}-{tag}.png'
        check(digest(file) == data['shots'][file.name], 'screenshot hash')
        with Image.open(file) as im:
            check(im.format == 'PNG' and im.size == (2*w, 2*h), 'screenshot dimensions')
            im.verify()


def overlap(frame):
    a, b = frame['avatar'], frame['banner']
    return [max(0, min(a[i+2], b[i+2])-max(a[i], b[i])) for i in range(2)]


def geometry(frame, spec, edge, sync=False):
    w, h, top, bottom, side = spec
    f = frame
    check(f['size'] == [w,h] and f['safe'] == [top,bottom] and f['side'] == side
          and f['full'] is edge, 'viewport, insets or fullscreen')
    upper = layout.box(f['upper'], [0,0,w,h/2])
    check(upper[:3] == [0,0,w] and f['lower'] == [0,upper[3],w,h], 'arena coverage')
    hud = layout.box(f['hud'], upper)
    check(hud[:3] == [0,0,w] and hud[3] > top, 'HUD')
    if not sync:
        check(f['hudHeight'] == math.ceil(hud[3]) and f['canvas'] == [2*w,2*h], 'observer state')
    limits = [side,hud[3],w-side,upper[3]]
    l,t,r,b = layout.box(f['avatar'], limits)
    x,y = f['crystal']
    check(l < x < r and t < y < b, 'crystal outside avatar')
    if f['warning']:
        layout.box(f['banner'], limits)
        check(min(overlap(f)) == 0, 'warning over boss')
    rows = 2 if h >= 601 and w*5 <= 6*h else 1
    metrics = layout.choices(f['seats'], [side,upper[3],w-side,h-bottom], rows, h/2)
    q = min(seat['question'][1] for seat in f['seats'])
    check(q >= h/2 and not any(metrics['above']), 'question or answer above midline')
    return dict(height=b-t, button=metrics['height'], first=metrics['top'], questionGap=q-h/2)


def pair(row, spec, edge):
    a, b = row['sync'], row['settled']
    check(row['size'] == spec and row['issues'] == [], 'layout or glyph issues')
    geometry(a,spec,edge,True)
    stats = geometry(b,spec,edge)
    for key in ('seats','hud','upper','banner','warning','prompts','eventCount','swaps','locked','streaks','boss'):
        check(a[key] == b[key], 'reflow changed '+key)
    expected = [[p,j] for p in range(4) for j in range(3) for _ in layout.SAMPLES]
    check(row['replay'] == expected and all(type(n) is int for pt in row['replay'] for n in pt),
          'old coordinate changed owner')
    dy = b['avatar'][1]-a['avatar'][1]
    check(abs((b['crystal'][1]-a['crystal'][1])-dy) < .02, 'crystal drift')
    return dict(**stats, dy=dy, canvasLag=a['canvas'] != b['canvas'])


def old_points(row):
    """Geometric counterexample only. No DOM replay was recorded for the first draft."""
    check(row['size'] == TABLET, 'tablet control')
    outside = 0
    for first,last in zip(row['sync']['seats'], row['settled']['seats'], strict=True):
        for a,b in zip(first['buttons'],last['buttons'], strict=True):
            l,t,r,d = b['rect']
            for x,y,*_ in a['hits']:
                outside += int(not (l <= x <= r and t <= y <= d))
    return outside


def inputs(d, edge):
    check(len(d['events']) == 16, 'event count')
    for index,(source,sample) in enumerate([(d['charge'],0),(d['returned']['sync'],3)]):
        live = {}
        kinds = ('down', 'up')
        order = ([(kind,p) for kind in kinds for p in range(4)] if edge
                 else [(kind,p) for p in range(4) for kind in kinds])
        for i,(kind,p) in enumerate(order):
            name,ident,pointer,trusted,seat,option,x,y = d['events'][8*index+i]
            check(name == 'pointer'+kind and trusted is True and pointer == 'touch'
                  and type(ident) is type(seat) is type(option) is int
                  and (seat,option) == (p,1), 'event type or owner')
            px,py,*_ = source['seats'][p]['buttons'][1]['hits'][sample]
            check(abs(px-x) < 1 and abs(py-y) < 1, 'contact not at recorded point')
            if kind == 'down':
                check(ident not in live, 'duplicate contact')
                live[ident] = p
            else:
                check(live.pop(ident,None) == p, 'contact pairing')
        check(not live,'held contact')


def battle(d, edge):
    opening, injured, healed, hurt = [180]*4, [180,162,180,180], [201,180,201,201], [177,156,177,177]
    first, second = (4,12) if edge else (8,16)
    frames = {name: (item['settled'] if name in TURNS else item) for name,item in d.items() if isinstance(item,dict)}
    def state(f, hp, warning='', boss=3600, streak=0, swaps=0, count=0):
        check(f['warning'] == warning and [s['hp'] for s in f['seats']] == hp
              and all(s['targeted'] is (warning == ICE or (warning == '暗影弹' and i == 1))
                      for i,s in enumerate(f['seats'])), 'skill or health')
        check(f['boss'] == boss and f['streaks'] == [streak]*4 and f['swaps'] == [swaps]*4
              and f['eventCount'] == count and f['locked'] == ([i//3 for i in range(12)] if swaps < streak else []),
              'turn, answer lock or damage')
        expected = (d['start'],d['impact'],d['final'])[swaps]['prompts']
        check(len(expected)==4 and all(expected) and f['prompts']==expected, 'question changed during rotation')
    for name in ('start','patrol'):
        state(d[name],opening)
    state(d['left'],opening,'暗影弹')
    for row in d['rows']:
        state(row['settled'],injured,ICE)
    state(d['charge'],injured,ICE)
    for name in ('down','landscape','portrait'):
        state(frames[name],healed,ICE,3600,1,0,8 if name=='portrait' else first)
    state(d['hit'],healed,'',3232,1,0,8)
    for name in ('impact','small','returned'):
        state(frames[name],hurt,'',3232,1,1,8)
    state(d['fresh'],healed,'',3232,2,1,second)
    state(d['final'],healed,'',2816,2,2,16)
    for a,b in [('start','impact'),('impact','final')]:
        check(all(x != y for x,y in zip(d[a]['prompts'],d[b]['prompts'])), 'stale prompt')
    inputs(d,edge)
    centers = [sum(d[n]['avatar'][::2])/2 for n in ('start','patrol','left')]
    check(centers[1] > centers[0] > centers[2], 'patrol did not reverse')
    return max(centers)-min(centers)


def validate(d, edge):
    check(len(d['rows']) == len(d['stress']) == len(PLAN), 'layout inventory')
    metrics = [pair(r,s,edge) for r,s in zip(d['rows'],PLAN)]
    turns = {name:pair(d[name],s,edge) for name,s in TURNS.items()}
    states = {n:geometry(d[n],s,edge) for n,s in dict(start=LEFT,patrol=LEFT,left=LEFT,
              charge=COMPACT,down=COMPACT,hit=TALL,impact=TALL,fresh=TABLET,final=TABLET).items()}
    check(all(row['issues']==[] and layout.number(row['font']) and row['font']>0 for row in d['stress']),
          'stress text')
    check(d['rows'][5]['settled'] == d['rows'][-1]['settled'], 'compact round trip')
    length = len(metrics)+len(turns)
    count = 4*3*len(layout.SAMPLES)*length
    return dict(version=d['version'], fullscreen=edge, patrol=battle(d,edge), charge=states['charge'],
                layouts=length, checks=count*2, replay=count, minFont=min(r['font'] for r in d['stress']),
                minButton=min(r['button'] for r in metrics), minQuestionGap=min(r['questionGap'] for r in metrics),
                maxShift=max(abs(r['dy']) for r in [*metrics,*turns.values()]),
                lag=sum(r['canvasLag'] for r in [*metrics,*turns.values()]),
                poses=states, turns=turns, rows=metrics)


def inset_phase(stream, d):
    """Compare transform translations with the stage size at a fixed animation time."""
    check(stream['helper'] == digest(ROOT/'qa/arena-drag.cjs')
          and stream['script'] == digest(ROOT/'qa/arena-inset-phase.cjs')
          and stream['candidate'] == d['page'] and stream['engine'] == d['engine']
          and stream['version'] == d['version'] and stream['full'] is d['charge']['full']
          and stream['size'] == [390,700] and stream['errors'] == [], 'inset provenance')
    plan = [(ms,top) for ms in (1500,9282) for top in (59,0)]
    check([(r['ms'],r['top']) for r in stream['rows']] == plan,'inset sequence')
    summary = []
    for row in stream['rows']:
        charging = row['ms'] == 9282
        samples = row['readings']
        check([s['phase'] for s in samples] == ['before','sync','observer','raf1','raf2','raf3'],
              'inset observation order')
        before, sync, *later = samples
        after = later[0]
        for i,s in enumerate(samples):
            check(s['top'] == (row['top'] if i else 59-row['top'])
                  and s['animation'] == ('pd-charge' if charging else 'pd-breathe')
                  and abs(s['ms']-(682 if charging else 1500)) < .001
                  and s['warning'] == (ICE if charging else ''), 'animation phase')
            check(s['hud'] <= s['avatar'][0] < s['crystal'] < s['avatar'][1] <= s['limit'] <= 350
                  and s['answer'] == before['answer'] >= 350 and s['scale'] == before['scale'],
                  'inset clipping or shifted answer')
        check(sync['stage'] == after['stage'] and abs(before['stage'][1]-after['stage'][1]) > 50
              and all(all(s[k] == after[k] for k in ('stage','translate','avatar','crystal')) for s in later),
              'unstable callbacks')
        ratio = after['translate']/after['stage'][1]
        dy = after['translate']-sync['translate']
        check(abs(before['translate'] - ratio*before['stage'][1]) < .002 and
              min(abs(sync['translate']-s['translate']) for s in (before,after)) < .002 and
              abs(after['crystal']-sync['crystal']-dy) < .002 and
              all(abs(a-b-dy)<.002 for a,b in zip(after['avatar'],sync['avatar'])), 'translation residual')
        summary.append(dict(ms=row['ms'],top=row['top'],shift=dy,ratio=ratio))
    # Both stages have zero lateral inset. In landscape the free height binds.
    # In portrait the two warning margins, each 5 + 5.1*12 + 6 px, bind.
    wide = d['landscape']['settled']
    old = (wide['upper'][3]-wide['hud'][3]-2)*.92
    new = TALL[0]-2*(5+5.1*12+6)
    if abs(summary[2]['shift']) > .002:
        predicted = (new-old)*summary[2]['ratio']
    else:
        predicted = 0
    observed = d['portrait']['settled']['avatar'][1] - d['portrait']['sync']['avatar'][1]
    check(abs(predicted-observed) < .002, 'rotation projection mismatch')
    return dict(rows=summary, estimated=predicted, observed=observed, residual=abs(predicted-observed))


def inspect(base):
    sha = layout.verify_pages(base,ROOT)
    prev = base/'arena-preview/0a782420089c'
    earlier = verify_page(base,prev,prev/'arena-compact.css','preview.html')
    parent = base/'arena-responsive'
    first, folder = parent/FIRST, parent/digest(CSS)[:12]
    initial = verify_page(base,first,first/CSS.name)
    final = verify_page(base,folder,CSS)
    results = {}
    for engine in layout.ENGINES:
        name = engine+'.json'
        original = read(base/'arena-layout'/name)
        old, charge = layout.validate(original,engine,sha)
        layout.images(base/'arena-layout',original,engine)
        initial_data = read(first/name)
        provenance(initial_data,engine,first,sha,initial,earlier,first/CSS.name)
        control = initial_data['before']
        check(control['size'] == LEFT[:2] and control['warning'] == '暗影弹' and
              min(overlap(control)) > 0 and initial_data['rows'][24]['size'] == SMALL,'control pose')
        data = read(folder/name)
        provenance(data,engine,folder,sha,final,initial,CSS)
        result = validate(data,engine=='chromium')
        inset = parent/('inset-'+name)
        result['inset'] = inset_phase(read(inset),data)
        faults = [i for i,(a,b) in enumerate(old) if a['spill']>0]
        check(faults == [6,8,9,10] and all(list(layout.PLAN[i])+[0] in PLAN for i in faults),
              'missing original HUD counterexample')
        result.update(originalFaults=faults, originalCharge=charge, maxOriginal=max(a['spill'] for a,b in old),
                      oldOverlap=overlap(control), oldPoints=old_points(initial_data['rows'][25]),
                      inputs={str(p.relative_to(base).as_posix()):digest(p)
                              for p in (base/'arena-layout'/name,first/name,folder/name,inset)})
        results[engine] = result
    return dict(release=sha, earlier=earlier, initial=initial, candidate=final, folder=folder.name,
                humanReview=False, deviceReview=False, engines=results)


def markdown(report):
    path = report['folder']
    lines = ['# 四席分区、技能与旋屏首触', '',
             f"发布页 `{report['release']}`，独立候选页 `{report['candidate']}`。",
             f'[打开候选页]({path}/{PAGE}) · [样式](../../../qa/arena-responsive.css) · '
             '[逐项数据](summary.json) · [发布页短屏记录](../arena-layout/summary.md)', '',
             '候选页仅在多人样式末尾追加 CSS。按字节比对整页，核对两个安装包的原始内页。'
             '安装包仍含发布页。DPR 2，固定时钟与题目种子，以下长度为 CSS 像素。', '',
             '## 短屏与安全区', '',
             '发布页用上次回调的 HUD 高度计算头像尺寸。安全区改变时，新上栏和旧高度可能同时生效。'
             '候选页用网格第一行容纳 HUD，首领相对第二行定位。较短的四人竖屏使用一排四席，'
             '较高的竖屏保留两排。分界按可用空间变化，分别核对头像、题框、按钮和物理中线。', '',
             '| 引擎 | 原同步越界次数 / 最远距离 | 321×400 蓄力头像 | 此时最矮按钮 | 首个答案上缘 | 全部题框最小中线余量 |',
             '|---|---|---|---|---|---|']
    for engine,r in report['engines'].items():
        a,b = r['originalCharge'],r['charge']
        lines.append(f"| [{engine} {r['version']}]({path}/{engine}.json) | {len(r['originalFaults'])} / "
                     f"{r['maxOriginal']:.2f} | [{a['boss']:.2f} → {b['height']:.2f}]({path}/{engine}-charge.png) | "
                     f"{a['height']:.2f} → {b['button']:.2f} | {a['top']:.2f} → {b['first']:.2f} | {r['minQuestionGap']:.2f} |")
    lines += ['', '原始第 6、8、9、10 条记录从 0 编号，每端各有四次越界。候选页覆盖这四个安全区切换，'
              '并以同一战斗时刻 9,082 ms、上 59 下 34 的蓄力姿态对比头像。原发布页在其他测试姿态还记录过'
              ' [22.53 像素](../arena-audit/summary.md)，表中没有把单一姿态当作全局下限。', '',
              '## 攻击、旋屏与触点', '',
              '4,340 ms 暗影弹瞄准 P2，命中后仅 P2 扣 18。冰晶风暴蓄力时四席答对，'
              '触发回复，四发弹道随横竖屏变化，首领从 3,600 降到 3,232。冰晶风暴每席扣 24，'
              '再用平板首次布局记录的第二选项距顶 20% 处坐标作答，首领只再扣 416，四席各换题两次。'
              '实际派发在两次动画回调后进行，坐标取自同步布局。', '']
    for engine,r in report['engines'].items():
        mode = 'Edge 浏览器全屏，四指按住至横屏再抬起' if r['fullscreen'] else 'WebKit 非全屏，按席逐一触摸'
        lines += [f'### {mode}', '',
                  f"开场到暗影弹预警期间，首领中心横向跨度 {r['patrol']:.2f}。320×550 的"
                  f"[旧预览]({FIRST}/{engine}-old-left.png)预警框和头像矩形相交 "
                  f"{r['oldOverlap'][0]:.2f} × {r['oldOverlap'][1]:.2f}，"
                  f"[候选页]({path}/{engine}-left.png)同姿态不相交。矩形相交不能确定遮住了多少不透明像素。", '',
                  f"[第一版候选记录]({FIRST}/{engine}.json)从 568×320 切换到 768×1024 时，"
                  f"60 个原采样点中有 {r['oldPoints']} 个落在回调后的对应按钮矩形外。"
                  '统计字号改用座位当前容器宽度计算后，'
                  f"共复核 {r['layouts']} 组布局，含 20 次蓄力布局和 4 次实战切换。"
                  f"同步与回调后共校验 {r['checks']:,} 个命中点，"
                  f"再用同步坐标复查 {r['replay']:,} 次，均命中原席原选项。"
                  f"各次按钮和题框位置一致，头像越界 0 次。"
                  f"[弹道中旋屏]({path}/{engine}-portrait.png) · [平板首触前]({path}/{engine}-tablet.png)", '',
                  f"特效画布的像素尺寸在 {r['lag']} 次同步读取时仍待更新，回调后均匹配视口与 DPR。"
                  f"同步至回调后头像纵向变化最大 {r['maxShift']:.2f}，晶核与头像位移差小于 0.02。"
                  f"全组最矮按钮 {r['minButton']:.2f}，长题压力样本最小字号 {r['minFont']}。", '']
    lines += ['## 分离安全区和动画位移', '',
              '固定 390×700、下边距 34，上边距 0→59→0。逐次冻结战斗时钟，读取写入前、写入后、'
              '首个 ResizeObserver 回调以及三个动画帧回调。下表列出从同步读取到观察回调的纵向位移。'
              '两个阶段都检查了首选项位置、头像边界、晶核和变换矩阵。', '',
              '| 引擎 | 呼吸两次 | 蓄力两次 | 旋屏预计位移 | 旋屏记录 | 误差 |',
              '|---|---|---|---|---|---|']
    for engine,r in report['engines'].items():
        item = r['inset']
        a,b,c,d = [s['shift'] for s in item['rows']]
        lines.append(f"| [{engine}](inset-{engine}.json) | {a:.2f} / {b:.2f} | {c:.2f} / {d:.2f} | "
                     f"{item['estimated']:.5f} | {item['observed']:.5f} | {item['residual']:.5f} |")
    lines += ['', 'WebKit 在蓄力第 682 ms 同步读到新舞台高度和旧的纵向平移量。'
              '在尺寸观察回调时平移量已更新，随后三次回调未再变化。首选项未移动。'
              '据此用独立实验的平移量与高度之比乘以原旋屏两侧的舞台高度差，估计 844×390 转 390×844 的纵移。'
              'Chromium 同步时平移量已更新，预计差为零。这是对本次几何记录的解释。', '',
              '同步读数由强制布局取得，无法证明用户看到闪帧或没有闪帧。'
              '高 601 时长题出现 9 像素字号，易读性待复核。未验证真机触控、真机帧率、'
              'WebKit 同时多指或系统全屏。候选页数据不计入发布包验收。', '']
    return '\n'.join(lines)


def run(base, write=False):
    result = inspect(base)
    for name,body in [('summary.json',json.dumps(result,ensure_ascii=False,allow_nan=False,indent=2)+'\n'),
                      ('summary.md',markdown(result))]:
        file = base/'arena-responsive'/name
        if write:
            file.write_text(body,encoding='utf8')
        check(file.read_text('utf8') == body, 'stale '+name)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',nargs='?',default='')
    parser.add_argument('--write',action='store_true')
    args = parser.parse_args()
    result = run(layout.current_archive(override=args.archive),args.write)
    for name,row in result['engines'].items():
        print(name, row['layouts'], 'layouts,', row['replay'], 'replays,', row['charge']['height'], 'px')
