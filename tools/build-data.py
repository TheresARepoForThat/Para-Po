"""AI-WRITTEN (Claude). Turns the 2015 DOTC GTFS files into data/routes.json.
Usage: python3 build-data.py <gtfs folder> <output file>"""
import csv, json, math, re, sys, collections
src, out = sys.argv[1], sys.argv[2]
def rows(f): return list(csv.DictReader(open(f'{src}/{f}', encoding='utf-8-sig')))
K = math.cos(math.radians(14.6)) * 111.32
def km(a, b): return math.hypot((a[0]-b[0])*110.6, (a[1]-b[1])*K)

# ---- stop names
CITY = re.compile(r'^(metro manila|manila( city)?|philippines|bulacan|tondo|tatay manila|.*\bcity\b.*|city of .*|lungsod.*|rodriguez|san mateo|obando|santa maria|marilao|balagtas|bocaue|taytay|cainta|antipolo|bacoor|pagis.*)$', re.I)
ABBR = [(r'\bEpifanio de los Santos Av(e|enue)?\b', 'EDSA'), (r'\bIntersections?\b', ''), (r'\bAvenue\b', 'Ave'), (r'\bBoulevard\b', 'Blvd'), (r'\bStreet\b', 'St'), (r'\bHighway\b', 'Hwy'), (r'\bRoad\b', 'Rd'), (r'\bLight Rail Transportation\b', 'LRT')]
def stop_name(n):
    parts = [p.strip() for p in n.split(',') if p.strip()]
    keep = [p for p in parts if not CITY.match(p)] or parts[:1] or ['Unnamed stop']
    s = keep[0]
    if len(keep) > 1 and len(s) + len(keep[1]) < 38: s += ', ' + keep[1]
    for a, b in ABBR: s = re.sub(a, b, s)
    return re.sub(r'\s+', ' ', s).strip(' ,/')

# ---- route names
FIX = [(r'\bproj(ect)?s?\.?\s*(\d)\s*(&|and|-)\s*(\d)', r'Project \2 & \4'), (r'\bproj(ect)?s?\.?\s*(\d+)', r'Project \2'),
 (r"\bq\.?\s?-?ave\.?\b", 'Quezon Ave'), (r'\bpasay\s*(rtda|rot|rotunda|rotonda)\b\.?', 'Pasay Rotonda'), (r'\brtda\b\.?', 'Rotonda'), (r'\brotunda\b', 'Rotonda'),
 (r'\bhi-?\s?way\b', 'Highway'), (r'\bhwy\b\.?', 'Highway'), (r'\bblvd\b\.?', 'Blvd'), (r'\bave\b\.?', 'Ave'), (r'\bst\b\.(?=\s|$)', 'St'),
 (r'\bpag-?\s?asa\b', 'Pag-asa'), (r'\bespana\b', 'España'), (r'\blas pinas\b', 'Las Piñas'), (r'\bparanaque\b', 'Parañaque'), (r'\bsto\b\.?\s*nino', 'Santo Niño'), (r'\bsto\b\.?', 'Santo'), (r'\bsta\b\.?', 'Santa'),
 (r'\bmkt\b\.?', 'Market'), (r'\bq\.?\s?mart\b', 'Q Mart'), (r'\bv\.?\s?cruz\b', 'Vito Cruz'), (r'\bv\.?\s?luna\b', 'V. Luna'), (r'\bu\.?p\.?(?=\s|$|,)', 'UP'), (r'\bcomm\b\.?', 'Commonwealth'), (r'\bt\.?\s?m\.?\s?kalaw\b', 'T.M. Kalaw'),
 (r'\bnvaliches\b', 'Novaliches'), (r'\bmunoz\b', 'Muñoz'), (r'\bproject 2 3\b', 'Project 2 & 3'), (r'\bblumentrit\b', 'Blumentritt'), (r'\bstop n shop\b', 'Stop & Shop'), (r'\bsss\b', 'SSS'), (r'\bdivisioria\b', 'Divisoria'), (r'\btsora\b|\bt\.? ?sora\b', 'Tandang Sora'), (r'\bbr\b\.?', 'Bridge'), (r'\bintl?\b\.?', 'International'),(r'\bterm\b\.?','Terminal'),(r'\bjct\b\.?','Junction')]
UP = {'edsa','sm','lrt','mrt','naia','slex','nlex','up','mcu','fti','gma','ssh','bf','moa','nia','pnr','ust','jrc','bbb','nbi','tp','pup','cbd','ii','iii','iv','ccp','rtu','mia','bir','qc','pcu','feu','c3','c5','c-3','c-5','qmc','dswd'}
def title(s):
    def w(m):
        x = m.group(0)
        if x.lower() in UP: return x.upper()
        return x if (x[0].isupper() and not x.isupper()) else x[:1].upper() + x[1:].lower()
    return re.sub(r"[^\W\d_][\w'ñÑ]*", w, s)
def clean(s):
    s = title(s)
    for a, b in FIX: s = re.sub(a, b, s, flags=re.I)
    s = re.sub(r'\s+', ' ', s).strip(' -.,*')
    return re.sub(r'\(([^)]*)$', r'(\1)', s)
