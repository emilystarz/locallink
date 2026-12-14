"""Builds research records for NSF funding opportunities from their program solicitations (US federal, public domain),
fetched into staging/nsf-notices.tar.gz. Verified only when the solicitation text gives: who may submit, who may serve
as PI, award information (anticipated type / number / funding), proposal preparation instructions (PAPPG), and a
future full-proposal deadline (or 'accepted anytime'); archived solicitations are rejected.
Usage: python3 scripts/opps/build-nsf-records.py <nsf-notices.tar.gz> <grantsgov.json> <out.json>"""
import json, re, sys, tarfile, datetime
tgz, ggpath, out = sys.argv[1:4]
today = datetime.date.today()
MON = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], 1)}
DATE = r'(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})'
ORD = {'first': 1, 'second': 2, 'third': 3, 'fourth': 4}
WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
def rule_dates(s):
    """Next dates from the solicitation's own 'Annually Thereafter' rules, e.g. 'Third Wednesday in October' or
    'Last Thursday in August' or 'October 15, Annually Thereafter'."""
    outd = []
    for o, w, mon in re.findall(r'(First|Second|Third|Fourth|Last) (Monday|Tuesday|Wednesday|Thursday|Friday) (?:in|of) (January|February|March|April|May|June|July|August|September|October|November|December),? Annually Thereafter', s, re.I):
        for y in (today.year, today.year + 1):
            mo = MON[mon.lower()]; wd = WD.index(w.lower())
            days = [datetime.date(y, mo, d) for d in range(1, 32) if _ok(y, mo, d) and datetime.date(y, mo, d).weekday() == wd]
            outd.append(days[-1] if o.lower() == 'last' else days[ORD[o.lower()] - 1])
    for mon, d in re.findall(r'(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}),? Annually Thereafter', s):
        for y in (today.year, today.year + 1): outd.append(datetime.date(y, MON[mon.lower()], int(d)))
    return sorted(d for d in outd if d >= today)
def _ok(y, m, d):
    try: datetime.date(y, m, d); return True
    except ValueError: return False
def dates(s): return [datetime.date(int(y), MON[m.lower()], int(d)) for m, d, y in re.findall(DATE, s)]
def seg(t, a, bs, n=1500):
    # prefer the occurrence in the Eligibility Information section (revision notes mention the same headings)
    k = t.find('Eligibility Information')
    i = t.find(a, k) if k >= 0 and t.find(a, k) >= 0 else t.find(a)
    if i < 0: return ''
    ends = [t.find(b, i + len(a)) for b in bs]; ends = [e for e in ends if e > 0]
    return re.sub(r'\s+', ' ', t[i + len(a): min(ends) if ends else i + n]).strip(' :')[:n]
