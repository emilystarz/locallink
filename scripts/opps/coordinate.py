"""Coordinator round: merge workers' proposed sources into the registry (always as pending_review — approval stays a
separate, documented decision), apply the facts-only wording step to facts-only batches, then audit, count, export
and measure. Run from the repo root after `git pull`.
Usage: python3 scripts/opps/coordinate.py"""
import glob, json, subprocess, re
reg = json.load(open('research/sources/registry.json')); have = {s['key'] for s in reg['sources']}; added = []
for f in sorted(glob.glob('research/sources/proposed/*.json')):
    d = json.load(open(f)); items = d if isinstance(d, list) else d.get('sources', list(d.values()) if isinstance(d, dict) else [])
    for s in items:
        if not isinstance(s, dict) or not s.get('key') or s['key'] in have: continue
        s = {**s, 'approval': 'pending_review', 'proposed_by': f.split('/')[-1][:-5]}
        reg['sources'].append(s); have.add(s['key']); added.append(s['key'])
json.dump(reg, open('research/sources/registry.json', 'w'), ensure_ascii=False, indent=1)
print('registry: added pending sources', added)
facts = [f for f in glob.glob('research/opportunities/*-0[0-9].json') if not re.search(r'rejected|/w-|2026-12-opps', f)]
subprocess.run(['python3', 'scripts/opps/facts-only.py', *facts], check=True)
for f in sorted(glob.glob('research/opportunities/w-*.json')):
    r = subprocess.run(['node', 'scripts/validate-batch.mjs', f], capture_output=True, text=True); print(f, r.stdout.strip().split('\n')[-1])
for cmd in (['python3', 'scripts/opps/audit.py', '--apply'], ['python3', 'scripts/opps/count.py'], ['python3', 'scripts/opps/export-verified.py'], ['python3', 'scripts/opps/throughput.py']):
    r = subprocess.run(cmd, capture_output=True, text=True); print(' '.join(cmd[1:2]), (r.stdout.strip().split('\n') or [''])[-1][:300], r.stderr[-300:])
m = json.load(open('research/import/verified-opportunities.manifest.json')); print(json.dumps(m.get('tiers')), json.dumps(m.get('by_applicant')))
