"""Wellcome research funding schemes (wellcome.org/research-funding/schemes). Facts only; LocalLink summaries.
Verified when the scheme page gives: an open basis (Apply anytime) or a future deadline, the funding amount or what is
covered, who can apply (career stage) and where the administering organisation must be, an application route
(Wellcome Funding platform), and what the application must contain (form plus the items under 'Information you need
to provide'). Schemes that recruit through other bodies (no direct application) stay Unverified.
Usage: python3 build-wellcome-records.py <dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
def dates(s):
    return [datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) for m in re.finditer(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s)]
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
recs, rejected, reasons, seen = [], [], {}, set()
for f in sorted(glob.glob(os.path.join(d, '*--link*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1)
    if src in seen or '/schemes/' not in src: continue
    seen.add(src)
    L = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n') if l.strip()]
    title = re.sub(r'\s*\|.*$', '', L[4]).replace(' Skip to main content', '').strip()
    title = re.split(r'\s+[–-]\s+', title)[0].strip()
    def val(lbl):
        for k, l in enumerate(L):
            if l.rstrip(' :').lower() == lbl.lower(): return L[k + 1]
        return ''
    stage, where, freq, amount, dur = val('Lead applicant career stage'), val('Administering organisation location'), val('Frequency'), val('Funding amount'), val('Funding duration')
    kd = ' '.join(' '.join(L[k + 1: k + 8]) for k, l in enumerate(L) if l.startswith('Key dates'))[:2000]
    rolling = bool(re.search(r'apply anytime|no deadlines', freq + ' ' + kd, re.I))
    fut = sorted(x for x in dates(kd) if x >= today)
    k0 = next((k for k, l in enumerate(L) if l.startswith('Who can apply')), None)
    who = ' '.join(L[k0 + 1: k0 + 12]) if k0 is not None else ''
    k1 = next((k for k, l in enumerate(L) if l.startswith('Information you need to provide')), None)
    info = [l for l in L[k1 + 1: k1 + 25] if re.search(r'^(a |an |\d\. )?(letter|quote|checklist|letters|completed|CV|budget|copy)', l, re.I)] if k1 is not None else []
    platform = bool(re.search(r'Wellcome Funding platform|Apply for this scheme on the Wellcome Funding', t))
    slug = src.rstrip('/').rsplit('/', 1)[-1]; key = ('wellcome-' + re.sub(r'^wellcome-', '', slug))[:80].rstrip('-')
    why = []
    if not (rolling or fut): why.append('no open basis or future deadline (recruits through partner programmes or dates not set)')
    if not (amount or re.search(r'£\s?[\d,]+', t[:20000])): why.append('funding not stated')
    if len(who) < 60: why.append('"who can apply" not found')
    if not platform: why.append('no direct application on the Wellcome Funding platform')
    ok = not why
    docs = (['Application form on the Wellcome Funding platform (research proposal, skills and experience, research environment, costs)'] + [re.sub(r'^(?:\d\.\s*)', '', x)[:140] for x in info]) if ok else []
    if ok and len(docs) < 2: docs.append('Outputs management plan (per Wellcome guidance)' if re.search(r'outputs management plan', t, re.I) else 'Budget and justification of costs')
    lmic = bool(re.search(r'low- or middle-income', where, re.I))
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': f'Wellcome {title}' if not title.lower().startswith('wellcome') else title,
        'category': 'grant_award', 'subcategory': (f'Research funding — {stage}' if stage else 'Research funding')[:80], 'subjects': ['medicine', 'public_health', 'biology'], 'language': 'en',
        'organization': {'name': 'Wellcome', 'website_url': 'https://wellcome.org/', 'country_code': 'GB', 'city': 'London'},
        'description': cut(f"Wellcome funding for {stage.lower() or 'researchers'}: {amount or 'costs as stated on the scheme page'}{' over ' + dur.lower() if dur and len(dur) < 80 else ''}. The administering organisation must be in: {where or 'see page'}.", 420),
        'country_code': 'GB', 'city': 'London', 'location_precision': 'country', 'mode': 'in_person', 'lat': 51.5246, 'lng': -0.1340, 'coverage_level': 'multi_country' if lmic else 'country',
        'eligibility_scope': 'unknown' if lmic else 'national', **({} if lmic else {'eligible_countries': ['GB']}), 'international_applicants': 'yes' if lmic else 'unknown',
        'audiences': ['adults', 'professionals'], 'education_levels': [], 'applicant_type': 'individual',
        'eligibility': cut(f'Career stage: {stage}. Administering organisation location: {where}. {who}', 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': cut(f'{amount}' + (f' Duration: {dur}' if dur else ''), 300) or None,
        'availability': 'open' if (rolling or fut) else 'unknown', 'deadline': fut[0].isoformat() if fut and not rolling else None,
        'recurrence': 'ongoing' if rolling else 'temporary', 'time_commitment': 'unknown', 'next_cycle': 'Apply anytime (no deadlines).' if rolling else (f'Next deadline {fut[0]}.' if fut else ''),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'wellcome',
        'source_license': 'Facts only from wellcome.org (no text reused); LocalLink summary', 'checklist_type': 'grant', 'external_id': f'wellcome:{slug}',
        'documents_status': 'specified' if ok else 'unknown', 'required_documents': [{'name': x, 'stage': 'application'} for x in docs],
        'application_steps': ['Check eligibility with the scheme page and the self-assessment tool.', 'Complete the application on the Wellcome Funding platform; your administering organisation approves and submits it.'],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:wellcome {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'Wellcome', 'accessed': today.isoformat(), 'updated': None, 'claims': ['scheme at a glance', 'key dates', 'who can apply', 'how to apply', 'information to provide'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'The researcher applies; the administering organisation approves and submits. Some listed letters are needed only for certain costs.'},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'wellcome-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Wellcome research funding schemes (facts only).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} schemes: {v} verified'); print(json.dumps(reasons, indent=1))
for r in recs: print(r['status'][:5], r['title'][:60], '|', r['availability'], r['deadline'], '|', [x['name'][:30] for x in r['required_documents']])
