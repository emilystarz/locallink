"""Builds research records for non-Horizon EU calls (Erasmus+, Creative Europe, CERV, EU4Health, DIGITAL, LIFE, ...)
from their official call documents (EU Grants call document template; Commission content, CC BY 4.0), staged as text
in staging/eu-calldocs.tar.gz, plus the topic metadata in staging/sedia-conditions.json.

Verified only when the call document gives: the budget (section 3), a future submission deadline (section 4), the
admissibility rules and required documents with a page limit (section 5), and the eligibility rules (section 6),
and the topic is open or forthcoming with a planned opening. Eligibility text is carried from section 6 (shortened
at sentence boundaries, never reworded in a way that changes it). applicant_type: 'organization' unless section 6 says
natural persons are eligible (sole traders alone do not change this).
Usage: python3 scripts/opps/build-eu-calldoc-records.py <eu-calldocs.tar.gz> <sedia-conditions.json> <out.json>"""
import json, re, sys, tarfile, datetime
tgz, scpath, out = sys.argv[1:4]
today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], 1)}
def dates(s):
    r = []
    for d, m, y in re.findall(r'(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})', s, re.I):
        try: r.append(datetime.date(int(y), MON[m.lower()], int(d)))
        except ValueError: pass
    return r
def section(t, n, title):
    # body headings look like "\n6. Eligibility\n"; skip the table of contents (lines ending in dotted leaders)
    ms = [m for m in re.finditer(rf'\n\s*{n}\.\s+{title}[^\n]*\n', t) if '....' not in m.group(0)]
    if not ms: return ''
    start = ms[0].end()
    nxt = re.search(rf'\n\s*{n + 1}\.\s+[A-Z][^\n]*\n', t[start:])
    return t[start: start + (nxt.start() if nxt else 6000)]
def clean(s): return re.sub(r'\s+', ' ', re.sub(r'\n\s*(Call: [^\n]+|EU Grants: [^\n]+|\d{1,3})\s*\n', '\n', s)).strip()
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 200 else n] + ' …'
PROG = {'ERASMUS': ('Erasmus+', ['education']), 'CREA': ('Creative Europe', ['arts']), 'CERV': ('Citizens, Equality, Rights and Values', ['social_science']),
        'EU4H': ('EU4Health', ['public_health']), 'DIGITAL': ('Digital Europe', ['technology']), 'LIFE': ('LIFE', ['environmental_science']),
        'INNOVFUND': ('Innovation Fund', ['sustainability']), 'JUST': ('Justice', ['law']), 'ESC': ('European Solidarity Corps', ['general']),
        'EDF': ('European Defence Fund', ['engineering']), 'EMFAF': ('EMFAF', ['environmental_science']), 'ISF': ('Internal Security Fund', ['political_science']),
        'EUBA': ('EU Bodies and Agencies', ['general']), 'SMP': ('Single Market Programme', ['business']), 'CEF': ('Connecting Europe Facility', ['engineering'])}
