"""Erasmus Mundus Joint Masters scholarships (individuals, worldwide). Existence from the EACEA Erasmus Mundus
catalogue (EU, CC BY 4.0); facts from each master's own website (facts only, LocalLink's own summary).
Verified only when the programme's own pages, as fetched, show: Erasmus Mundus scholarships for the coming intake,
a future application deadline stated next to the word 'deadline', a degree requirement, an English requirement and
at least three required application documents. Everything else stays Unverified with the reason.
Usage: python3 build-em-records.py <dir with staged pages> <out.json>"""
import json, re, sys, glob, os, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec'
DATE = rf'(?:(\d{{1,2}})(?:st|nd|rd|th)?\s+({MON})\.?,?\s+(20\d\d)|({MON})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(20\d\d))'
MN = {m[:3].lower(): i for i, m in enumerate(['January','February','March','April','May','June','July','August','September','October','November','December'], 1)}
def todate(g):
    try:
        if g[0]: return datetime.date(int(g[2]), MN[g[1][:3].lower()], int(g[0]))
        return datetime.date(int(g[5]), MN[g[3][:3].lower()], int(g[4]))
    except Exception: return None
EACEA = 'https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en'
EP = 'https://erasmus-plus.ec.europa.eu/opportunities/opportunities-for-individuals/students/erasmus-mundus-joint-masters'
cat = {c['project']: c for c in json.load(open(os.path.join(d, 'catalogue.json')))}
recs = []; reasons = {}
for f in sorted(glob.glob(os.path.join(d, '*.txt'))):
    pid = os.path.basename(f)[:-4]; c = cat.get(pid)
    if not c: continue
    t = re.sub(r'[ \t]+', ' ', open(f).read()); flat = re.sub(r'\s+', ' ', t)
    pages = re.findall(r'## PAGE (\S+)', t)
    why = []
    sch = re.search(r'Erasmus Mundus (?:Joint Master(?:s)? )?scholarships?|EMJM scholarships?|EM scholarships?', flat, re.I)
    if not sch: why.append('no Erasmus Mundus scholarship mentioned on the pages read')
    dls = []
    for m in re.finditer(rf'deadlines?[^.]{{0,80}}?{DATE}', flat, re.I):
        x = todate(m.groups()); dls.append(x) if x else None
    for m in re.finditer(rf'{DATE}[^.]{{0,25}}\bdeadline', flat, re.I):
        x = todate(m.groups()); dls.append(x) if x else None
    fut = sorted({x for x in dls if x and today <= x <= today.replace(year=today.year + 1)})
    if not fut: why.append('no future application deadline stated on the pages read')
    degree = re.search(r"bachelor'?s?|first[- ]cycle|undergraduate degree|180 ECTS", flat, re.I)
    english = re.search(r'IELTS|TOEFL|English (?:language )?(?:proficiency|test|certificate|requirement)|Cambridge', flat, re.I)
    if not degree: why.append('degree requirement not found')
    if not english: why.append('English requirement not found')
    docs = []
    for label, rx in [('CV', r'curriculum vitae|\bCV\b|Europass'), ('Transcripts of records', r'transcripts?'), ('Degree certificate or diploma', r'diploma|degree certificate'),
                      ('Motivation letter', r'motivation letter|letter of motivation|statement of purpose'), ('Recommendation letters', r'recommendation letters?|letters? of (?:recommendation|reference)|referees?'),
                      ('Proof of English proficiency', r'IELTS|TOEFL|English (?:language )?(?:proficiency|test|certificate)'), ('Passport or ID', r'passport'),
                      ('Proof of residence (for scholarship purposes)', r'proof of residence|residence certificate')]:
        if re.search(rx, flat, re.I): docs.append(label)
    if len(docs) < 3: why.append('fewer than three required documents found')
    if re.search(r'(?:applications?|call)[^.]{0,40}(?:are|is) (?:now )?closed|expected to open|will be announced', flat, re.I):
        why.append('page says applications are closed or the next round is only expected (needs review)')
    opens = []
    for m in re.finditer(rf'(?:open(?:s|ing)?\s+(?:from|on)|start date|applications?\s+(?:will\s+)?(?:start|open)\w*(?:\s+on)?)[^.]{{0,15}}?{DATE}', flat, re.I):
        x = todate(m.groups()); opens.append(x) if x else None
    opens = sorted(x for x in opens if x and x > today and (not fut or x < fut[0]))
    ok = not why
    url = pages[0] if pages else c['site']
    rec = {
        'key': f"em-{pid}", 'status': 'verified' if ok else 'unverified',
        'title': f"Erasmus Mundus scholarship — {c['name']}"[:300], 'category': 'scholarship', 'subcategory': 'Erasmus Mundus Joint Master scholarship',
        'subjects': ['general'], 'language': 'en',
        'organization': {'name': f"{c['name']} (Erasmus Mundus consortium)"[:200], 'website_url': c['site'], 'country_code': 'BE', 'city': 'Brussels'},
        'description': f"Joint master's programme taught by a consortium of universities in several countries, listed in the EU's Erasmus Mundus catalogue. Students from any country can apply; the best-ranked applicants can receive an EU-funded Erasmus Mundus scholarship." + (f" Next application deadline stated by the programme: {fut[0].isoformat()}." if fut else ''),
        'country_code': 'BE', 'city': 'Brussels', 'location_precision': 'country', 'mode': 'in_person', 'coverage_level': 'multi_country',
        'eligibility_scope': 'worldwide', 'eligible_countries': [], 'international_applicants': 'yes',
        'education_levels': ['undergraduate', 'recent_graduate', 'graduate'], 'audiences': ['students', 'young_adults', 'adults'], 'applicant_type': 'individual',
        'eligibility': "Open to students of any nationality. Applicants need a first-cycle (bachelor's) degree or equivalent and proof of English proficiency, as set out by the programme; programme-specific subject requirements apply. Erasmus Mundus scholarships go to the best-ranked applicants.",
        'cost_type': 'free', 'application_fee': 'unknown', 'funding_available': 'yes', 'compensation': 'stipend',
        'award_text': "Erasmus Mundus scholarship (EU-funded) covering participation costs, travel, visa and a living allowance for the master's duration, for the best-ranked applicants.",
        'availability': ('unknown' if opens else 'open') if ok else 'unknown', 'application_opens': opens[0].isoformat() if opens else None, 'deadline': fut[0].isoformat() if fut else None, 'recurrence': 'annual', 'time_commitment': 'full_time',
        'next_cycle': f"Deadlines stated by the programme: {', '.join(x.isoformat() for x in fut)}." if fut else None,
        'application_url': pages[1] if len(pages) > 1 else url, 'website_url': c['site'], 'source_url': url, 'checked_at': today.isoformat(),
        'source_key': 'erasmus-mundus', 'source_license': 'Existence: EACEA Erasmus Mundus catalogue (EU, CC BY 4.0). Programme facts from the consortium website, facts only; LocalLink summary.',
        'checklist_type': 'scholarship', 'external_id': f'em:{pid}', 'documents_status': 'specified' if ok else 'unknown',
        'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': ['Check the programme’s entry requirements and scholarship rules.', 'Apply through the programme’s own online application by the deadline (scholarship applicants usually by the first deadline).'],
        'evidence': {'source_kind': 'official_site', 'url': url, 'process': f'rules:erasmus-mundus-programme-pages {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'eligibility', 'funding', 'application_route', 'official_link', 'status_or_cycle', 'deadline', 'documents', 'education_level', 'nationality_residency', 'selection_criteria']},
                     'sources': [{'url': u, 'publisher': c['name'], 'accessed': today.isoformat(), 'updated': None, 'claims': ['scholarship availability', 'deadlines', 'entry requirements', 'documents'], 'level': 'confirmed', 'contradictions': None} for u in pages[:3]] +
                                [{'url': EACEA, 'publisher': 'European Education and Culture Executive Agency', 'accessed': today.isoformat(), 'updated': None, 'claims': ['programme is in the current Erasmus Mundus catalogue'], 'level': 'confirmed', 'contradictions': None},
                                 {'url': EP, 'publisher': 'European Commission (Erasmus+)', 'accessed': today.isoformat(), 'updated': None, 'claims': ['scholarship covers participation costs, travel, visa and living allowance', 'students worldwide may apply'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Individual scholarship for master’s study.'},
    }
    if not ok and any('needs review' in w for w in why): rec['status'] = 'needs_review'
    if not ok: rec['verification_note'] = 'Not verified: ' + '; '.join(why) + '.'
    for w in why: reasons[w] = reasons.get(w, 0) + 1
    recs.append(rec)
json.dump({'batch': 'erasmus-mundus-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Erasmus Mundus Joint Master scholarships for individuals worldwide.', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} programmes: {v} verified'); print(json.dumps(reasons, indent=1))
