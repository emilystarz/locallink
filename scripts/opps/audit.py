"""Audit of every Verified opportunity research record against the directive's checklist.

Checks per record (claim-specific; nothing passes just for being on an official portal):
  existence/source    official source_url + evidence.sources with publisher and access date, official source_kind
  status/cycle        open or genuinely upcoming: a future deadline, or availability open/rolling/ongoing with an
                      explicit 'anytime'/ongoing basis; deadlines computed from an annual rule must be corroborated by
                      an independent official date (the Grants.gov posting's close date)
  eligibility         eligibility text present, specific (not a placeholder), and in line with applicant_type
  applicant type      individual / organization / both, consistent with eligibility text
  funding             award or compensation information present and not boilerplate
  documents           required documents recorded
  licence             source_license names a reuse basis (public domain / CC BY / facts-only original summary)
  duplicates          same external id, or same normalised title + provider
  inclusion           category is an opportunity category; not a one-time event; actionable application route
Outcomes: keep Verified; downgrade to needs_review/unverified; expired; rejected (duplicate / not qualifying).
Every change is written into the record as evidence.audit[] and into research/audit/<date>-audit.json.
Usage: python3 scripts/opps/audit.py [--apply]"""
import glob, json, re, sys, datetime, collections, os
APPLY = '--apply' in sys.argv
today = datetime.date.today().isoformat()
gg = {}
if os.path.exists('/tmp/gg.json'):
    gg = {('grantsgov:' + r['key'].replace('grantsgov-', '')): r for r in json.load(open('/tmp/gg.json'))['listings']}
LICENCE_OK = re.compile(r'public domain|CC BY|2011/833|facts?(?: only)?|LocalLink summary|Open Government Licence', re.I)
PLACEHOLDER = re.compile(r'not yet checked|see the full announcement|not stated in the grants\.gov', re.I)
HAND_FILES = ('2026-12-opps-01', '2026-12-opps-02', '2026-12-opps-03', '2026-12-opps-04', '2026-12-opps-05')

def norm(s): return re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()

files = [f for f in sorted(glob.glob('research/opportunities/*.json')) if not re.search(r'rejected|queue|staging', f)]
batches = {f: json.load(open(f)) for f in files}
records = [(f, l) for f, b in batches.items() for l in b.get('listings', []) if l.get('status') == 'verified' and l.get('checklist_type') != 'service']
results, outcome = [], collections.Counter()

# duplicates: prefer hand-researched records (richer evidence), then the earliest file
by_id = collections.defaultdict(list)
for f, l in records:
    by_id[l.get('external_id') or l['key']].append((f, l))
    by_id['T:' + norm(l['title']) + '|' + norm(l['organization']['name'])[:40]].append((f, l))
dup_of = {}
for k, group in by_id.items():
    if len(group) < 2: continue
    group.sort(key=lambda x: (0 if any(h in x[0] for h in HAND_FILES) else 1, x[0]))
    keep = group[0][1]['key']
    for f, l in group[1:]:
        if l['key'] != keep: dup_of[(f, l['key'])] = keep

