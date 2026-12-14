"""Measures the research pipeline from the files actually in the repository (no estimates).
Per source: candidates read, records built, verified, unverified, needs review, closed/expired (rejected files),
duplicates (latest audit), and licensing status from research/sources/registry.json. Also verified-over-time from the
export manifest history and worker queue status. Writes research/THROUGHPUT.json and prints a summary.
Usage: python3 scripts/opps/throughput.py"""
import collections, glob, json, os, re, subprocess
R = json.load(open('research/sources/registry.json'))['sources']; REG = {s['key']: s for s in R}
per = collections.defaultdict(lambda: collections.Counter())
for f in sorted(glob.glob('research/opportunities/*.json')):
    if f.endswith('queue.json'): continue
    d = json.load(open(f))
    if f.endswith('-rejected.json'):
        src = None
        base = f.replace('-rejected.json', '.json')
        if os.path.exists(base):
            ls = json.load(open(base)).get('listings', [])
            src = ls[0]['source_key'] if ls else None
        src = src or os.path.basename(base).rsplit('-', 1)[0]
        per[src]['closed_or_rejected'] += len(d.get('rejected', []))
        continue
    for l in d.get('listings', []):
        s = l.get('source_key') or '?'
        per[s]['built'] += 1
        per[s][l.get('status', '?')] += 1
        per[s]['individual_or_both_verified'] += int(l.get('status') == 'verified' and l.get('applicant_type') in ('individual', 'both'))
        per[s]['non_english'] += int(l.get('language', 'en') != 'en')
aud = sorted(glob.glob('research/audit/*-audit-*.json'), key=os.path.getmtime)
dups = collections.Counter()
if aud:
    a = json.load(open(aud[-1]))
    for x in a.get('records', a.get('results', [])) if isinstance(a, dict) else []:
        if 'duplicate' in json.dumps(x.get('reasons', '')).lower(): dups[x.get('source_key', '?')] += 1
rows = []
for s, c in sorted(per.items(), key=lambda kv: -kv[1]['verified']):
    built = c['built']; v = c['verified']
    rows.append({'source': s, 'licence_status': REG.get(s, {}).get('approval', 'not in registry'), 'records_built': built, 'verified': v,
                 'unverified': c['unverified'], 'needs_review': c['needs_review'], 'closed_or_rejected': c['closed_or_rejected'], 'duplicates_in_latest_audit': dups[s],
                 'verified_rate_of_open': round(v / built, 3) if built else None, 'individual_or_both_verified': c['individual_or_both_verified'], 'non_english_records': c['non_english']})
hist = []
try:
    log = subprocess.run(['git', 'log', '--format=%H %cI', '--', 'research/import/verified-opportunities.manifest.json'], capture_output=True, text=True).stdout.split('\n')
    for line in log:
        if not line.strip(): continue
        h, t = line.split()
        try: m = json.loads(subprocess.run(['git', 'show', f'{h}:research/import/verified-opportunities.manifest.json'], capture_output=True, text=True).stdout)
        except Exception: continue
        hist.append({'commit_time': t, 'verified': m.get('records')})
except Exception: pass
queues = {}
for q in glob.glob('research/queues/*.json'):
    d = json.load(open(q)); st = collections.Counter(x.get('status') for x in d.get('sources', []))
    queues[os.path.basename(q)[:-5]] = dict(st)
tot = collections.Counter()
for r in rows:
    for k in ('records_built', 'verified', 'unverified', 'needs_review', 'closed_or_rejected', 'individual_or_both_verified', 'non_english_records'): tot[k] += r[k] or 0
out = {'totals': dict(tot), 'by_source': rows, 'verified_history': hist[::-1], 'worker_queues': queues}
json.dump(out, open('research/THROUGHPUT.json', 'w'), indent=1, ensure_ascii=False)
print(json.dumps(dict(tot)))
for r in rows: print(f"{r['source']:24} {r['licence_status']:24} built {r['records_built']:5} verified {r['verified']:4} unverified {r['unverified']:4} closed {r['closed_or_rejected']:5} rate {r['verified_rate_of_open']}")
