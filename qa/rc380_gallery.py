"""Make side-by-side boards from captured game frames, never from a mock UI."""
import hashlib
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

root = Path(__file__).resolve().parents[1]
source = root / '参考图-多人防御战'
base = Path(sys.argv[1]).resolve()
assert base.is_relative_to(root / '.build')
out = base / 'gallery'
out.mkdir(exist_ok=True)
engines = ['chromium', 'webkit']
digest = hashlib.sha256((root / '萌芽保卫战.html').read_bytes()).hexdigest()
def read(file):
    obj = json.loads(file.read_text('utf8'))
    assert obj['sha256'] == digest and obj['passed'] and not obj['errors']
    return obj
refs = {k: {r['name']: r for r in read(base/'check'/('people-reference-'+k)/'reference.json')['cases']} for k in engines}
for k in engines:
    qs = read(base/'check'/('q-'+k)/'report.json')
    assert len(qs['results']) == 48 and all(not row['failures'] for row in qs['results'])
    assert qs['states'] == sum(r['states'] for r in qs['results']) == 16776
    assert all(r['bank']==1812 and (not r['full'] or r['states']==1812) for r in qs['results'])
    assert len(refs[k]) == 6
def photo(file):
    with Image.open(file) as pic:
        return pic.convert('RGB')
def font(size, bold=False):
    return ImageFont.truetype('msyhbd.ttc' if bold else 'msyh.ttc',size)
def place(canvas,pic,x,y,w,h):
    canvas.paste(pic.resize((w,h),Image.Resampling.LANCZOS),(x,y))
def label(canvas,x,y,s,sz,color='#f0f6fc',bold=False):
    ImageDraw.Draw(canvas).text((x,y),s,font=font(sz,bold),fill=color)
def reference(direction,n):
    design=direction+('双人' if n==2 else '四人')
    return source/(design+('.jpg' if design=='竖屏四人' else '.webp'))
def diff(a,b):
    return [round(v,2) for v in ImageStat.Stat(ImageChops.difference(a,b)).mean]
dims=(512,288)
err=diff(*[photo(f).resize(dims) for f in sorted(source.glob('横屏四人.*'))])
assert max(err)<5
cases=[]
nav=[]
entries=[]
overview=Image.new('RGB',(1936,1640),'#081628')
label(overview,30,18,'萌芽保卫战   /   多人防御战',37,bold=True)
label(overview,1550,28,'3.8.0    ·    APK 内页实测',25,'#7fe6d1')
for count in (2,3,4):
    for portrait in (False,True):
        orient='portrait' if portrait else 'landscape'
        name=f'{count}p-{orient}'
        direction='竖屏' if portrait else '横屏'
        title=['双人','三人','四人'][count-2]+' · '+direction
        nav.append(f'<a href="#{name}">{title}</a>')
        numbers=[2,4] if count==3 else [count]
        originals=[reference(direction,n) for n in numbers]
        rows=1 if not portrait or count==2 else 3 if count==3 else 2
        layout=('左右双席' if count==2 else '上下三排' if count==3 else '两行两列') if portrait else str(count)+' 列并排'
        details={'name':name,'reference':[orig.name for orig in originals],'layout':layout,'captures':{}}
        # Reference grass boundaries (% of the frame). Three seats have no
        # dedicated artwork, so check the two real guides as an interval.
        design=[56,42] if portrait else [59.75,54.75]
        stats=''
        links=[]
        for k in engines:
            r=refs[k][name]
            assert r['rows']==rows and r['count']==count and len(r['seats'])==count
            assert r['abcTapped'] and not r['issues'] and not r['effects']['overAnswers']
            assert all(seat['letters']=='ABC' for seat in r['seats'])
            assert len(r['effects']['bolts'])==len(r['effects']['labels'])==count
            assert r['boss']=='岩盔队长' and len(r['plants'])==count
            folder=base/'check'/('people-reference-'+k)
            ready,action=(photo(folder/r[tag]) for tag in ('clean','action'))
            assert ready.size==action.size==(2*r['width'],2*r['height'])
            field=r['fieldHeight']/r['height']*100
            if count==3:
                assert min(design)<=field<=max(design)
            else:
                assert abs(field-design[0 if count==2 else 1]) < 1
            assert abs(field-({2:56,3:44,4:42} if portrait else {2:60,3:56.5,4:54.75})[count]) < .1
            front_gap=min(p['y'] for p in r['scene']['front'])-r['scene']['actor']['y']-r['scene']['actor']['height']
            assert front_gap>=-2
            # Compare the actual battle layers and exclude the changing answer cards.
            crop=(0,0,ready.width,int(2*r['fieldHeight']))
            change=diff(ready.crop(crop),action.crop(crop))
            assert min(change)>0.5
            details['captures'][k]=dict(fieldPercent=round(field,1),bossHeight=round(r['bossHeight'],1),
              frontGap=round(front_gap,2),effects=count,answerZones=count,meanActionChangeRGB=change,dimensions=ready.size,
              sha256={r[tag]:hashlib.sha256((folder/r[tag]).read_bytes()).hexdigest() for tag in ('clean','action')})
            labelName='APK · Edge' if k=='chromium' else 'IPA · WebKit'
            for tag,description in [('clean','待战'),('action','命中')]:
                links.append(f'<a href="../check/{folder.name}/{r[tag]}">{labelName}　{description}</a>')
            if k=='chromium':
                stats=f'{layout}　·　战场占高 {field:.2f}%　·　首领高 {r["bossHeight"]:.0f} CSS px　·　{count} 条弹道与 {count} 组伤害飘字'
                x=28+(count-2)*636
                y=506 if portrait else 96
                label(overview,x,y,title+'    /    '+layout,22,'#bfe9f3',True)
                place(overview,action,x,y+40,612 if portrait else 610,1088 if portrait else 343)
                panels=[(f'参考图  /  {direction}'+('双人' if n==2 else '四人'),photo(orig)) for n,orig in zip(numbers,originals)]
                panels += [('实测  /  待战',ready),('实测  /  命中',action)]
                w,h=(540,960) if portrait else (896,504)
                board=Image.new('RGB',((w+18)*len(panels)+18,h+183),'#0a192c')
                label(board,20,16,title+'     /     多人防御战',31,bold=True)
                label(board,20,67,stats,21,'#aad1e2')
                for j,(text,img) in enumerate(panels):
                    px=18+j*(w+18)
                    label(board,px,114,text,22,'#ffe0a1' if j<len(numbers) else '#85e5ca',True)
                    place(board,img,px,151,w,h)
                board.save(out/(name+'.jpg'),quality=94,subsampling=0)
        details['referenceFieldGuidePercent']=[design[0 if n==2 else 1] for n in numbers]
        cases.append(details)
        note=('三人没有单独原图，沿用同方向双人、四人的战场构图。' if count==3 else '')+(
          '各席横排 A、B、C，保留独立技能和血量。' if (portrait and count==3 or not portrait and count==2) else
          '每席纵向排列 A、B、C，保留独立技能和血量。')
        entries.append(f'<section id="{name}"><h2>{title}</h2><p>{stats}</p><a href="{name}.jpg"><img width="100%" alt="{title}参考与待战、命中画面" src="{name}.jpg"></a><p>{note}</p><footer>{"".join(links)}</footer></section>')
