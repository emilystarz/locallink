"""Shared duplicate check for research workers. Searches every research record (all workers, all builders) and every
worker queue for an existing opportunity or source before you research it.
  python3 scripts/opps/find-dup.py "<title or programme name>" [url]
  python3 scripts/opps/find-dup.py --source <domain-or-url>       # is this source already claimed / searched?
Prints matches (file, key, status, title). Exit code 0 = no match, 1 = possible duplicate."""
import glob, json, re, sys, difflib, urllib.parse
def norm(s): return re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()
def host(u): return urllib.parse.urlparse(u if '//' in u else 'https://' + u).netloc.lower().removeprefix('www.')
args = sys.argv[1:]; hits = []
if args and args[0] == '--source':
    h = host(args[1])
    for q in glob.glob('research/queues/*.json'):
        for s in json.load(open(q)).get('sources', []):
            if h and h in host(s.get('url', '')): hits.append((q, s.get('key'), s.get('status'), s.get('name')))
    for s in json.load(open('research/sources/registry.json'))['sources']:
        if h and h in host(s.get('url', '')): hits.append(('registry', s['key'], s.get('approval'), s.get('name')))
else:
    t = norm(args[0]); u = args[1] if len(args) > 1 else ''
    for f in glob.glob('research/opportunities/*.json'):
        if re.search(r'rejected|queue', f): continue
        for l in json.load(open(f)).get('listings', []):
            lt = norm(l.get('title'))
            same_url = u and u.rstrip('/') in {(l.get(k) or '').rstrip('/') for k in ('source_url', 'application_url', 'website_url')}
            if same_url or (t and (t in lt or lt in t or difflib.SequenceMatcher(None, t, lt).ratio() > 0.85)):
                hits.append((f, l['key'], l.get('status'), l.get('title')[:90]))
for h in hits[:30]: print(' | '.join(str(x) for x in h))
sys.exit(1 if hits else 0)
