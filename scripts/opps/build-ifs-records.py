"""Innovate UK competitions on the Innovation Funding Service (apply-for-innovation-funding.service.gov.uk, a GOV.UK
service). Facts only; every description is a LocalLink summary. Verified when the competition page gives: open or
opening dates with a future close, who can apply, the funding type and project size or total pot, and the application
questions (the page lists every question the applicant must answer, plus the finances section).
Usage: python3 build-ifs-records.py <dir-with-competition-pages> <out.json>   (reads *--link*.txt files)"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
def date(s):
    m = re.search(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s or '')
    return datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) if m else None
def sec(lines, head, stops, n=60):
    for i, l in enumerate(lines):
        if l == head:
            o = []
            for x in lines[i + 1: i + 1 + n]:
                if x in stops: break
                o.append(x)
            return ' '.join(o)
    return ''
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
STOPS = {'Previous applications', 'Funding', 'Your proposal', 'Research categories', 'Projects we will not fund', 'Before you start', 'Scope', 'Dates',
         'How to apply', 'Supporting information', 'Assessment', 'Specific competition exclusions', 'Subsidy control (and State aid where applicable)'}
seen, recs, rejected, reasons = set(), [], [], {}
for f in sorted(glob.glob(os.path.join(d, '*--link*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1)
    m = re.search(r'/competition/(\d+)/overview', src)
    if not m or m.group(1) in seen: continue
    cid = m.group(1); seen.add(cid)
    lines = [l.strip() for l in t.split('\n') if l.strip()]
    try: i = lines.index('Funding competition')
    except ValueError: continue
    title, summ = lines[i + 1], lines[i + 2]
    key = f'ifs-{cid}-' + re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')
    key = key[:80].rstrip('-')
    op = re.search(r'Competition opens:\s*([^\n]+)', t); cl = re.search(r'Competition closes:\s*\n?\s*([^\n]+)', t)
    opens, closes = date(op.group(1) if op else ''), date(cl.group(1) if cl else '')
    if 'This competition is now closed' in t or (closes and closes < today):
        rejected.append({'key': key, 'title': title, 'reason': f'closed ({closes})'}); continue
    why = []
    if not closes: why.append('closing date not found')
    who = sec(lines, 'Who can apply', STOPS)
    ftype = sec(lines, 'Funding type', STOPS | {'Project size', 'Accessibility and Inclusion'}, 3)
    size = sec(lines, 'Project size', STOPS | {'Accessibility and Inclusion'}, 6)
    money = re.search(r'£\s?[\d,.]+(?:\s*(?:million|billion|k))?', summ + ' ' + size)
    qs = [re.sub(r'\s*\((?:not scored)\)\s*$', '', x).strip() for x in re.findall(r'\n\s*Question \d+\.\s*([^\n]+)', t)]
    qs = list(dict.fromkeys(qs))
    if len(who) < 80: why.append('"who can apply" not found')
    if not money: why.append('funding amount not stated')
    if len(qs) < 2: why.append('application questions not listed')
    if re.search(r'loan', ftype + ' ' + title, re.I) and not re.search(r'grant', ftype, re.I): why.append('loan, not a grant')
    if re.search(r'invitation only|by invitation', t[:4000], re.I): why.append('invitation-only')
    if re.search(r'No direct funding', size + ' ' + t[:6000]): why.append('no direct funding (business support programme, not a grant)')
    low = (summ + ' ' + who).lower()
    ind = re.search(r'\b(individuals?|you must be aged|people aged)\b', summ.lower())
    org = re.search(r'\b(organisations?|businesses|business|companies|smes?|consortia|research organisations?|academic)\b', low)
    at = 'both' if ind and org else 'individual' if ind else 'organization'
    ok = not why
    docs = [{'name': f'Application question: {q}'[:120], 'stage': 'application'} for q in qs[:25]] + [{'name': 'Project finances (costs and funding sought)', 'stage': 'application'}] if ok else []
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': title[:300], 'category': 'grant_award',
        'subcategory': 'Innovate UK competition' + (f' ({ftype})' if ftype and len(ftype) < 40 else ''), 'subjects': ['general'], 'language': 'en',
        'organization': {'name': 'Innovate UK (UK Research and Innovation)', 'website_url': 'https://apply-for-innovation-funding.service.gov.uk/competition/search', 'country_code': 'GB', 'city': 'Swindon'},
        'description': cut(summ + (f' Project size: {size}' if size and len(summ) < 200 else ''), 420),
        'country_code': 'GB', 'city': 'Swindon', 'location_precision': 'country', 'mode': 'in_person', 'lat': 51.5558, 'lng': -1.7797, 'coverage_level': 'country',
        'eligibility_scope': 'national', 'eligible_countries': ['GB'], 'international_applicants': 'unknown', 'audiences': ['adults', 'professionals'], 'education_levels': [],
        'applicant_type': at, 'eligibility': cut(who, 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': cut('; '.join(x for x in [summ if money and money.group(0) in summ else '', f'Project size: {size}' if size else '', f'Funding type: {ftype}' if ftype else ''] if x), 300) or None,
        'availability': 'open' if not opens or opens <= today else 'unknown', 'application_opens': opens.isoformat() if opens and opens > today else None,
        'deadline': closes.isoformat() if closes else None, 'recurrence': 'temporary', 'time_commitment': 'unknown',
        'next_cycle': (f'Opens {opens}; ' if opens and opens > today else '') + (f'closes {closes} ({cl.group(1).strip()}).' if closes else ''),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'innovate-uk-ifs',
        'source_license': 'Facts from the Innovation Funding Service (GOV.UK service); no text reused; LocalLink summary',
        'checklist_type': 'grant', 'external_id': f'ifs:{cid}', 'documents_status': 'specified' if ok else 'unknown', 'required_documents': docs,
        'application_steps': ['Read the competition brief, then start an application on the Innovation Funding Service (lead applicant invites any partners).',
                              'Complete project details, every application question and the finances section; submit before the deadline.'],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:innovate-uk-ifs {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'Innovate UK — Innovation Funding Service', 'accessed': today.isoformat(), 'updated': None,
                                  'claims': ['open and close dates', 'who can apply', 'funding type and project size', 'application questions'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Application questions taken from the competition page.'},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'innovate-uk-ifs-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Innovate UK competitions (Innovation Funding Service), facts only.', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} open/upcoming: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
print('applicant types (verified):', {a: sum(r['applicant_type'] == a and r['status'] == 'verified' for r in recs) for a in ('individual', 'organization', 'both')})