overview.save(out/'overview.jpg',quality=92)
(out/'comparison.json').write_text(json.dumps(dict(sha256=digest,fourPlayerJpgWebpDifferenceRGB=err,cases=cases),ensure_ascii=False,indent=2),'utf8')
html="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>萌芽保卫战 · 多人防御战对照</title>
<style>
body{background:#071424;color:#effaff;margin:0 auto;max-width:1550px;padding:2% 3% 60px;font:16px/1.7 "Microsoft YaHei UI",sans-serif}
h1,h2{margin:.25em 0}h1{font-size:clamp(24px,4vw,40px)}h2{font-size:25px}p{color:#b7d4e7;margin:.5em 0 1em}
nav,footer{display:flex;gap:8px;flex-wrap:wrap}a{color:#82e8cb;text-decoration:none}nav a,footer a{background:#16344b;border-radius:7px;padding:6px 14px}a:hover{color:#ffdf8c}img{display:block;border-radius:10px}
section{scroll-margin:12px;border-top:1px solid #28465f;margin-top:34px;padding-top:16px}small{color:#efcd8b;letter-spacing:.06em}
</style><body><small>萌芽保卫战　/　3.8.0 · 30800</small><h1>多人防御战画面对照</h1>
<p>左侧为参考图，右侧为从 APK 取出的网页在 Edge 中的待战和命中截图。点击对照图可放大，下方链接可查看两端原始截图。横屏四人采用较清晰的 WebP。三人并列展示两份参考。</p>
<p>画面沿用已点亮的岩盔队长与游戏题库。对照重点为战场占比、站台与前排层次、答题分区、弹道和飘字。自动验收使用桌面模拟触控和可控战斗时钟。真机与美术签核均待确认。</p>"""
(out/'index.html').write_text(html+'<nav>'+''.join(nav)+'<a href="overview.jpg">六图总览</a></nav>'+''.join(entries)+'</body></html>','utf8')
for r in cases:
    print(r['name'],r['layout'],r['captures']['chromium']['fieldPercent'],r['captures']['webkit']['meanActionChangeRGB'])