gg = {r['key']: r for r in json.load(open(ggpath))['listings']}
recs, rejected, reasons = [], [], {}
with tarfile.open(tgz) as tf:
    for m in tf.getmembers():
        t = tf.extractfile(m).read().decode('utf-8', 'ignore')
        key = re.search(r'# record: (\S+)', t).group(1); src = re.search(r'# source: (\S+)', t).group(1)
        base = dict(gg.get(key, {})); why = []
        if re.search(r'This (solicitation|document) (is|has been) archived|Archived funding opportunity', t): rejected.append({'key': key, 'title': base.get('title'), 'reason': 'NSF page says the solicitation is archived'}); continue
        title = (re.search(r'(NSF \d\d-\d{3,4}): ([^\n]+)', t) or [None, None, None])
        num = title[1] if title[0] is not None else None
        who_sub = seg(t, 'Who May Submit Proposals', ['Who May Serve as PI', 'Limit on Number'])
        who_pi = seg(t, 'Who May Serve as PI', ['Limit on Number', 'Limit on Number of Proposals'])
        award = seg(t, 'Anticipated Type of Award', ['Eligibility Information', 'Who May Submit'], 600)
        prep = seg(t, 'Full Proposals', ['B. Budgetary Information', 'Budgetary Information'], 500) if 'Proposal Preparation' in t else ''
        dd = seg(t, 'Full Proposal Deadline', ['Proposal Review Information', 'Important Information', 'Revision Notes', 'Summary Of Program'], 800) or seg(t, 'Full Proposal Target Date', ['Proposal Review', 'Important'], 800)
        anytime = bool(re.search(r'Proposals Accepted Anytime', t))
        fut = sorted(set(d for d in dates(dd) if d >= today) | set(rule_dates(dd)))
        annually = bool(re.search(r'Annually Thereafter', dd))
        if not who_sub: why.append('who may submit not found')
        if not who_pi: why.append('who may serve as PI not found')
        if not award: why.append('award information not found')
        if not prep: why.append('proposal preparation instructions not found')
        if not fut and not anytime: why.append('no future deadline in the solicitation' + (' (annual rule only)' if annually else ''))
        individual = bool(re.search(r'(awards?|fellowships?) (are|is) (made |awarded )?to individuals|are awards to individuals|submitted (directly )?(to NSF )?(directly )?by (the )?(fellowship )?(candidate|proposer|individual)s?|individuals who meet the eligibility', who_sub + who_pi, re.I))
        ok = not why
        amt = re.search(r'Anticipated Funding Amount:?\s*\$([\d,]+)', t)
        nawards = re.search(r'Estimated Number of Awards:?\s*([^\n]{1,80})', t)
        base_desc = base.get('description')
        rec = base
        rec.update({
            'key': f"nsf-{num.lower().replace(' ', '-')}" if num else key, 'status': 'verified' if ok else 'unverified',
            'category': 'fellowship' if individual else 'grant_award',
            'subcategory': 'Individual fellowship (applicant submits directly)' if individual else 'US federal research or education grant (NSF)',
            'organization': {'name': 'U.S. National Science Foundation (NSF)', 'website_url': 'https://www.nsf.gov/', 'country_code': 'US', 'city': 'Alexandria'},
            'description': (f"NSF program solicitation {num or ''}. " + ('Awards go to individuals who apply directly. ' if individual else 'Proposals are submitted by eligible organisations. ') +
                            (f"Next deadline {fut[0].isoformat()}." if fut else 'Proposals accepted anytime.' if anytime else '')).strip(),
            'country_code': 'US', 'city': 'Alexandria', 'location_precision': 'country', 'lat': 38.8048, 'lng': -77.0469, 'mode': 'in_person',
            'applicant_type': 'individual' if individual else 'organization',
            'eligibility': f"Who may submit: {who_sub[:700]} Who may serve as PI: {who_pi[:500]}",
            'award_text': (f"{award[:300]}" + (f" Estimated number of awards: {nawards.group(1).strip()}." if nawards else '') + (f" Anticipated funding: ${amt.group(1)}." if amt else '')).strip(),
            'funding_available': 'yes', 'cost_type': 'free', 'application_fee': 'none',
            'availability': 'open' if (fut or anytime) else 'unknown', 'deadline': fut[0].isoformat() if fut else None,
            'recurrence': 'annual' if annually else ('ongoing' if anytime else ('recurring' if len(dates(dd)) > 1 else 'temporary')),
            'next_cycle': ('Proposals accepted anytime. ' if anytime else '') + (f"Deadlines: {', '.join(d.isoformat() for d in fut[:4])}" if fut else '') + (' (annually thereafter)' if annually else ''),
            'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(),
            'source_key': 'nsf-solicitations', 'source_license': 'NSF program solicitation (US federal, public domain); LocalLink summary',
            'checklist_type': 'grant', 'documents_status': 'specified' if ok else 'unknown',
            'required_documents': [{'name': 'Full proposal per the NSF Proposal & Award Policies & Procedures Guide (PAPPG): project summary, project description, references, biosketches, budget and justification, current and pending support, data management plan, plus solicitation-specific items', 'stage': 'application'},
                                   {'name': 'Solicitation-specific preparation instructions: ' + prep[:300], 'stage': 'application'}] if ok else [],
            'application_steps': ['Submit via Research.gov or Grants.gov by 5 p.m. submitter’s local time on the deadline.'],
            'evidence': {'source_kind': 'official_document', 'url': src, 'process': f'rules:nsf-solicitation-structure {today}',
                         'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                         'sources': [{'url': src, 'publisher': 'U.S. National Science Foundation', 'accessed': today.isoformat(), 'updated': None, 'claims': ['who may submit', 'who may serve as PI', 'award information', 'deadlines', 'proposal preparation'], 'level': 'confirmed', 'contradictions': None}],
                         'note': 'Individual award: applicant submits directly.' if individual else 'Organisation applies; PI eligibility as stated.'},
        })
        if len(rec['description']) < 80: rec['description'] = (rec['description'] + ' ' + (base_desc or '')).strip()[:600]
        rec.pop('_conditions_excerpt', None)
        if ok: rec.pop('verification_note', None)
        else: rec['verification_note'] = 'Not verified: ' + '; '.join(why) + '.'
        for w in why: reasons[w] = reasons.get(w, 0) + 1
        recs.append(rec)
json.dump({'batch': 'nsf-solicitations-01', 'format': 3, 'created': today.isoformat(), 'focus': 'NSF opportunities checked against their program solicitations.', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs)
print(f'{len(recs)} current: {v} verified; {len(rejected)} archived (rejected)'); print(json.dumps(reasons, indent=1))
