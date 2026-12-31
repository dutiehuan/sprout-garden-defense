"""Build a local, empty art review desk using the audited same-release samples."""
import json
import sys
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import art_underlay_audit as evidence
else:
    import art_underlay_audit as evidence

require, load, digest = evidence.require, evidence.load, evidence.digest


def prepare(release, report):
    root = release.parent.parent
    source = load(release / 'art-followup/art-review.json')
    directory = release / 'art-next'
    build = source['build']
    require(build == digest(root / '萌芽保卫战.html'), 'wrong active build')
    require(report['build'] == build == load(release / 'pair.json')['current'] ==
            digest(release / 'apk.html') == digest(release / 'ipa.html') and
            report['archiveBuild'] == source['decisionBuild'] and
            source['humanReview'] is False and report['humanReview'] is False and
            report['manifestHash'] == digest(directory / 'underlay/manifest.json'), 'wrong review evidence')
    if source.get('format') == 'screenshots':
        require(report['sourceHash'] == digest(release / 'art-followup/art-review.json') and
                report['restorations'] == 64, 'wrong source or missing restoration')
    else:
        require(report['reviewHash'] == source['reviewHash'] == digest(release / 'art-followup/art-review.html'),
                'wrong review evidence')
    for group in ('input', 'mobile', 'gallery-chromium', 'gallery-webkit'):
        require((release / (group+'.done')).read_text('utf-8-sig').strip().lower() == build, group)
    poses = {(r['engine'], r['key'], r['scene']): r for r in report['rows']}
    require(len(poses) == len(report['rows']) == 64, 'pose count')
    originals = {Path(x['Path']).name: x['Hash'].lower() for x in load(release / 'originals.json')}
    cards = []
    for item, entry in zip(report['cards'], source['details'], strict=True):
        key = item['key']
        require(key == entry['key'] and item['title'] == entry['title'], 'card order')
        webp = f'../check/src/art/{key}.webp'
        jpg = f'../../../assets-art/{key}.jpg'
        require(digest(directory / webp) == entry['original'] and
                digest(directory / jpg) == originals[key+'.jpg'], 'original image')
        card = {k:item[k] for k in ('number', 'key', 'title', 'note', 'recommendation')}
        card.update(webp=webp, jpg=jpg, priority=entry['priority'] or item['recommendation'] == '复核', samples={})
        for engine in evidence.ENGINES:
            samples = []
            for ref in entry['samples'][engine]:
                sample = dict(label=ref['label'], scene=ref['scene'], crop='../art-followup/'+ref['path'],
                              full=ref['source'])
                if 'compare' in ref:
                    pose = poses.pop((engine, key, ref['scene']))
                    for field in ('on', 'off'):
                        path = f"{engine}/{key}-{ref['scene']}-{field}.png"
                        require(pose[field] == path, 'wrong pose binding')
                        sample[field] = 'underlay/' + path
                    sample.update({k:pose[k] for k in ('w','h','reading','strong','n','visible','area')})
                    if key == 'zombie-dancer' and ref['scene'] == 'night-landscape':
                        sample['top'] = f"{pose['topStrong']} / {pose['topN']}"
                else:
                    sample['reading'] = item['samples'][engine][0]['reading']
                    sample['css'] = ref['css']
                samples.append(sample)
            card['samples'][engine] = samples
        cards.append(card)
    require(not poses and len(cards) == 24, 'incomplete inventory')
    return dict(build=build, decisionBuild=report['archiveBuild'], manifestHash=report['manifestHash'], cards=cards)


def generate(release):
    folder = release / 'art-next'
    data = prepare(release, evidence.inspect(release))
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    template = Path(__file__).with_name('art-review-current.html').read_text('utf8')
    require(template.count('/*REVIEW_DATA*/') == 1, 'review template')
    page = template.replace('/*REVIEW_DATA*/', payload).encode('utf8')
    (folder / 'review.html').write_bytes(page)
    print('review.html', sha256(page).hexdigest(), 'cards', len(data['cards']),
          'priorities', sum(c['priority'] for c in data['cards']))


if __name__ == '__main__':
    generate(Path(sys.argv[1]).resolve())
