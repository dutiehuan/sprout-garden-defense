"""Summarise current art evidence. Never populate human decisions or recapture frames."""
import argparse
import json
from statistics import median

from PIL import Image, ImageChops, ImageFilter

if __package__:
    from . import art_gray as gray, art_phase as phase
else:
    import art_gray as gray
    import art_phase as phase


require, load, digest = gray.require, gray.load, gray.digest
ENGINES = gray.evidence.ENGINES
FOCUS = {
    'bg-garden-day': '草地上能否看清细茎和炮口？另查左侧卡位。',
    'bg-garden-night': '夜景中能否找到冰蓝射手和舞者的发梢？',
    'bg-menu': '菜单裁切后，标题与按钮之间是否留有空隙？',
    'icon-coin': '奖励弹窗展开时，亮边是否融入浅金面板？',
    'icon-heart': '群攻闪光时，四席的心形凹口还看得清吗？',
    'icon-star': '宽屏能否看清五角？窄屏隐藏星形时能否读分数？',
    'icon-sun': '资源栏光芒是否碰到边框或与可拾取阳光混淆？',
    'logo-sprout': '两片叶尖是否被旁边的角色遮住？',
    'plant-cactus': '两边刺枝与草坪、邻格的分界是否明显？',
    'plant-cherrybomb': '爆炸前的光晕是否盖住双果？',
    'plant-mushroom': '能否区分帽缘高光和菌柄？',
    'plant-peashooter': '能否一眼区别单发炮口和双发炮口？',
    'plant-repeater': '日间能否看清分叉及二者间隙？',
    'plant-snowpea': '夜间冰蓝轮廓、细茎是否融入地面？',
    'plant-sunflower': '可拾取阳光经过时能否认出花盘？',
    'plant-wallnut': '受击后的裂纹是否清晰？当前图只含满血状态。',
    'zombie-boss': '金冠和权杖是否清晰？本项仅含花园首领。',
    'zombie-bucket': '破甲前后能否区别桶沿和头部？',
    'zombie-cone': '橙白锥尖会不会碰到上一行？',
    'zombie-dancer': '夜间能否区分深色发梢和红饰？',
    'zombie-flag': '移动时旗杆是否被邻近首领挡住？',
    'zombie-giant': '肩臂与地面是否分明？入场时右臂有无截断？',
    'zombie-normal': '能否认出普通敌人和已破甲的敌人？',
    'zombie-runner': '冲刺时是否还能看清脚部落点？',
}


def paired(on, off, expected):
    """Use the same RGB support as art_gray, without an additional decision threshold."""
    require(on.mode == off.mode == 'RGB' and on.size == off.size, 'pair dimensions')
    channels = ImageChops.difference(on, off).split()
    rgb = ImageChops.lighter(channels[0], ImageChops.lighter(channels[1], channels[2]))
    light = ImageChops.difference(on.convert('L'), off.convert('L'))
    values = [v for v, c in zip(light.tobytes(), rgb.tobytes(), strict=True) if c > 24]
    require(len(values) == expected and values, 'paired support')
    return dict(n=len(values), median=median(values), gray=sum(v > 24 for v in values))


def nearby(tile, art):
    """Local proxy for icons with no background plate. Exclude antialiased pixels."""
    require(tile.mode == 'RGB' and art.mode == 'RGBA', 'icon modes')
    alpha = art.resize(tile.size, Image.Resampling.LANCZOS).getchannel('A')
    core = alpha.point(lambda v: 255 if v >= 240 else 0)
    near = ImageChops.multiply(core.filter(ImageFilter.MaxFilter(7)), alpha.point(lambda v: 255 if v <= 15 else 0))
    light = tile.convert('L').tobytes()

    def sample(mask):
        values = [v for v, active in zip(light, mask.tobytes(), strict=True) if active]
        require(values, 'missing icon core or surroundings')
        return dict(n=len(values), median=median(values))

    a, b = sample(core), sample(near)
    return dict(core=a, nearby=b, gap=abs(a['median'] - b['median']))


def replay(base):
    folder = base/'art-next'
    previous = phase.dom.archive_for_hash(load(base/'pair.json')['previous'], base.parent.parent)
    # Reuse read-only entry points. Never trust matching filenames or rebuild a source report.
    def match(name, actual):
        require(load(folder/f'{name}.json') == json.loads(json.dumps(actual)), f'stale {name}')

    match('underlay-audit', gray.evidence.inspect(base))
    levels, cards, _ = gray.inspect(base)
    match('gray', dict(**levels, sheetHash=digest(folder/'gray.png')))
    delta = phase.delta.inspect(base, previous)
    match('delta', delta)
    dom = phase.dom.inspect(base)
    match('dom', dom)
    frozen = phase.inspect(base)
    match('phase', frozen)
    return cards, levels, delta, dom, frozen