def split(n):
    n = re.sub(r'\bv(ii?a|is)\b|\bv/|\sv\s(?=f )', ' via ', n, flags=re.I)
    n = re.sub(r'(?<=\w)via(?= [A-Z])', ' via ', n)
    n = re.sub(r'(?i)\bproj(ect|\.)?\s*2\s*(-|and|&)\s*3', 'Project 2 & 3', n)
    n = re.sub(r'(?i)pag-asa', 'Pagasa', n); n = re.sub(r'(?i)hi-way', 'Highway', n); n = re.sub(r'(?i)\bc-(\d)', r'C\1', n)
    head, _, via = n.partition(' via ')
    parts = [p for p in re.split(r'\s+-+\s*|\s*-+\s+|-', head) if p.strip()]
    if len(parts) < 2: return clean(head), '', clean(via)
    mid = parts[1:-1]
    return clean(parts[0]), clean(parts[-1]), ', '.join([clean(m) for m in mid] + ([clean(via)] if via.strip() else []))

S = {}
for r in rows('stops.txt'): S[r['stop_id']] = (float(r['stop_lat']), float(r['stop_lon']), stop_name(r['stop_name']))
trip = {}
for t in rows('trips.txt'): trip.setdefault(t['route_id'], t['trip_id'])
back = {v: k for k, v in trip.items()}
seq = collections.defaultdict(list)
for s in rows('stop_times.txt'):
    if s['trip_id'] in back and s['stop_id'] in S: seq[back[s['trip_id']]].append((int(s['stop_sequence']), s['stop_id']))

R, dropped = [], collections.Counter()
TRAIN = {'ROUTE_880801': 'LRT-2', 'ROUTE_880747': 'LRT-1', 'ROUTE_880854': 'MRT-3'}
for r in rows('routes.txt'):
    rid = r['route_id']; ids = [i for _, i in sorted(seq.get(rid, []))]
    ids = [i for n, i in enumerate(ids) if n == 0 or i != ids[n-1]]
    if len(ids) < 3: dropped['short'] += 1; continue
    gap = max(km(S[a], S[b]) for a, b in zip(ids, ids[1:]))
    if r['route_type'] in ('0', '1', '2'):
        kind = 'train'
        if 'PNR' in S[ids[0]][2]: dropped['pnr (stopped running in Metro Manila in 2024)'] += 1; continue
    else:
        kind = 'jeepney' if 'PUJ' in rid else 'bus'
        if gap > 4: dropped['gap'] += 1; continue
    a, b, via = split(r['route_long_name'])
    R.append(dict(id=rid.replace('LTFRB_', '').lower(), kind=kind, a=a, b=b, via=via, ids=ids, raw=r['route_long_name'], short=r['route_short_name']))

# Names with no dash ("Balut Divisoria"): split them using names seen elsewhere
known = collections.Counter(x for r in R if r['b'] for x in (r['a'], r['b']))
for r in R:
    if r['b']: continue
    w = r['a'].split(' '); best = None
    for i in range(1, len(w)):
        p, q = ' '.join(w[:i]), ' '.join(w[i:]); score = (known[p] > 0) * 2 + (known[q] > 0) * 2 + min(known[p] + known[q], 40) / 100
        if best is None or score > best[0]: best = (score, p, q)
    if best and best[0] >= 2: r['a'], r['b'] = best[1], best[2]
    elif len(w) == 2: r['a'], r['b'] = w
# Where is each named place? The spot where most of its routes end. Every route
# has two ends, so start with the best-known names: once Cubao is placed, the
# other end of "Cubao - Silangan" must be Silangan.
named = collections.defaultdict(list)
for r in R:
    for n, other in ((r['a'], r['b']), (r['b'], r['a'])):
        if n: named[n].append((S[r['ids'][0]], S[r['ids'][-1]], other))
place = {}
for n, trips in sorted(named.items(), key=lambda x: -len(x[1])):
    pts = []
    for s, e, other in trips:
        if other in place and other != n:
            spot = place[other][0]
            pts.append(e if km(s, spot) < km(e, spot) else s)
        else: pts += [s, e]
    best = max(pts, key=lambda p: sum(km(p, q) < 1.2 for q in pts))
    place[n] = (best, sum(km(best, q) < 1.2 for q in pts), len(trips))
swapped = 0
for r in R:
    if not r['b'] or r['kind'] == 'train': continue
    s, e = S[r['ids'][0]], S[r['ids'][-1]]
    if km(s, place[r['b']][0]) + km(e, place[r['a']][0]) + .5 < km(s, place[r['a']][0]) + km(e, place[r['b']][0]): r['a'], r['b'] = r['b'], r['a']; swapped += 1

used = {}; stops = []
def idx(i):
    k = (round(S[i][0], 4), round(S[i][1], 4))
    if k not in used: used[k] = len(stops); stops.append([k[0], k[1], S[i][2]])
    return used[k]
seen, routes = set(), []
for r in R:
    q = [idx(i) for i in r['ids']]; q = [x for n, x in enumerate(q) if n == 0 or x != q[n-1]]
    key = (r['a'], r['b'], tuple(q))
    if key in seen: dropped['duplicate'] += 1; continue
    seen.add(key)
    a, b = r['a'], r['b'] or re.sub(r'(?i)[ /]*loop.*', '', r['a']) + ' loop'
    if r['kind'] == 'train': r['via'] = TRAIN.get(r['id'].upper(), r['short'])
    routes.append([r['id'], r['kind'][0], a, b, r['via'], q])
    if r['kind'] == 'train': routes.append([r['id'] + '-back', 't', b, a, r['via'], q[::-1]])
places = sorted(([n, round(p[0], 4), round(p[1], 4), c] for n, (p, c, t) in place.items() if len(n) > 2 and (c >= 2)), key=lambda x: -x[3])
json.dump(dict(stops=stops, routes=routes, places=places), open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(stops), len(routes), len(places), dict(dropped), 'swapped', swapped, 'no b', sum(r[3].endswith(' loop') for r in routes))
