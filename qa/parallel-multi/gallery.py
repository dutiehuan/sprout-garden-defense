"""Generate six local pairings from the two browser captures, without editing the game."""
from pathlib import Path
from hashlib import sha256
from html.parser import HTMLParser
import json
from PIL import Image, ImageStat, ImageDraw, ImageFont, ImageChops

qa=Path(__file__).resolve().parent
root=qa.parents[1]
read=lambda p:json.loads(p.read_text(encoding='utf8'))
digest=lambda p:sha256(p.read_bytes()).hexdigest()
refdir=root/'参考图-多人防御战'
baseline=root/'.build/rc352/close/pre/pilot'
q=qa/'final'
engines=('chromium','webkit')
names={'chromium':'Edge','webkit':'WebKit'}
labels={'2p-landscape':'双人横屏','2p-portrait':'双人竖屏','3p-landscape':'三人横屏',
        '3p-portrait':'三人竖屏','4p-landscape':'四人横屏','4p-portrait':'四人竖屏'}
notes=[
 '保留左右两席和横排选项，把红色血条移到首领名字上方。中路石板加冷光，两侧栅栏透出暖光。仍保留每席技能和真实题干。',
 '题卡左右对开，蓝粉两席的选项纵排。首领姓名与血条下移，蘑菇灯周边降亮。参考血条在约 14% 高处，实测约 11%，给首领和植物间距留空间。',
 '按双人和四人之间的分区做三列。中间植物与首领保留垂直间距，纵排选项压缩间隙，飘字保留玩家编号。',
 '同方向两份参考并列。三席从上到下各占一行，A/B/C 横排。中间植物留在前排，中央一列的飘字单独检查。',
 '按四列配色做连续席位色带，前排向内收、增大护臂轮廓，暖光覆盖石路与草丛。保留真实的血量和得分。',
 '两行两列。后移站台，减小四株植物并给石路留缝，收暗两角，抬高选项区。参考里的计时标签不替代实际技能状态。']
def photo(p):
    with Image.open(p) as im:
        return im.convert('RGB')
def font(size):
    return ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc',size)
def write(p,data):
    p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def refname(n,o):
    return ('横屏' if o=='landscape' else '竖屏')+('双人' if n==2 else '四人')+('.jpg' if n==4 and o=='portrait' else '.webp')
def view(p,box):
    im=photo(p)
    im.thumbnail(box,Image.Resampling.LANCZOS)
    return im
def rgb(im,region):
    x,y,w,h=region
    sample=im.crop((round(x*im.width),round(y*im.height),round((x+w)*im.width),round((y+h)*im.height)))
    return tuple(round(v) for v in ImageStat.Stat(sample).mean)
def samples(im,field):
    f=field/100
    return {key:rgb(im,(x,y*f,w,h*f)) for key,x,y,w,h in [
        ('sky',.22,.13,.14,.13),('fence',.06,.36,.19,.19),('edge',0,.58,.122,.27),
        ('path',.46,.68,.09,.24),('lawn',.22,.84,.56,.13)]}