def inventory(cards, levels, delta, dom, frozen):
    require(all(r['humanReview'] is False and r['build'] == levels['build']
                for r in (levels, delta, dom, frozen)) and levels['decisionBuild'] != levels['build']
            and frozen['previous'] == dom['previous'] == delta['previous'], 'art provenance')
    require(len(cards) == 24 and {c['key'] for c in cards} == FOCUS.keys() and
            [c['number'] for c in cards] == list(range(1,25)), 'review inventory')
    gray_rows = {(r['key'], r['engine'], r['scene']):r for r in levels['rows']}
    crops = {r['path']:r for r in delta['rows']}
    require(len(gray_rows) == len(levels['rows']) == len(crops) == len(delta['rows']) == 80, 'sample count')
    for card in cards:
        for engine in ENGINES:
            for item in card['samples'][engine]:
                ref = card['key'], engine, item['scene']
                row = crops.pop(item['crop'].removeprefix('../art-followup/'), None)
                value = gray_rows.get(ref)
                require(row and value and (row['key'], row['engine'], row['title']) ==
                        (card['key'], engine, card['title']) and '../'+row['frame'] == item['full']
                        and value['path'] == item.get('on', item['crop']), 'sample mapping')
    require(not crops, 'incomplete crop coverage')
    return gray_rows


def inspect(base):
    folder = base/'art-next'
    cards, levels, delta, dom, frozen = replay(base)
    readings = inventory(cards, levels, delta, dom, frozen)
    projections = {r['path']:r for r in delta['rows']}
    findings = []
    for card in cards:
        key = card['key']
        samples = []
        for engine in ENGINES:
            for item in card['samples'][engine]:
                scene = item['scene']
                values = readings.pop((key, engine, scene))
                row = projections[item['crop'].removeprefix('../art-followup/')]
                sample = dict(engine=engine, scene=scene, crop=item['crop'], full=item['full'],
                              changed=row['inside']['changed'])
                if 'on' in item:
                    on, off = (gray.at_css(phase.delta.release.read_frame(folder,item[k])) for k in ('on','off'))
                    metric = paired(on, off, item['n'])
                    require(metric['gray'] == values['gray'] and metric['n'] == values['n'], 'gray sample')
                    sample.update(pair=metric, on=item['on'], off=item['off'])
                elif key.startswith('bg-'):
                    sample.update(grayStd=values['grayStd'])
                else:
                    positions = [r for r in dom['rows'] if (r['key'],r['engine']) == (key,engine)]
                    frame = phase.delta.release.read_frame(base,row['frame'])
                    boxes = [r['box'] for r in positions] or [row['projection']]
                    require(boxes[0] == row['projection'] and len(boxes) ==
                            (4 if key in ('icon-star','icon-heart') else 1), 'icon projection')
                    with Image.open(folder/card['webp']) as art:
                        sample.update(local=[dict(box=box, **nearby(frame.crop(box),art)) for box in boxes])
                    for local, pos in zip(sample['local'], positions):
                        require(local['core']['n'] == pos['current']['pixels'], 'icon core')
                        local['closerToAsset'] = pos['current']['closer']
                samples.append(sample)
        findings.append(dict(number=card['number'], key=key, title=card['title'], focus=FOCUS[key],
                             historicalAdvice=card['recommendation'], samples=samples))
    require(not readings, 'unused samples')
    coins = []
    for pose in frozen['coins']:
        prefix = f"phase/current-{pose['time']}"
        on, off = (phase.delta.release.read_frame(folder,f'{prefix}-{s}.png').crop(pose['projection'])
                   for s in ('on','off'))
        metric = paired(on, off, pose['images']['current']['inside']['over24'])
        coins.append(dict(time=pose['time'], on=prefix+'-on.png', off=prefix+'-off.png', **metric))
    return dict(build=levels['build'], previous=delta['previous'], decisionBuild=levels['decisionBuild'],
                humanReview=False, cards=findings, coins=coins,
                daySlots=[r['slot'] for r in frozen['day']['rows'] if r['changed']],
                sources={name:digest(folder/name) for name in
                         ('review.html','gray.json','underlay-audit.json','delta.json','dom.json','phase.json')})
