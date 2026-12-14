"""Cumulative counts across research batch files (opportunities and services), deduplicated by external_id / key.
Usage: python3 scripts/opps/count.py  → prints a summary and writes research/COUNTS-RESEARCH.json"""
import glob, json, collections
KIND_SERVICE = {'service'}
seen, rows = {}, []
HAND = ('2026-12-opps-0', '/w-')
files = sorted(glob.glob('research/opportunities/*.json') + glob.glob('research/services/*.json'))
for f in files:
    if f.endswith('-rejected.json') or 'queue' in f: continue
    try: b = json.load(open(f))
    except Exception: continue
    for l in b.get('listings', []):
        if l.get('_audit_outcome'): continue  # duplicates/expired/rejected by audit are counted separately
        ident = l.get('external_id') or l['key']
        prev = seen.get(ident)
        # keep the strongest record for a duplicate (verified beats unverified); later files win ties
        if prev and prev['status'] == 'verified' and (l['status'] != 'verified' or any(h in prev['_file'] for h in HAND)): continue
        l['_file'] = f; seen[ident] = l
rej = []
for f in glob.glob('research/opportunities/*-rejected.json'):
    rej += json.load(open(f)).get('rejected', [])
svc = [l for l in seen.values() if l.get('checklist_type') == 'service']
opp = [l for l in seen.values() if l.get('checklist_type') != 'service']
st = collections.Counter(l['status'] for l in opp)
ver = [l for l in opp if l['status'] == 'verified']
out = {
    'opportunities': dict(st), 'verified_by_applicant': dict(collections.Counter(l.get('applicant_type', 'unknown') for l in ver)),
    'verified_by_country': dict(collections.Counter(l.get('country_code') for l in ver).most_common()),
    'verified_by_language': dict(collections.Counter(l.get('language') for l in ver)),
    'services': dict(collections.Counter(l['status'] for l in svc)), 'services_countries': sorted({l.get('country_code') for l in svc}),
    'rejected_or_closed_in_files': len(rej), 'files': len(files),
}
json.dump(out, open('research/COUNTS-RESEARCH.json', 'w'), indent=1)
print(json.dumps(out, indent=1))
