"""Builds the import candidate file: every Verified opportunity research record, deduplicated exactly as count.py
does (hand-researched records win), with audit outcomes excluded. Community services are exported separately.
Writes research/import/verified-opportunities.json (+ .manifest.json with counts and a checksum)."""
import glob, json, hashlib, collections, datetime, re
HAND = ('2026-12-opps-0',)
seen = {}
for f in sorted(glob.glob('research/opportunities/*.json')):
    if re.search(r'rejected|queue', f): continue
    b = json.load(open(f))
    for l in b.get('listings', []):
        if l.get('_audit_outcome') or l.get('status') != 'verified' or l.get('checklist_type') == 'service': continue
        ident = l.get('external_id') or l['key']
        prev = seen.get(ident)
        if prev and any(h in prev[0] for h in HAND): continue
        seen[ident] = (f, l)
# second pass: same normalised title + provider counts as one listing
def norm(s): return re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()
final, titles, dups = [], {}, 0
for ident, (f, l) in sorted(seen.items(), key=lambda kv: (0 if any(h in kv[1][0] for h in HAND) else 1, kv[1][0])):
    t = norm(l['title']) + '|' + norm(l['organization']['name'])
    if t in titles: dups += 1; continue
    titles[t] = 1
    l = {k: v for k, v in l.items() if not k.startswith('_')}
    final.append(l)
today = datetime.date.today().isoformat()
out = {'batch': f'verified-opportunities-{today}', 'format': 3, 'created': today, 'focus': 'All verified opportunity research records (deduplicated) — import candidates.', 'listings': final}
s = json.dumps(out, ensure_ascii=False, indent=1)
open('research/import/verified-opportunities.json', 'w').write(s)
m = {'created': today, 'records': len(final), 'sha256': hashlib.sha256(s.encode()).hexdigest(), 'title_duplicates_dropped': dups,
     'by_applicant': dict(collections.Counter(l.get('applicant_type') for l in final)), 'by_category': dict(collections.Counter(l['category'] for l in final)),
     'by_source': dict(collections.Counter(l.get('source_key') for l in final))}
json.dump(m, open('research/import/verified-opportunities.manifest.json', 'w'), indent=1)
print(json.dumps(m, indent=1))
