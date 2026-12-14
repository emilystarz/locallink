"""Australian government grants from business.gov.au (content under CC BY 3.0 AU, attribution '© Commonwealth of
Australia'; third-party material excluded — only facts are taken and every description is a LocalLink summary).
A record is Verified only when the official pages give: status Open or Coming soon with a future closing date, what the
applicant gets (an amount), who it is for and the eligibility checks, an application route, and at least two things the
application must include (from the business.gov.au 'Key documents' templates or the program's own linked
apply/guidelines page). Loans, tax measures, guarantees and directories are not opportunities and are skipped.
Usage: python3 build-bgau-records.py <pages-dir> <linked-dir-or-''> <out.json>"""
import glob, json, os, re, sys, datetime
d, ld, out = sys.argv[1:4]; today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'], 1)}
STATE = {'nsw': ('Sydney', -33.8688, 151.2093, 'New South Wales'), 'vic': ('Melbourne', -37.8136, 144.9631, 'Victoria'), 'qld': ('Brisbane', -27.4698, 153.0251, 'Queensland'),
         'wa': ('Perth', -31.9523, 115.8613, 'Western Australia'), 'sa': ('Adelaide', -34.9285, 138.6007, 'South Australia'), 'tas': ('Hobart', -42.8821, 147.3272, 'Tasmania'),
         'nt': ('Darwin', -12.4634, 130.8456, 'Northern Territory'), 'act': ('Canberra', -35.2809, 149.13, 'Australian Capital Territory')}
SKIP = r'\bloans?\b|\btax\b|depreciation|guarantee|concession|insurance|directory|offset|rebate|energy savings scheme'
def date(s):
    m = re.search(r'(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})', s or '')
    return datetime.date(int(m.group(3)), MON[m.group(2).lower()], int(m.group(1))) if m else None
def block(t, head, stops):
    m = re.search(rf'\n{re.escape(head)}\n', t)
    if not m: return ''
    e = min([x.start() for x in [re.search(rf'\n{re.escape(s)}\n', t[m.end():]) for s in stops] if x] or [3000])
    return re.sub(r'\s+', ' ', t[m.end(): m.end() + e]).strip()
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
def linked(slug):
    if not ld: return []
    return [open(f).read() for f in sorted(glob.glob(os.path.join(ld, f'{slug}--link*.txt')))]
DOCRX = [('Application form (online or as provided)', r'application form|apply online|online application|smartygrants|grants portal|online portal'),
         ('Project budget', r'budget'), ('Letters of support', r'letters? of support'), ('Quotes for proposed costs', r'\bquotes?\b'),
         ('Financial statements or accountant declaration', r'financial statements?|accountant declaration|financial reports?'),
         ('Project plan', r'project plan|work ?plan|business plan'), ('Evidence of eligibility (e.g. ABN)', r'\bABN\b|evidence of (?:eligibility|ownership|insurance)|certificate of currency'),
         ('CV or résumé', r'\bCVs?\b|résumé|resume'), ('Insurance certificate', r'public liability|insurance certificate'),
         ('Photos or supporting material', r'support(?:ing)? material|photos?|evidence of (?:the )?damage|invoices?|receipts?'),
         ('Documents listed in the application form (e.g. certificates)', r'documents listed in the application form|copy of your [A-Za-z -]{3,40}certificate'),
         ('Project justification / responses to criteria', r'project justification|address(?:ing)? the (?:assessment|merit) criteria|selection criteria responses'),
         ('Maps, permits or approvals', r'\bmaps?\b|permits? or approvals|development approval')]
def docs_from(txts):
    found = []
    for t in txts:
        # only text inside a section about what to submit
        for m in re.finditer(r'(?is)(key documents|what your application needs to include|prepare your application with this checklist|what (?:you )?(?:will )?need|supporting documents?|you (?:will|must) (?:need to )?(?:provide|attach|include|submit|upload)|documents? (?:required|to (?:attach|include|submit|upload))|attachments|what to include|how to apply)(.{0,1800})', t):
            seg = m.group(2)
            for name, rx in DOCRX:
                if re.search(rx, seg, re.I) and name not in found: found.append(name)
    return found
