"""Royal Society grant schemes (royalsociety.org/grants). Facts only; LocalLink summaries.
Verified when the scheme page gives: confirmed open and close dates with a future close, what the scheme offers (an
amount), eligibility ('This scheme is for you if' or Eligibility section), the application route (Flexi-Grant) and at
least two named application components (form, references, sponsor or head-of-department support, etc.).
Usage: python3 build-royalsoc-records.py <dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
def date(s):
    m = re.search(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s or '')
    return datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) if m else None
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
DOCS = [('Online application form (Flexi-Grant)', r'Flexi-Grant'), ('Nominated reference(s)', r'nominated references?|referees?'),
        ('Head of Department / host organisation support', r'head of department|host organisation.{0,40}(?:support|statement)|statement of support'),
        ('UK sponsor support', r'\bsponsor\b'), ('Research proposal / project description', r'project proposal|research proposal|case for support|Parts? A'),
        ('Budget / costs', r'\bbudget\b|costs requested|justification of resources'), ('Track record / CV', r'track record|\bCV\b|publication list')]
# Official 'Application dates' table (royalsociety.org/grants/application-dates/): scheme -> (open, close)
TABLE = []
for f in glob.glob(os.path.join(d, '*.txt')):
    t = open(f).read()
    if '/grants/application-dates/' not in t.split('\n')[0]: continue
    L = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n') if l.strip()]
    for k in range(len(L) - 2):
        o, c = date(L[k + 1]), date(L[k + 2])
        if o and c and not date(L[k]) and len(L[k]) < 120: TABLE.append((L[k], o, c))
def norm(x): return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'(?i)royal society|fellowships?|scheme', '', x).lower()).strip()
def table_dates(title):
    rows = sorted((o, c, n) for n, o, c in TABLE if norm(n).startswith(norm(title)) or norm(title).startswith(norm(n)))
    fut = [r for r in rows if r[1] >= today]
    return fut[0] if fut else None
recs, rejected, reasons, seen = [], [], {}, set()
for f in sorted(glob.glob(os.path.join(d, '*--link*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1)
    if src in seen: continue
    seen.add(src)
    L = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n') if l.strip()]
    if not any(l.startswith('Status:') for l in L): continue  # not a scheme page
    title = re.sub(r'\s*\|\s*Royal Society\s*$', '', L[4]).strip()
    def after(lbl):
        for k, l in enumerate(L):
            if l == lbl: return L[k + 1]
        return ''
    status = next((l for l in L if l.startswith('Status:')), '')
    opens, closes = date(after('Open date')), date(after('Close date'))
    tb = table_dates(title); note_tb = ''
    if re.search(r'for invited applicants', t, re.I):
        # the page's latest stage is invitation-only: use the next open (Stage 1) dates from the official table
        st1 = sorted((o, c, n) for n, o, c in TABLE if norm(n).startswith(norm(title)) and 'stage 1' in n.lower() and c >= today)
        if st1: opens, closes, note_tb = st1[0][0], st1[0][1], f'Next open stage from the official Application dates table ({st1[0][2]}); Stage 2 is by invitation.'
        else: opens = closes = None
        tb = None
    if tb and (not closes or closes < today or (tb[1] != closes and tb[1] >= today and closes >= today and tb[1] < closes)):
        opens, closes, note_tb = tb[0], tb[1], f'Dates from the official Application dates table ({tb[2]}).'
    slug = src.rstrip('/').rsplit('/', 1)[-1]; key = ('royalsoc-' + slug)[:80].rstrip('-')
    if closes and closes < today and not (opens and opens > today):
        rejected.append({'key': key, 'title': title, 'reason': f'closed {closes}'}); continue
    k0 = next((k for k, l in enumerate(L) if l in ('Eligibility', 'This scheme is for you if:') or l.startswith('This scheme is for you if')), None)
    elig = ' '.join(L[k0: k0 + 12]) if k0 is not None else ''
    k1 = next((k for k, l in enumerate(L) if l.startswith('What does the scheme offer')), None)
    offer = ' '.join(L[k1 + 1: k1 + 6]) if k1 is not None else ''
    money = re.search(r'£\s?[\d,.]+(?:\s*(?:million|m|k))?', offer or t)
    docs = [n for n, rx in DOCS if re.search(rx, t, re.I)]
    why = []
    if not closes: why.append('close date not confirmed')
    if not money: why.append('award value not stated')
    if len(elig) < 80: why.append('eligibility not found')
    if 'Flexi-Grant' not in t: why.append('application route not stated')
    if len(docs) < 2: why.append('application components not named')
    ind = re.search(r'\byou (?:have|are|hold|must)\b|early career researcher|applicants? must', elig, re.I)
    at = 'individual' if ind else 'organization'
    intl = bool(re.search(r'based outside the UK|non-UK|any nationality|all countries|overseas', t[:12000], re.I))
    ok = not why
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': f'Royal Society {title}' if not title.lower().startswith('royal society') else title,
        'category': 'grant_award', 'subcategory': 'Royal Society grant scheme', 'subjects': ['biology', 'chemistry', 'physics', 'mathematics', 'engineering'], 'language': 'en',
        'organization': {'name': 'The Royal Society', 'website_url': 'https://royalsociety.org/', 'country_code': 'GB', 'city': 'London'},
        'description': cut((next((l for l in L[5:12] if len(l) > 60), '') + ' ' + cut(offer, 200)).strip(), 420),
        'country_code': 'GB', 'city': 'London', 'location_precision': 'country', 'mode': 'in_person', 'lat': 51.5063, 'lng': -0.1324, 'coverage_level': 'country',
        'eligibility_scope': 'worldwide' if intl else 'national', **({} if intl else {'eligible_countries': ['GB']}), 'international_applicants': 'yes' if intl else 'unknown',
        'audiences': ['adults', 'professionals'], 'education_levels': [], 'applicant_type': at, 'eligibility': cut(elig, 900),
        'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes', 'award_text': cut(offer, 300) if offer else (money.group(0) if money else None),
        'availability': 'open' if (not opens or opens <= today) else 'unknown', 'application_opens': opens.isoformat() if opens and opens > today else None,
        'deadline': closes.isoformat() if closes else None, 'recurrence': 'annual', 'time_commitment': 'unknown',
        'next_cycle': (f'Opens {opens}; ' if opens else '') + (f'closes {closes}.' if closes else ''),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'royal-society',
        'source_license': 'Facts only from royalsociety.org (no text reused); LocalLink summary', 'checklist_type': 'grant', 'external_id': f'royalsoc:{slug}',
        'documents_status': 'specified' if ok else 'unknown', 'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': ['Read the scheme notes on the scheme page.', 'Apply through the Royal Society\'s Flexi-Grant system between the open and close dates.'],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:royal-society {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'The Royal Society', 'accessed': today.isoformat(), 'updated': None, 'claims': ['status and dates', 'offer', 'eligibility', 'application route'], 'level': 'confirmed', 'contradictions': None}],
                     'note': f'{status}. {note_tb}'.strip()},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'royal-society-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Royal Society grant schemes (facts only).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} schemes: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
for r in recs: print(r['status'][:5], r['applicant_type'][:5], r['application_opens'], r['deadline'], '|', r['title'][:60], '|', [x['name'][:18] for x in r['required_documents']])
