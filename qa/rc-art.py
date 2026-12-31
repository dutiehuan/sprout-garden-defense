"""Audit a single release against the supplied JPEGs and fresh browser samples."""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import re
import runpy
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat


ROOT = Path(__file__).resolve().parents[1]
ENGINES = ('chromium', 'webkit')
SCENES = {'menu':'主菜单', 'day':'白天', 'night-landscape':'夜晚',
          'reward':'奖励', 'team-icons':'四人战场'}
NOTES = {
    'bg-garden-day': ('日间花园', '看清草坪上的细茎和炮口，再看左边卡位的边界。'),
    'bg-garden-night': ('夜间花园', '留意蓝色角色的轮廓和深色发梢。'),
    'bg-menu': ('菜单全景', '检查标题、按钮和画面主体的间距。'),
    'icon-coin': ('奖励金币', '检查金色亮边与弹窗底色的分界。'),
    'icon-heart': ('生命', '检查心形凹口，群攻闪光时再看四席的血量。'),
    'icon-star': ('得分', '检查五角轮廓，窄屏收起图标后检查数字。'),
    'icon-sun': ('阳光', '看放射线和资源栏边框是否相碰。'),
    'logo-sprout': ('萌芽标志', '检查叶尖和两侧角色之间的间隙。'),
    'plant-cactus': ('刺栗卫', '检查左右两枝的尖刺和底部边缘。'),
    'plant-cherrybomb': ('樱桃炸弹', '检查双梗间隙，再在实机观察引爆前的亮光。'),
    'plant-mushroom': ('月霜菇', '检查帽缘高光、浅色菇柄和右叶。'),
    'plant-peashooter': ('豌豆弓手', '检查底座外缘和炮口。'),
    'plant-repeater': ('青竹镖', '检查两个炮口中间的间隙和右侧底边。'),
    'plant-snowpea': ('寒冰弓手', '检查镜像后左上雪冠、弓口积雪和底叶是否完整。'),
    'plant-sunflower': ('向日葵', '检查花盘，实机再看阳光经过时能否分辨。'),
    'plant-wallnut': ('坚果盾卫', '检查满血外形，受击裂纹需在实机复核。'),
    'zombie-boss': ('花园首领', '重点看金冠尖端和权杖与面颊之间的空隙。'),
    'zombie-bucket': ('铁桶敌人', '检查桶沿与头部的边界和反光。'),
    'zombie-cone': ('路锥敌人', '检查白色反光条是否连续。'),
    'zombie-dancer': ('舞者', '夜间检查发梢和红饰。'),
    'zombie-flag': ('旗手', '检查旗杆与相邻角色的分界。'),
    'zombie-giant': ('巨型敌人', '检查肩臂、背上的小角色和脚部轮廓。'),
    'zombie-normal': ('普通敌人', '检查衣领和面部是否清晰。'),
    'zombie-runner': ('疾跑敌人', '检查腿脚方向和落点。'),
}


def require(result, name):
    if not result:
        raise ValueError(name)


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


def regenerate(dest):
    # Redirect the real source converter. Leave src/art and all JPEGs untouched.
    build = runpy.run_path(str(ROOT/'scripts/prepare-art.py'))['build']
    build.__globals__.update(source=ROOT/'assets-art', dest=dest)
    build()


def check_sources(page, out):
    originals = ROOT/'assets-art'
    art = ROOT/'src/art'
    matches = re.findall(r'<img alt="" data-clay="([a-z-]+)" src="data:image/webp;base64,([^"]+)">',
                         page.read_text('utf-8'))
    require(len(matches) == len(NOTES) == 24 and dict(matches).keys() == NOTES.keys(), 'page inventory')
    rebuilt = out/'webp'
    regenerate(rebuilt)
    require({p.stem for p in rebuilt.glob('*.webp')} == NOTES.keys(), 'JPEG inventory')
    (out/'original').mkdir()
    for key, data in matches:
        webp = art/(key+'.webp')
        require(b64decode(data, validate=True) == webp.read_bytes() == (rebuilt/webp.name).read_bytes(), key)
        (out/'original'/(key+'.jpg')).write_bytes((originals/(key+'.jpg')).read_bytes())