def sheet(tag,imgs,caption,cols):
    horizontal=tag.endswith('landscape')
    w,h=(832,468) if horizontal else (486,864)
    rows=(len(imgs)+cols-1)//cols
    board=Image.new('RGB',(24+cols*(24+w),114+rows*(h+74)),'#07162a')
    pen=ImageDraw.Draw(board)
    pen.text((24,15),'萌芽保卫战   /   '+labels[tag],font=font(32),fill='#fff0bd')
    pen.text((24,65),caption,font=font(20),fill='#91dcca')
    for i,(label,p) in enumerate(imgs):
        x=24+(i%cols)*(w+24)
        y=110+(i//cols)*(h+74)
        pic=view(p,(w,h))
        pen.text((x,y),label,font=font(19),fill='#e2ecff')
        board.paste(pic,(x+(w-pic.width)//2,y+37+(h-pic.height)//2))
    board.save(qa/'review'/(tag+'.jpg'),quality=94,subsampling=0)

def inputs(e):
    d=q/e
    shots=read(d/'reference/reference.json')
    spin=read(d/'skill-rotation/result.json')
    bank=read(d/'questions/report.json')
    meta=read(d/'reference/input.json')
    assert meta['baseline']==digest(root/meta['input'])==read(baseline/'reference.json')['sha256']
    for key,file in [('css','people-layout.css'),('garden','people-garden.js')]:
        assert meta[key]==sha256((root/'src'/file).read_text(encoding='utf8').encode()).hexdigest()
    for suite in ('reference','skill-rotation','questions'):
        info=read(d/suite/'input.json')
        assert info['exit']==0 and info['preview']==meta['preview'] and digest(root/info['test'])==info['testSHA256']
    assert len(shots['cases'])==len(spin['cases'])==6
    for r in (shots,spin,bank):
        assert r['passed'] and not r['errors'] and r['sha256']==meta['preview']
    assert all(not r['failures'] for r in bank['results']) and len(bank['results'])==48
    return {c['name']:c for c in shots['cases']}, {c['name']:c for c in spin['cases']},meta,bank

data={e:inputs(e) for e in engines}
prior={r['name']:r for r in read(baseline/'reference.json')['cases']}
assert data['chromium'][2]['preview']==data['webkit'][2]['preview']
report={'base':data['chromium'][2]['baseline'],'preview':data['chromium'][2]['preview'],
        'method':'Reference boundaries are approximate. Fixed normalized RGB samples in the ready frame can include actors and controls. These are not fidelity scores.',
        'cases':{},'hashes':{}}
a,b=[photo(refdir/('横屏四人.'+ext)).resize((512,288),Image.Resampling.LANCZOS) for ext in ('jpg','webp')]
report['sameSceneMeanRGBDelta']=[round(v,2) for v in ImageStat.Stat(ImageChops.difference(a,b)).mean]
assert max(report['sameSceneMeanRGBDelta'])<4
nav=''.join(f'<a href="#{t}">{label}</a>' for t,label in labels.items())
sections=[]
for (tag,title),note in zip(labels.items(),notes):
    n=int(tag[0])
    o=tag.split('-')[1]
    targets={2:60 if o=='landscape' else 56,4:54.75 if o=='landscape' else 42}
    refs=[2,4] if n==3 else [n]
    src=[(f'参考图 · {labels[str(k)+"p-"+o]}',refdir/refname(k,o)) for k in refs]
    item=report['cases'][tag]={'note':note,'references':{},'browsers':{}}
    for k,(_,p) in zip(refs,src):
        item['references'][p.name]={'sha256':digest(p),'approxFieldPct':targets[k],'rgb':samples(photo(p),targets[k])}
    b=prior[tag]
    before=baseline/b['clean']
    im=photo(before)
    item['before']={'fieldPct':round(100*b['fieldHeight']/b['height'],2),'bossHeight':round(b['bossHeight'],1),
        'rgb':samples(im,targets.get(n,100*b['fieldHeight']/b['height'])),'sha256':digest(before)}
    links=[]
    for e in engines:
        r=data[e][0][tag]
        rotation=tag.replace('p-','p-to-')
        spin=data[e][1][rotation]
        assert spin['allTapped'] and spin['stage']['front'] and spin['stage']['above']
        assert min(spin['stage'][s] for s in ('left','right','stone'))>0
        assert len(spin['volley']['labels'])==len(spin['volley']['bolts'])==n and not spin['volley']['overAnswers']
        assert not r['issues'] and r['abcTapped'] and all(s['letters']=='ABC' for s in r['seats'])
        assert all(s['id']=='P'+str(i+1) and s['streak']=='1' and int(s['score'])>0 for i,s in enumerate(r['hitStats']))
        assert len(r['effects']['bolts'])==len(r['effects']['labels'])==n and not r['effects']['overAnswers']
        directory=q/e/'reference'
        ready,action=directory/r['clean'],directory/r['action']
        rot=q/e/'skill-rotation'/(rotation+'.png')
        pics=[('待战',ready),('命中',action),('旋屏',rot)]
        frame=photo(ready)
        for kind,pic in pics:
            checked=photo(pic)
            expected=(1704,786) if o=='landscape' else (786,1704)
            assert checked.size==(expected if pic==rot else (r['width']*2,r['height']*2))
            report['hashes'][pic.relative_to(qa).as_posix()]=digest(pic)
        assert max(ImageStat.Stat(ImageChops.difference(frame,photo(action))).mean)>2
        links.append('<div>'+names[e]+'　'+'　'.join(f'<a href="{p.relative_to(qa).as_posix()}">{k}原图</a>' for k,p in pics)+'</div>')
        lay=r['layout']
        meter=lay['meter']
        stage=lay['stage']
        field=round(100*r['fieldHeight']/r['height'],2)
        assert abs(meter['x']+meter['width']/2-r['width']/2)<=1
        a=r['scene']['actor']
        gap=min(p['y'] for p in r['scene']['front'])-a['y']-a['height']
        assert gap>0
        # Reconstruct the projected stone rim, not the smaller actor container.
        scale=round(r['fieldHeight']*2)/500
        width=r['width']*2/scale
        wide=width>890
        radius=min(width*(.173 if wide else .249 if n==2 else .271),
                   max(117.5,stage['width']*(1.09 if wide and n!=2 else .79)*500/r['fieldHeight']))
        stone_width=round(2*radius*r['width']/width,1)
        keys=lay['controls']
        across=(o=='landscape' and n==2) or (o=='portrait' and n==3)
        assert (len(set(k['y'] for k in keys[:3]))==1)==across
        item['browsers'][e]={'fieldPct':field,'boss':r['boss'],'bossHeight':round(a['height'],1),
            'plinthMidY':round(stage['y']+.94*stage['height'],1),'estimatedRimWidth':stone_width,
            'stageContainerWidth':round(stage['width'],1),
            'frontGap':round(gap,1),'meterY':round(meter['y'],1),'minChoiceHeight':round(min(k['height'] for k in keys),1),
            'choiceDirection':'横排' if across else '竖排','labels':[v['s'] for v in r['effects']['labels']],
            'bolts':len(r['effects']['bolts']),'players':r['hitStats'],'rgb':samples(frame,targets.get(n,field))}
    summary=item['browsers']['chromium']
    old=item['before']['fieldPct']
    caption=f'战场 {old:g}% → {field:g}%    |    首领高 {summary["bossHeight"]} px    |    A/B/C {summary["choiceDirection"]}    |    {n} 条弹道 · {n} 组飘字'
    d=q/'chromium'/'reference'
    shots=data['chromium'][0][tag]
    imgs=src+([('改前 · 试页',before)] if n!=3 else [])+[('调整后 · 待战',d/shots['clean']),('调整后 · 命中',d/shots['action'])]
    sheet(tag,imgs,caption,2 if o=='landscape' else 4)
    href='review/'+tag+'.jpg'
    originals='　'.join(f'<a href="../../参考图-多人防御战/{p.name}">{p.name}</a>' for _,p in src)
    sections.append(f'''<section id="{tag}"><h2>{title}</h2><p class="meta">{caption}</p>
<p>{note}</p><a href="{href}"><img loading="lazy" src="{href}" alt="{title}参考与实测对照"></a>
<div class="links"><div>{originals}</div>{"".join(links)}</div></section>''')
assert len(report['hashes'])==36
write(qa/'comparison.json',report)
page=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>萌芽保卫战 · 多人防御战对照</title><style>
*{{box-sizing:border-box}}body{{margin:auto;max-width:1380px;padding:2vw;background:#061123;color:#deebfa;font:16px/1.65 "Microsoft YaHei UI",sans-serif}}
a{{color:#95f0d4;text-underline-offset:4px}}h1,h2{{color:#ffebbc;line-height:1.3}}small,.meta{{color:#aad9ee}}
nav,.links{{display:flex;gap:12px 24px;flex-wrap:wrap}}section{{margin:2em 0;padding:clamp(10px,2vw,28px);border:1px solid #264868;border-radius:16px;background:#0b2035}}
h2{{margin:0}}img{{display:block;width:100%;height:auto;margin:1em 0;border-radius:9px}}nav a{{padding:.25em .65em;border:1px solid #427269;border-radius:10px}}
</style><main><small>桌面离线测试　/　DPR 2　/　待集成</small><h1>多人防御战 · 六组画面对照</h1>
<p>横屏 1024×576，竖屏 576×1024。每张合图采用 Edge 的真实战斗截图。点击放大，下方可分别查看两端原始 PNG。三人没有独立原图，按双人和四人参考一起比较。</p>
<p>首领为岩盔队长，技能与答题在同一轮触发。命中图取 668 毫秒，旋屏另用星渊王。3.5.2 试页临时加载两个独立模块，未写入交付包。图像分区与控件检查不能替代真机和美术签核。</p>
<nav>{nav}</nav><p><a href="comparison.json">数值与图片校验</a>　<a href="engine/evidence.md">引擎实证</a>　<a href="../../HANDOFF-并行-多人.md">本路交接</a></p>
{"".join(sections)}</main></html>'''
class Links(HTMLParser):
    def handle_starttag(self,tag,attrs):
        for k,v in attrs:
            if k in ('href','src'):
                assert (v[1:] in labels if v.startswith('#') else (qa/v).is_file()),v
Links().feed(page)
(qa/'index.html').write_text(page,encoding='utf8')
print('Verified 6 boards, 24 battle PNGs, 12 rotations, all links and two banks', [data[k][3]['states'] for k in engines])
for tag,case in report['cases'].items():
    print(tag,case['browsers']['chromium']['rgb'],case['browsers']['webkit']['minChoiceHeight'])