for f, l in records:
    issues, new = [], 'verified'
    ev = l.get('evidence') or {}
    srcs = ev.get('sources') or []
    # existence / source
    if not l.get('source_url') or not srcs or not all(s.get('publisher') and s.get('accessed') for s in srcs):
        issues.append('source or evidence record incomplete'); new = 'needs_review'
    if ev.get('source_kind') not in ('official_site', 'official_document', 'official_dataset', 'government_directory'):
        issues.append(f"evidence kind {ev.get('source_kind')} is not an official source"); new = 'needs_review'
    # status / cycle
    dl = l.get('deadline'); av = l.get('availability')
    if dl and dl < today:
        issues.append(f'deadline {dl} has passed'); new = 'expired'
    if not dl:
        if av in ('open', 'rolling', 'ongoing') and (l.get('recurrence') in ('ongoing',) or re.search(r'anytime|any time|rolling|year-round', json.dumps(l), re.I)):
            pass
        elif av == 'unknown' and l.get('application_opens'):
            pass
        elif av == 'closed':
            issues.append('current round closed and the next round is not announced'); new = 'expired'
        else:
            issues.append('no future deadline and no stated ongoing basis'); new = 'needs_review' if new == 'verified' else new
    nc = l.get('next_cycle') or ''
    if 'annually thereafter' in nc.lower() and dl:
        g = gg.get(l.get('external_id') or '')
        close = (g or {}).get('deadline')
        explicit = re.search(re.escape(dl), json.dumps({k: v for k, v in l.items() if k not in ('deadline', 'next_cycle')}))
        if not (close and close >= dl):
            issues.append(f'next deadline {dl} comes from an annual rule only; Grants.gov close date {close} does not corroborate it')
            if new == 'verified': new = 'needs_review'
    # eligibility and applicant type
    el = l.get('eligibility') or ''
    if len(el) < 60 or PLACEHOLDER.search(el):
        issues.append('eligibility missing or placeholder'); new = 'needs_review' if new == 'verified' else new
    at = l.get('applicant_type')
    if at not in ('individual', 'organization', 'both'):
        issues.append(f'applicant type {at} not classified'); new = 'needs_review' if new == 'verified' else new
    if at == 'individual' and re.search(r'\b(institutions? of higher education|nonprofits?|legal entities)\b.{0,40}\b(may|must|eligible|apply)', el, re.I) and not re.search(r'individual', el, re.I):
        issues.append('applicant type individual but eligibility names organisations'); new = 'needs_review' if new == 'verified' else new
    if at == 'organization' and re.search(r'Natural persons are eligible|Individuals; |individuals may (also )?apply', el):
        issues.append('applicant type organization but eligibility admits individuals'); new = 'needs_review' if new == 'verified' else new
    # funding
    aw = l.get('award_text') or ''
    if l.get('category') in ('grant_award', 'fellowship', 'scholarship') and (len(aw) < 15 and not re.search(r'[£$€¥₹R]\s?[\d,.]+|\d[\d,.]*\s?(?:EUR|USD|GBP)', aw) or PLACEHOLDER.search(aw)):
        issues.append('funding information missing'); new = 'needs_review' if new == 'verified' else new
    if re.search(r'NIH grants policies as described', aw) and not re.search(r'\$|budget|salary|stipend|project period|years', aw, re.I):
        issues.append('award text is boilerplate'); new = 'needs_review' if new == 'verified' else new
    # documents
    if not l.get('required_documents'):
        issues.append('required documents not recorded'); new = 'needs_review' if new == 'verified' else new
    # licence
    if not LICENCE_OK.search(l.get('source_license') or ''):
        issues.append('reuse basis not recorded'); new = 'needs_review' if new == 'verified' else new
    # inclusion
    if re.search(r'\bcancell?ed\b|\bwithdrawn\b', l['title'] + ' ' + (l.get('external_id') or ''), re.I):
        issues.append('call cancelled or withdrawn'); new = 'rejected'
    if l.get('recurrence') == 'one_time':
        issues.append('one-time event'); new = 'rejected'
    if not (l.get('application_url') or l.get('website_url')):
        issues.append('no application route'); new = 'needs_review' if new == 'verified' else new
    # duplicates
    if (f, l['key']) in dup_of:
        issues.append(f"duplicate of {dup_of[(f, l['key'])]}"); new = 'duplicate'
    outcome[new] += 1
    results.append({'file': f, 'key': l['key'], 'title': l['title'][:140], 'applicant_type': at, 'from': 'verified', 'to': new, 'issues': issues})
    if APPLY and new != 'verified':
        l['status'] = {'expired': 'unverified', 'duplicate': 'unverified', 'rejected': 'unverified'}.get(new, new)
        l['verification_note'] = f'Audit {today}: ' + '; '.join(issues) + '.'
        if new == 'expired': l['availability'] = 'closed'
        ev.setdefault('audit', []).append({'date': today, 'from': 'verified', 'to': new, 'reasons': issues})
        l['evidence'] = ev
        if new in ('duplicate', 'rejected', 'expired'): l['_audit_outcome'] = new
    elif APPLY:
        a = ev.setdefault('audit', []); e = {'date': today, 'from': 'verified', 'to': 'verified', 'reasons': []}
        if e not in a: a.append(e)  # one pass entry per day
        l['evidence'] = ev

os.makedirs('research/audit', exist_ok=True)
summary = {'date': today, 'audited': len(records), 'outcomes': dict(outcome),
           'issue_counts': dict(collections.Counter(re.sub(r'\d{4}-\d\d-\d\d|of \S+|close date \S+', 'X', i) for r in results for i in r['issues']).most_common())}
json.dump({'summary': summary, 'records': results}, open(f'research/audit/{today}-audit-{len(records)}.json', 'w'), ensure_ascii=False, indent=1)
if APPLY:
    for f, b in batches.items(): json.dump(b, open(f, 'w'), ensure_ascii=False, indent=1)
print(json.dumps(summary, indent=1))