def browser(out, engine, build):
    base = out/engine
    manifest = json.loads((base/'art.json').read_bytes())
    require(manifest['engine'] == engine and manifest['sha256'] == build and not manifest['errors'], engine)
    require(len(manifest['assets']) == 24 and manifest['regions'].keys() == NOTES.keys()
            and sorted(manifest['used']+manifest['dom']) == sorted(NOTES), 'art coverage')
    frames = {name:Image.open(base/(name+'.png')).convert('RGB') for name in SCENES}
    rows = {key:[] for key in NOTES}
    (out/'crop'/engine).mkdir(parents=True)
    for key, region in manifest['regions'].items():
        actor = key.startswith(('plant-', 'zombie-'))
        for scene in (('day','night-landscape') if actor else (region['scene'],)):
            frame = frames[scene]
            if actor:
                evidence, = [m for m in manifest['exposure'][scene] if m['key'] == key]
                box = evidence['box']
            else:
                box = region['box']
            x,y,r,b = [int(v*1.5+.5) for v in box]
            require(0 <= x < r <= frame.width and 0 <= y < b <= frame.height, key+' '+scene)
            tile = frame.crop((x,y,r,b))
            row = dict(scene=scene, label=SCENES[scene], box=[x,y,r,b],
                       width=round(box[2]-box[0],1), height=round(box[3]-box[1],1),
                       full=f'{engine}/{scene}.png')
            if actor:
                area = (r-x)*(b-y)
                require(area == evidence['area'] and 0.08*area < evidence['visible'] <= area
                        and evidence['noise'] == 0, key+' visibility/restoration')
                row.update(visible=evidence['visible'], area=area, noise=evidence['noise'],
                           reading=f"显隐差 {evidence['visible']/area:.1%}")
            else:
                gray = ImageStat.Stat(tile.convert('L')).stddev[0]
                require(gray > 0, key+' empty sample')
                row.update(grayStd=gray, reading=f"灰度标准差 {gray:.1f}")
            if key.startswith('bg-'):
                row['crop'] = row['full']
            else:
                pad = max(4,round(.12*max(tile.size)))
                crop = [max(0,x-pad), max(0,y-pad), min(frame.width,r+pad), min(frame.height,b+pad)]
                row['crop'] = f'crop/{engine}/{key}-{scene}.png'
                row['cropBox'] = crop
                frame.crop(crop).save(out/row['crop'])
            rows[key].append(row)
    require(sum(map(len,rows.values())) == 40, 'sample count')
    return rows


def describe(out, key, captures):
    title, hint = NOTES[key]
    original, webp = 'original/'+key+'.jpg', 'webp/'+key+'.webp'
    with Image.open(out/webp) as im:
        if key.startswith('bg-'):
            require(im.mode == 'RGB', key)
            transparent, soft = 0, 0
            technique = '全景保留原背景'
        else:
            hist = im.getchannel('A').histogram()
            transparent, soft = hist[0], sum(hist[16:240])
            technique = f'透明 {transparent/(im.width*im.height):.1%} · 柔边 {soft:,} 像素'
        return dict(number=list(NOTES).index(key)+1,key=key,title=title,hint=hint,
                    original=original,webp=webp,jpegHash=digest(out/original),webpHash=digest(out/webp),
                    size=im.size,bytes=(out/webp).stat().st_size,transparent=transparent,soft=soft,
                    technique=technique,samples={e:caps[key] for e,caps in captures.items()})