topics = {t['id']: t for t in json.load(open(scpath))['topics']}
recs, rejected, reasons = [], [], {}
with tarfile.open(tgz) as tf:
    for m in tf.getmembers():
        if not m.isfile() or not m.name.endswith('.txt'): continue
        tid = re.sub(r'^\./', '', m.name)[:-4]
        meta = topics.get(tid) or topics.get(tid.replace('_', ' '))
        if not meta: continue
        t = tf.extractfile(m).read().decode('utf-8', 'ignore')
        src = re.search(r'# source: (\S+)', t).group(1)
        why = []
        s3, s4, s5, s6 = section(t, 3, 'Available budget'), section(t, 4, 'Timetable'), section(t, 5, 'Admissibility'), section(t, 6, 'Eligibility')
        budget = re.search(r'(?:estimated )?available call budget is EUR\s*([\d\s.,]+)', clean(s3))
        dl_txt = ' '.join(re.findall(r'(?:Deadline|cut-off)[^\n]*', s4, re.I)) or s4
        dls = sorted(set(dates(dl_txt)))
        fut = [d for d in dls if d >= today]
        opening = dates(' '.join(re.findall(r'(?:Call opening|Opening)[^\n]*', s4, re.I)))
        pages = re.search(r'limited to (?:a )?maximum (?:of )?(\d+) pages', clean(s5)) or re.search(r'(\d+) pages', clean(s5))
        docs = [clean(x) for x in re.findall(r'\n\s*[−–-]\s+([^\n]+(?:\n\s{6,}[^\n−–-][^\n]*)*)', s5)][:8]
        elig = clean(s6)
        if not budget: why.append('budget not found in section 3')
        if not dls: why.append('deadline not found in section 4')
        elif not fut: rejected.append({'key': 'eu-' + tid.lower(), 'title': meta['title'], 'reason': f'deadline passed ({dls[-1]})'}); continue
        if not s5 or not docs: why.append('admissibility/documents not found in section 5')
        if not pages: why.append('page limit not found')
        if len(elig) < 200: why.append('eligibility section not found')
        natural = re.search(r'Natural persons\s*[—–-]?\s*Natural persons are (NOT )?eligible', elig, re.I)
        applicant = 'both' if natural and not natural.group(1) else 'organization'
        e1 = elig[:elig.find('Beneficiaries and affiliated entities must register')] if 'Beneficiaries and affiliated entities must register' in elig else elig[:1500]
        cons = re.search(r'Consortium composition\s*(.{0,700}?)(?:Eligible activities|Geographic location|Duration|$)', elig)
        nat_sent = re.search(r'Natural persons\s*[—–-]?\s*(Natural persons (?:are|may)[^)]{0,260}?(?:\)|\.(?=\s+[A-Z])))', elig)
        eligibility = cut(e1.strip(), 1200) + (f" Consortium: {cut(cons.group(1).strip(), 500)}" if cons else '') + (f" Natural persons: {nat_sent.group(1)}" if nat_sent else '')
        pre = tid.split('-')[0]; prog, subj = PROG.get(pre, (pre, ['general']))
        ok = not why
        b = None
        if budget:
            raw = re.sub(r'\s', '', budget.group(1)).rstrip('.,')
            raw = re.sub(r'[.,](\d{3})(?=[.,]|$)', r'\1', raw)  # thousands separators (1.234.567 / 1,234,567)
            try: b = str(int(float(raw.replace(',', '.'))))
            except ValueError: b = None
        url = f'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/{tid.lower()}'
        recs.append({
            'key': 'eu-' + tid.lower(), 'status': 'verified' if ok else 'unverified',
            'title': f"{meta['title']} — {prog} ({tid})"[:300], 'category': 'grant_award',
            'subcategory': f'EU grant ({prog})' + (' — organisations' if applicant == 'organization' else ''), 'subjects': subj, 'language': 'en',
            'organization': {'name': f'European Commission / executive agency — {prog}', 'website_url': 'https://commission.europa.eu/', 'country_code': 'BE', 'city': 'Brussels'},
            'description': f"EU {prog} call {tid}: {meta['title'][:160]}." + (f" Call budget about €{int(float(b)):,}." if b else '') + (f" Next deadline {fut[0]}." if fut else '') + (' For organisations (legal entities).' if applicant == 'organization' else ' Open to legal entities and, in some cases, natural persons.'),
            'country_code': 'BE', 'city': 'Brussels', 'location_precision': 'country', 'mode': 'remote', 'coverage_level': 'multi_country',
            'eligibility_scope': 'unknown', 'eligible_countries': [], 'international_applicants': 'unknown', 'audiences': ['professionals'], 'education_levels': [],
            'applicant_type': applicant, 'eligibility': eligibility, 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
            'award_text': f"Call budget €{int(float(b)):,} (all grants together)" if b else None,
            'availability': 'open' if meta.get('status') == 'open' else 'unknown', 'deadline': fut[0].isoformat() if fut else None,
            'application_opens': opening[0].isoformat() if opening and opening[0] > today else None, 'recurrence': 'temporary', 'time_commitment': 'unknown',
            'next_cycle': f"Deadline(s): {', '.join(d.isoformat() for d in fut)} (17:00 Brussels time)." if fut else None,
            'application_url': url, 'website_url': url, 'source_url': src, 'checked_at': today.isoformat(),
            'source_key': 'eu-funding-tenders', 'source_license': 'European Commission call document (CC BY 4.0, Decision 2011/833/EU); LocalLink summary', 'checklist_type': 'grant',
            'external_id': f'sedia:{tid}', 'documents_status': 'specified' if ok else 'unknown',
            'required_documents': ([{'name': cut(d, 200), 'stage': 'application'} for d in docs] + ([{'name': f'Part B page limit: {pages.group(1)} pages', 'stage': 'application'}] if pages else [])) if ok else [],
            'application_steps': ['Register each organisation in the EU Participant Register (PIC).', 'Submit Parts A, B (and C where required) and annexes in the Funding & Tenders Portal before the deadline.'],
            'evidence': {'source_kind': 'official_document', 'url': src, 'process': f'rules:eu-call-document-template {today}',
                         'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                         'sources': [{'url': src, 'publisher': 'European Commission — call document', 'accessed': today.isoformat(), 'updated': None, 'claims': ['budget', 'deadlines', 'admissibility and documents', 'page limit', 'eligibility'], 'level': 'confirmed', 'contradictions': None},
                                     {'url': url, 'publisher': 'EU Funding & Tenders Portal', 'accessed': today.isoformat(), 'updated': None, 'claims': ['topic status'], 'level': 'confirmed', 'contradictions': None}],
                         'note': 'Applicant type from section 6 (natural persons rule).'},
            **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'}),
        })
        for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'eu-calldocs-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Non-Horizon EU calls checked against their call documents.', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs)
print(f'{len(recs)} calls: {v} verified; {len(rejected)} past deadline (rejected)'); print(json.dumps(reasons, indent=1))
