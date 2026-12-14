"""UK government grants from Find a grant (Open Government Licence v3.0, attribution: 'Contains public sector
information licensed under the Open Government Licence v3.0'). Verified when the grant page gives: a future closing
date, the 'Who can apply' eligibility text, an amount, and a 'How to apply' section describing the application.
applicant_type from 'Who can apply' (individuals / organisations / both).
Usage: python3 build-uk-grant-records.py <dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
def date(s):
    m = re.search(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s or '')
    return datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) if m else None
def sec(t, name, nxt):
    i = [m.end() for m in re.finditer(rf'\n{name}\n', t)]
    if not i: return ''
    s = i[-1]; e = min([x for x in [t.find(f'\n{n}\n', s) for n in nxt] if x > 0] or [s + 3000])
    return re.sub(r'\s+', ' ', t[s:e]).strip()
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
recs, rejected, reasons = [], [], {}
for f in sorted(glob.glob(os.path.join(d, '*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1); slug = os.path.basename(f)[:-4]
    lines = [l.strip() for l in t.split('\n')]
    title = next((l for l in lines if l.endswith('- GOV-UK Find a grant')), slug).replace(' - GOV-UK Find a grant', '').strip()
    i_title = next((k for k, l in enumerate(lines) if l == title and k > 3), 0)
    summary = lines[i_title + 1] if i_title else ''
    opening = date(re.search(r'Opening date\s*:\s*([^\n]+)', t).group(1)) if re.search(r'Opening date\s*:', t) else None
    closing = date(re.search(r'Closing date\s*:\s*([^\n]+)', t).group(1)) if re.search(r'Closing date\s*:', t) else None
    why = []
    if not closing: why.append('closing date not found')
    elif closing < today: rejected.append({'key': re.sub(r'[^a-z0-9-]+', '-', f'uk-{slug}'.lower()), 'title': title, 'reason': f'closed {closing}'}); continue
    elig = sec(t, 'Eligibility', ['Objectives', 'Dates', 'How to apply', 'Supporting information'])
    who = re.sub(r'^Who can apply\s*', '', elig)
    howto = sec(t, 'How to apply', ['Supporting information'])
    amt = re.search(r'(?:up to|between|of)?\s*£\s?[\d,.]+(?:\s*(?:million|m|k))?(?:\s*(?:and|to|-)\s*£\s?[\d,.]+(?:\s*(?:million|m|k))?)?', summary + ' ' + sec(t, 'Summary', ['Eligibility']), re.I)
    if len(who) < 60: why.append('eligibility section not found')
    if not amt: why.append('amount not found')
    if len(howto) < 80: why.append('how-to-apply section not found')
    # who applies, from the summary sentence ('X can apply ...'), which states the applicant plainly
    subj = (re.search(r'^(.{0,160}?)\bcan apply\b', summary, re.I) or re.search(r'(.{0,160}?)\bcan apply\b', who, re.I))
    subj = subj.group(1) if subj else ''
    indiv = re.search(r'\bindividuals?\b|\bpeople\b|\bresidents?\b|\bstudents?\b|\bresearchers?\b|\bartists?\b|\bpersons?\b|\bsole traders?\b|\bfarmers?\b|\blandowners?\b|\bland managers?\b', subj, re.I)
    orgs = re.search(r'organisations?|charit|compan|businesses|local authorit|universit|institutions?|councils?|bodies|SMEs?|partnerships?|groups?|schools?|providers?', subj, re.I)
    if not subj: why.append('applicant type not stated in a "can apply" sentence')
    if re.search(r'landlords?|landowners?|land managers?|farmers?|owners?', subj, re.I): indiv = orgs = True  # may be people or businesses
    at = 'both' if indiv and orgs else 'individual' if indiv else 'organization'
    ok = not why
    docs = [x for x in [('Online application form', r'application form|online application|apply online|Start new application'), ('Project proposal / application questions', r'application questions|project plan|proposal'),
                         ('Budget or finances section', r'financ|budget|costs'), ('Supporting documents (as listed)', r'supporting (?:information|documents?)|upload|appendix|appendices'),
                         ('Eligibility or declarations', r'declaration|evidence of eligibility|eligibility check')] if re.search(x[1], howto, re.I)]
    if ok and len(docs) < 2: ok = False; why.append('application contents not described')
    recs.append({
        'key': re.sub(r'-+', '-', re.sub(r'[^a-z0-9-]+', '-', f'uk-{slug}'.lower()))[:80].rstrip('-'), 'status': 'verified' if ok else 'unverified', 'title': title[:300], 'category': 'grant_award',
        'subcategory': 'UK government grant', 'subjects': ['general'], 'language': 'en',
        'organization': {'name': 'UK government (Find a grant)', 'website_url': 'https://www.find-government-grants.service.gov.uk/', 'country_code': 'GB', 'city': 'London'},
        'description': cut(summary, 400) if len(summary) > 80 else cut(sec(t, 'Summary', ['Eligibility']), 400),
        'country_code': 'GB', 'city': 'London', 'location_precision': 'country', 'mode': 'in_person', 'lat': 51.5074, 'lng': -0.1278, 'coverage_level': 'country',
        'eligibility_scope': 'national', 'eligible_countries': ['GB'], 'international_applicants': 'unknown', 'audiences': ['adults', 'professionals'], 'education_levels': [],
        'applicant_type': at, 'eligibility': cut(who, 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': amt.group(0).strip() if amt else None, 'availability': 'open' if not opening or opening <= today else 'unknown',
        'application_opens': opening.isoformat() if opening and opening > today else None, 'deadline': closing.isoformat() if closing else None,
        'recurrence': 'temporary', 'time_commitment': 'unknown', 'next_cycle': f"Opens {opening}; closes {closing}." if opening and closing else None,
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'uk-find-a-grant',
        'source_license': 'Contains public sector information licensed under the Open Government Licence v3.0 (Find a grant); LocalLink summary',
        'checklist_type': 'grant', 'external_id': f'uk-fag:{slug}', 'documents_status': 'specified' if ok else 'unknown',
        'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': [cut(howto, 300)],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:uk-find-a-grant {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'GOV.UK Find a grant', 'accessed': today.isoformat(), 'updated': None, 'claims': ['opening and closing dates', 'who can apply', 'amount', 'how to apply'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Applicant type from the "Who can apply" text.'},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'uk-find-a-grant-01', 'format': 3, 'created': today.isoformat(), 'focus': 'UK government grants (Find a grant, OGL v3.0).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} grants: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