recs, rejected, reasons = [], [], {}
for f in sorted(glob.glob(os.path.join(d, 'grants-and-programs-*.txt'))):
    if '--link' in f: continue
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1); slug = os.path.basename(f)[:-4]
    title = (re.search(r'\n\s*([^\n]+?)\s*\| business\.gov\.au', t) or re.search(r'.^', '')).group(1).strip() if re.search(r'\| business\.gov\.au', t) else slug
    key = re.sub(r'-+', '-', 'au-' + slug.replace('grants-and-programs-', ''))[:80].rstrip('-')
    st = re.search(r'\n\s*(Open|Closed|Ongoing|Coming soon)\s*\n', t)
    st = st.group(1) if st else None
    if re.search(SKIP, title, re.I): reasons['not an opportunity (loan/tax/guarantee/directory)'] = reasons.get('not an opportunity (loan/tax/guarantee/directory)', 0) + 1; continue
    closing = date((re.search(r'Closing date:\s*\n\s*([^\n]+)', t) or re.search(r'.^', '')).group(1)) if re.search(r'Closing date:', t) else None
    opening = date((re.search(r'Opening date:\s*\n\s*([^\n]+)', t)).group(1)) if re.search(r'Opening date:', t) else None
    if st == 'Closed' or (closing and closing < today):
        rejected.append({'key': key, 'title': title, 'reason': f'closed ({closing or "status Closed"})'}); continue
    if not re.search(r'\nWhat do you get\?\n|\nWho is this for\?\n', t):
        reasons['not a program page (guide or index)'] = reasons.get('not a program page (guide or index)', 0) + 1; continue
    why = []
    if st not in ('Open', 'Coming soon'): why.append('status not shown as Open or Coming soon')
    if not closing: why.append('no closing date (standing program: application basis not confirmed)')
    get = block(t, 'What do you get?', ['Who is this for?', 'Overview', 'About the program'])
    who = block(t, 'Who is this for?', ['Overview', 'About the program', 'Check if you can apply'])
    elig = block(t, 'Check if you can apply', ['Apply now', 'Contact information', 'Contact', 'Key documents', 'Before you apply', 'How to apply'])
    i = t.find(title, t.find(title) + len(title)); summ = ''
    if i > 0:
        nxt = [l.strip() for l in t[i + len(title):].split('\n') if l.strip()]
        summ = nxt[0] if nxt else ''
    amt = re.search(r'\$\s?[\d,.]+(?:\s*(?:million|m|k))?', get)
    if not amt: why.append('amount not stated')
    if len(who) < 15: why.append('"who is this for" not found')
    if len(elig) < 60: why.append('eligibility checks not found')
    if not re.search(r'\nApply now\n|Learn how to apply|How to apply|Key documents', t): why.append('application route not found')
    lt = linked(slug)
    kd = block(t, 'Key documents', ['Was this page helpful?'])
    docs = docs_from([('key documents ' + kd) if kd else ''] + lt)
    if len(docs) < 2: why.append('application contents not stated on the pages read')
    sfx = slug.rsplit('-', 1)[-1]; s = STATE.get(sfx)
    if not s:
        m = re.search(r'\b(NSW|VIC|QLD|WA|SA|TAS|NT|ACT)\b', title + ' ' + who); s = STATE.get(m.group(1).lower()) if m else None
    city, lat, lng = (s[0], s[1], s[2]) if s else ('Canberra', -35.2809, 149.13)
    sub = re.sub(r'^(?:eligible |the )', '', who.split('.')[0], flags=re.I)
    ind = re.search(r'\b(individuals?|people|persons?|artists?|arts? workers?|students?|researchers?|scientists?|teachers?|young people|graduates?|writers?|musicians?|sole traders?|farmers?|primary producers?|fishers?|owners?|landholders?|residents?)\b', sub, re.I)
    org = re.search(r'\b(businesses|business|organisations?|organizations?|companies|SMEs?|enterprises?|councils?|services?|providers?|consortia|groups?|clubs?|associations?|schools?|universit|institutions?|operators?|manufacturers?|exporters?|charit|not-for-profits?|bodies|entities|organisers?|organizers?|practices|governments?|corporations?|dealerships?|repairers?|producers?|founders?|holders?|shareholders?|events?)\b', sub, re.I)
    if re.search(r'sole traders?|farmers?|producers?|fishers?|landholders?|shareholders?', sub, re.I): ind = org = True
    if not ind and org and re.search(r'\bABN\b|incorporated|registered business|business must|organisations must', elig): ind = None
    at = 'both' if ind and org else 'individual' if ind else 'organization'
    if not ind and not org: why.append('applicant type unclear')
    ok = not why
    rec = {
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': title[:300], 'category': 'grant_award',
        'subcategory': 'Australian government grant' + (f' ({s[3]})' if s else ''), 'subjects': ['general'], 'language': 'en',
        'organization': {'name': 'Australian Government — business.gov.au' + (f' / {s[3]} Government program' if s else ''), 'website_url': 'https://business.gov.au/', 'country_code': 'AU', 'city': city},
        'description': cut(summ, 400) if len(summ) >= 80 else cut((summ + ' ' + who + ' ' + get).strip(), 400),
        'country_code': 'AU', 'city': city, 'location_precision': 'city' if s else 'country', 'mode': 'in_person', 'lat': lat, 'lng': lng,
        'coverage_level': 'region' if s else 'country', 'eligibility_scope': 'local' if s else 'national', 'eligible_countries': ['AU'],
        'international_applicants': 'unknown', 'audiences': ['adults', 'professionals'], 'education_levels': [], 'applicant_type': at,
        'eligibility': cut((who + ' ' + elig).strip(), 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': cut(get, 300) if get else None, 'availability': 'open' if st == 'Open' else 'unknown',
        'application_opens': opening.isoformat() if opening and opening > today else None, 'deadline': closing.isoformat() if closing else None,
        'recurrence': 'temporary', 'time_commitment': 'unknown',
        'next_cycle': (f'Opens {opening}; ' if opening and opening > today else '') + (f'closes {closing}.' if closing else ''),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'business-gov-au',
        'source_license': '© Commonwealth of Australia (business.gov.au), CC BY 3.0 AU; facts only, LocalLink summary',
        'checklist_type': 'grant', 'external_id': f'bgau:{slug.replace("grants-and-programs-", "")}',
        'documents_status': 'specified' if ok else 'unknown', 'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': ['Check eligibility on the business.gov.au page, then follow "Apply now" / "Learn how to apply" to the program\'s application.'] + ([f'Applications close {closing}.'] if closing else []),
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:business-gov-au {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'business.gov.au (Australian Government)', 'accessed': today.isoformat(), 'updated': None,
                                  'claims': ['status', 'closing date', 'what you get', 'who it is for', 'eligibility checks'], 'level': 'confirmed', 'contradictions': None}]
                                + [{'url': re.search(r'# source: (\S+)', x).group(1), 'publisher': 'program page linked from business.gov.au', 'accessed': today.isoformat(), 'updated': None,
                                    'claims': ['how to apply / what to include'], 'level': 'confirmed', 'contradictions': None} for x in lt],
                     'note': 'Applicant type from the "Who is this for?" text.'},
        **({} if ok else {'verification_note': 'Not verified: ' + '; '.join(why) + '.'})}
    recs.append(rec)
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'business-gov-au-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Australian government grants (business.gov.au, CC BY 3.0 AU).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} grants: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
print('applicant types (verified):', {a: sum(r['applicant_type'] == a and r['status'] == 'verified' for r in recs) for a in ('individual', 'organization', 'both')})
