# Merged manifest of the Highland models for assets/world/manifest.json (the Mac merges these entries into its own list).
#   python3 tools/highlands/manifest.py <out.json> <glb dir> [<glb dir> ...]
# Every entry: file 'highlands/<name>.glb', name, category (the app's categories), size [w, h, d], y0 (lowest point),
# world 'highlands' (loaded only on Highland routes), landscape (kept on graphics level 1), far (tree LOD), zone_m (tree band),
# nclips. Far-LOD files (*_fern) become the 'far' of their tree. Older duplicates (out/glb kiefer_*) are left out.
import sys, json, os, re
sys.path.insert(0, os.path.dirname(__file__))
from glbinfo import info

out, dirs = sys.argv[1], sys.argv[2:]
CAT = {'building': 'house', 'bridge': 'bridge', 'vehicle': 'vehicle', 'creature': 'creature', 'tree': 'tree', 'plant': 'plant',
       'rock': 'rock', 'prop': 'prop', 'figure': 'figure_idle'}
ZONE = {'kiefer': [0, 270], 'birke': [0, 250], 'eberesche': [0, 320], 'erle': [0, 120], 'laerche': [0, 230],
        'tote_kiefer': [40, 420], 'verwunschener_baum': [0, 160]}
LANDSCAPE = re.compile(r'^(burg_northumberland|hecke_|viadukt|dampflok_v2$|waggon_v2|waggon_aussicht|waggon_gepaeck|schattengeist|eulenturm|runenstein|highland_burg|burgruine|torhaus_ruine|telegrafenmast|bahnuebergang|ballachulish|steinbruecke|gleis|zauberburg|denkmal|nebelbank|wasserfall|felswand|findling|geroell|'
                       r'stehender_stein|steinkreis|steinmann|bach_steine|torfloch|torfmoos|heidekraut|farn|moorgras|wollgras|schilf|ginster|distel|fingerhut|trockenmauer)')
SKIP = {('glb', 'kiefer_a.glb'), ('glb', 'kiefer_b.glb'), ('glb', 'kiefer_c.glb')}  # superseded by natur/kiefer_a..d (+ far LODs)
entries, seen, far = [], {}, {}
for d in dirs:
    man = json.load(open(os.path.join(d, 'manifest_add.json')))
    tag = os.path.basename(os.path.dirname(os.path.abspath(d))) if os.path.basename(os.path.abspath(d)) == 'glb' else os.path.basename(d)
    for e in man:
        f = e['file']; p = os.path.join(d, f)
        if (tag, f) in SKIP or (os.path.basename(os.path.dirname(os.path.abspath(d))) == 'out' and (os.path.basename(os.path.abspath(d)), f) in SKIP): continue
        if not os.path.exists(p): print('missing', p); continue
        base = f[:-4]
        if base.endswith('_fern'): far[base[:-5]] = 'highlands/' + f; continue
        if base in seen: print('duplicate name', base, 'in', d, '(kept the first)'); continue
        g = info(p); w = round(g['max'][0] - g['min'][0], 2); h = round(g['max'][1] - g['min'][1], 2); dep = round(g['max'][2] - g['min'][2], 2)
        cat = CAT.get(e.get('category'), 'prop')
        if base == 'kirche': cat = 'church'
        if base.startswith(('zauberburg', 'denkmal', 'eulenturm', 'highland_burg', 'burgruine', 'torhaus_ruine', 'burg_northumberland')): cat = 'landmark'
        if base.startswith(('ruderboot', 'fischerboot')): cat = 'boat'
        if base.startswith('wasserfall'): cat = 'waterfall_hl'
        n = {'file': 'highlands/' + f, 'name': base, 'category': cat, 'size': [w, h, dep], 'y0': g['min'][1], 'world': 'highlands',
             'tris': g['tris'], 'note': e.get('note', '')}
        if g['clips']: n['anim'] = g['clips']; n['nclips'] = len(g['clips'])
        if LANDSCAPE.match(base) or cat == 'tree': n['landscape'] = True
        for k, z in ZONE.items():
            if base.startswith(k) and cat == 'tree' and not (k == 'kiefer' and base.startswith('tote')): n['zone_m'] = z
        if base.startswith('tote_kiefer'): n['zone_m'] = ZONE['tote_kiefer']
        if e.get('variant_of') and base.startswith(('dampflok',)): n['variant_of'] = e['variant_of'].replace('.glb', '')  # colour variant: one per ride
        seen[base] = n; entries.append(n)
for b, f in far.items():
    if b in seen: seen[b]['far'] = f
json.dump(entries, open(out, 'w'), indent=1, ensure_ascii=False)
print(len(entries), 'entries,', len(far), 'far LODs ->', out)
