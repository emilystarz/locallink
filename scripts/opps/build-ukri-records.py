"""UK Research and Innovation funding opportunities (ukri.org/opportunity). The site is licensed CC BY-NC-SA 4.0, so
only facts are taken (dates, amounts, who can apply, what to submit); every description is LocalLink's own summary.
Verified when the page gives: status Open or Upcoming, a future closing date, funders, an amount (total fund or
maximum award), the 'Who can apply' section, a 'How to apply' section, and at least two named application components.
Usage: python3 build-ukri-records.py <pages-dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
def date(s):
    m = re.search(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s or '')
    return datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) if m else None
def field(t, name):
    m = re.search(rf'\n\s*{name}:?\s*\n\s*([^\n]+)', t) or re.search(rf'\n\s*{name}:\s*([^\n]+)', t)
    return m.group(1).strip() if m else ''
def sec(t, heads, stops):
    for h in heads:
        m = re.search(rf'\n\s*{h}\s*\n', t)
        if m:
            rest = t[m.end():]
            e = min([x.start() for x in [re.search(rf'\n\s*{s}\s*\n', rest) for s in stops] if x] or [6000])
            return re.sub(r'\s+', ' ', rest[:e]).strip()
    return ''
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
STOPS = ['Who can apply', 'Who is eligible to apply', 'What we.re looking for', 'What we are looking for', 'How to apply', 'How we will assess your application',
         'Contact details', 'Additional info', 'Supporting documents', 'Summary', 'Eligibility']
DOCS = [('Case for support', r'case for support'), ('CV or Résumé for Researchers and Innovators (R4RI)', r'\bCVs?\b|R4RI|résumé|resume'),
        ('Data management plan', r'data management plan'), ('Justification of resources', r'justification of resources'),
        ('Letters of support', r'letters? of support'), ('Project partner letters', r'project partner'), ('Budget / costs', r'\bbudget\b|\bcosts\b|full economic cost'),
        ('Ethics or responsible innovation statement', r'ethics|responsible innovation|trusted research'), ('Workplan or Gantt chart', r'work ?plan|gantt'),
        ('Applicant and team capability', r'applicant and team capability'), ('Vision / approach sections', r'\bvision\b.*\bapproach\b|\bapproach\b'),
        ('Online application form', r'online form|application form'), ('Equipment quotes', r'equipment quotes?')]
recs, rejected, reasons = [], [], {}
for f in sorted(glob.glob(os.path.join(d, 'opportunity-*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1); slug = os.path.basename(f)[:-4].replace('opportunity-', '')
    key = re.sub(r'-+', '-', 'ukri-' + slug)[:80].rstrip('-')
    tm = re.search(r'\n\s*Funding opportunity:\s*([^\n]+)', t) or re.search(r'\n\s*([^\n]+?)\s*[–-]\s*UKRI\s*\n', t)
    title = tm.group(1).strip() if tm else slug.replace('-', ' ')
    status = field(t, 'Opportunity status')
    closing = date(field(t, 'Closing date')); opening = date(field(t, 'Opening date'))
    no_close = bool(re.search(r'^Open\s*-\s*no closing date', field(t, 'Closing date'), re.I))
    if re.search(r'closed', status, re.I) or (closing and closing < today):
        rejected.append({'key': key, 'title': title, 'reason': f'closed ({closing or status})'}); continue
    why = []
    if not re.search(r'^(open|upcoming)', status, re.I): why.append(f'status not Open/Upcoming ({status or "not shown"})')
    if not closing and not no_close: why.append('closing date not found or to be confirmed')
    funders = field(t, 'Funders'); ftype = field(t, 'Funding type'); total = field(t, 'Total fund'); maxa = field(t, 'Maximum award') or field(t, 'Award range') or field(t, 'Minimum award') or field(t, 'Award')
    if not funders: why.append('funders not found')
    if not re.search(r'£\s?[\d,.]', total + ' ' + maxa): why.append('amount not stated')
    who = sec(t, ['Who can apply', 'Who is eligible to apply', 'Eligibility'], STOPS)
    how = sec(t, ['How to apply'], STOPS)
    lead = ''
    if tm:
        nxt = [l.strip() for l in t[tm.end():].split('\n') if l.strip()]
        lead = next((l for l in nxt if len(l) > 40 and ':' not in l[:20] and not re.search(r'UK time|Last updated|Start application|full opportunity details', l)), '')
    if len(who) < 80: why.append('"who can apply" not found')
    if len(how) < 80: why.append('"how to apply" not found')
    # application sections: each question heading on the page is followed by a 'Word limit' line
    hi = t.find('\n How to apply'); tail = t[hi:] if hi > 0 else ''
    lines = [l.strip() for l in tail.split('\n') if l.strip()]
    qs = []
    for k, l in enumerate(lines):
        if re.match(r'Word limit:', l) and k and len(lines[k - 1]) < 80 and lines[k - 1] not in qs: qs.append(lines[k - 1])
    qs = [q for q in qs if not re.match(r'(?i)summary$|core team$|this question|keywords$', q)]
    docs = qs if len(qs) >= 2 else [n for n, rx in DOCS if re.search(rx, how, re.I)]
    if re.search(r'Gantt chart is compulsory|must (?:include|attach|upload) a', tail): docs.append('Attachments the page marks as compulsory (e.g. Gantt chart)')
    if len(docs) < 2: why.append('application components not named')
    if re.search(r'invitation only|only (?:apply|submit)[^.]{0,80}(?:if we have invited|invited)|must have been invited|by invitation', who + ' ' + how + ' ' + lead + ' ' + title, re.I) or re.search(r'invite only|invitation only', title, re.I): why.append('invitation-only stage (not open to new applicants)')
    if 'Innovation Funding Service' in t and len(how) < 80: why.append('details held on the Innovation Funding Service (not read)')
    who_l = who.lower()
    ind = re.search(r'\b(individuals?|you must be|researchers? (?:at|employed|based)|early career researchers?|fellows?|applicants? must hold|phd|students?)\b', who_l)
    org = re.search(r'\b(research organisations?|uk business|businesses|organisations?|universities|institutions?|smes?|consortia|companies)\b', who_l)
    # UKRI grants are applied for by a person but held by an eligible research organisation: organisation-held.
    at = 'organization' if org else ('individual' if ind else None)
    if re.search(r'fellowship', title, re.I) and org: sub = 'Fellowship (applicant applies with an eligible UK host organisation)'
    else: sub = 'UK research and innovation funding'
    if not at: why.append('applicant type unclear')
    amount = maxa or total
    ok = not why
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified',
        'title': title[:300], 'category': 'grant_award', 'subcategory': sub[:80], 'subjects': ['general'], 'language': 'en',
        'organization': {'name': (funders or 'UK Research and Innovation')[:200], 'website_url': 'https://www.ukri.org/', 'country_code': 'GB', 'city': 'Swindon'},
        'description': cut(f"{lead} Funders: {funders}. {('Funding type: ' + ftype + '. ') if ftype else ''}{('Maximum award ' + maxa + '. ') if maxa else ''}{('Total fund ' + total + '. ') if total else ''}".strip(), 420),
        'country_code': 'GB', 'city': 'Swindon', 'location_precision': 'country', 'mode': 'in_person', 'lat': 51.5558, 'lng': -1.7797, 'coverage_level': 'country',
        'eligibility_scope': 'national', 'eligible_countries': ['GB'], 'international_applicants': 'unknown', 'audiences': ['adults', 'professionals'], 'education_levels': [],
        'applicant_type': at or 'organization', 'eligibility': cut(who, 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': cut('; '.join(x for x in [f'Award {maxa}' if maxa else '', f'Total fund {total}' if total else ''] if x), 300) or None,
        'availability': 'open' if re.search(r'^open', status, re.I) else 'unknown',
        'application_opens': opening.isoformat() if opening and opening > today else None, 'deadline': closing.isoformat() if closing else None,
        'recurrence': 'ongoing' if no_close else 'temporary', 'time_commitment': 'unknown',
        'next_cycle': (f'Opens {opening}; ' if opening and opening > today else '') + (f'closes {closing}.' if closing else ('Open with no closing date (applicant-led / responsive mode).' if no_close else '')),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'ukri-funding-finder',
        'source_license': 'Facts from UKRI Funding Finder (site licence CC BY-NC-SA 4.0; no text reused); LocalLink summary',
        'checklist_type': 'grant', 'external_id': f'ukri:{slug}', 'documents_status': 'specified' if ok else 'unknown',
        'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': ['Apply through UKRI\'s Funding Service with your eligible research organisation, which submits the application.'] + ([f'Closing date {closing} (UK time as stated on the page).'] if closing else (['No closing date: applications are accepted while the opportunity is open.'] if no_close else [])),
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:ukri {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'UK Research and Innovation', 'accessed': today.isoformat(), 'updated': None,
                                  'claims': ['status', 'opening and closing dates', 'funders and amounts', 'who can apply', 'how to apply'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'UKRI awards are held by an eligible research organisation, so applicant type is organisation even where a named researcher leads.'},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})})
    for w in why: reasons[re.sub(r'\(.*\)', '', w).strip()] = reasons.get(re.sub(r'\(.*\)', '', w).strip(), 0) + 1
json.dump({'batch': 'ukri-01', 'format': 3, 'created': today.isoformat(), 'focus': 'UKRI funding opportunities (facts only).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} open/upcoming: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