def overview(out, report):
    board = Image.new('RGB',(1632,1960),'#eef3ec')
    pen = ImageDraw.Draw(board)
    def label(x,y,words,size,color):
        pen.text((x,y),words,font=ImageFont.truetype('msyh.ttc',size),fill=color,anchor='lm')
    label(30,44,'萌芽保卫战    /    24 项美术对照',34,'#153e37')
    label(32,89,'每组从左到右为原稿、游戏贴图与 Edge 实战截图。角色依次展示白天、夜晚。',22,'#456259')
    label(1346,44,report['build'][:12],25,'#456259')
    for i,card in enumerate(report['cards']):
        x,y = 24+i%3*532, 124+i//3*228
        pen.rounded_rectangle((x,y,x+520,y+215),18,fill='white')
        label(x+14,y+26,f"{i+1:02}   {card['title']}",23,'#153e37')
        paths = [card['original'],card['webp']]+[s['crop'] for s in card['samples']['chromium']]
        step = 496//len(paths)
        for j,p in enumerate(paths):
            left = x+12+j*step
            pen.rounded_rectangle((left,y+50,left+step-5,y+201),10,fill=['#f7f7f4','#274442','#e9efe7','#e9efe7'][j])
            with Image.open(out/p) as im:
                part = ImageOps.contain(im.convert('RGBA'),(step-10,145),Image.Resampling.LANCZOS)
            board.paste(part,(left+(step-5-part.width)//2,y+50+(151-part.height)//2),part)
    board.save(out/'overview.jpg',quality=94,subsampling=0)


def main(page, out):
    build = digest(page)
    check_sources(page, out)
    captures = {e:browser(out,e,build) for e in ENGINES}
    tools = ['qa/rc-art.cjs','qa/rc-art.py','qa/rc-art.html','scripts/prepare-art.py',
             'tests/verify-art.py','tests/art-integration.cjs']
    masks = {p.stem:digest(p) for p in sorted((ROOT/'assets-art/mattes').glob('*.png'))}
    report = dict(build=build,humanReview=False,masks=masks,scripts={p:digest(ROOT/p) for p in tools},
                  cards=[describe(out,k,captures) for k in NOTES])
    overview(out, report)
    data = json.dumps(report,ensure_ascii=False,indent=2)
    (out/'audit.json').write_text(data+'\n','utf-8')
    template = Path(__file__).with_suffix('.html').read_text('utf-8')
    require(template.count('/*DATA*/') == 1, 'report template')
    (out/'review.html').write_text(template.replace('/*DATA*/',data.replace('<',r'\u003c')),'utf-8')
    lines = ['# 萌芽保卫战 · 美术自检', '', f'网页 SHA-256 `{build}`。双端均为桌面浏览器离线运行。',
             '', '[逐项签核](review.html) · [总览图](overview.jpg) · [实测记录](audit.json) · [空白导出核验](validation.json)',
             '', '24 张 JPEG 在独立目录重新转换，其中 6 株植物采用独立灰度蒙版和无损编码。重建图与源码 WebP 和网页内嵌数据逐字节相同。3 张背景保留全景，21 张前景保留透明边缘。',
             '两个浏览器各采集 40 处。角色列出白天和夜晚的显隐差，即投影框内最大 RGB 通道差超过 24 的像素比例。64 组恢复后均无超限像素。其余素材列出截图投影框的灰度标准差，包含周围底色。',
             '以下是技术自检。真人判定留空，请在签核页查看全图并独立记录。', '',
             '|项目|贴图|Edge|WebKit|真人判定|','|---|---|---|---|---|']
    for c in report['cards']:
        cells=[f"{c['number']:02} {c['title']}", f"[{c['technique']}]({c['webp']})"]
        for e in ENGINES:
            cells.append(' · '.join(f"[{s['label']} {s['reading']}]({s['crop']})" for s in c['samples'][e]))
        lines.append('|'+'|'.join(cells)+'| |')
    (out/'summary.md').write_text('\n'.join(lines)+'\n','utf-8')
    print(build,'24 source matches, 80 samples, 64 actor restorations')


if __name__ == '__main__':
    main(*(Path(p).resolve() for p in sys.argv[1:]))
