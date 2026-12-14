"""Builds research records for NIH funding opportunities from their full NIH Guide announcements (US federal, public
domain), fetched into staging/nih-notices.tar.gz by .github/workflows/fetch-notices.yml.

A notice is Verified only when its own text gives: the NIH Institute(s); a future application due date (explicit dates,
not "standard dates"); an expiration date not passed; the eligible organisations list and the foreign-organisation
rule; the eligible-individuals section; award budget or salary/award information; and the required application
instructions (How to Apply – Application Guide). Notices that are expired, have no future due date, or lack any of
these stay out of Verified with the reason recorded (expired → rejected list).

applicant_type: NIH applications are submitted by an organisation. Fellowships (F), career awards (K) and other awards
made to a named individual are labelled 'both' only when the notice says the individual applies (they never do on NIH
forms), so they are 'organization' with subcategory 'Individual fellowship/career award, submitted through an
institution' — the record says exactly who applies.

Usage: python3 scripts/opps/build-nih-records.py <nih-notices.tar.gz> <grantsgov.json> <out.json>
"""
import json, re, sys, tarfile, datetime
tgz, ggpath, out = sys.argv[1:4]
today = datetime.date.today()
MONTHS = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], 1)}
DATE = r'(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})'

def dates(s):
    return [datetime.date(int(y), MONTHS[m.lower()], int(d)) for m, d, y in re.findall(DATE, s)]

def between(t, a, b, n=4000):
    i = t.find(a)
    if i < 0: return ''
    j = t.find(b, i + len(a))
    return t[i + len(a): j if j > 0 else i + n].strip()

gg = {r['key']: r for r in json.load(open(ggpath))['listings']}
records, rejected, reasons = [], [], {}
with tarfile.open(tgz) as tf:
    for m in tf.getmembers():
        t = tf.extractfile(m).read().decode('utf-8', 'ignore')
        key = re.search(r'# record: (\S+)', t).group(1)
        src = re.search(r'# source: (\S+)', t).group(1)
        base = gg.get(key, {})
        why = []
        fm = re.search(r'\b((?:PA[RS]?|RFA|OTA)-[A-Z]{0,2}-?\d{2}-\d{3})\b', t[:6000])
        fon = fm.group(1) if fm else ''
        title = re.sub(r'\s+', ' ', between(t, 'Funding Opportunity Title', 'Activity Code', 400)).strip(' |')
        activity = re.sub(r'\s+', ' ', between(t, 'Activity Code', 'Announcement Type', 400)).strip()
        comps = re.sub(r'\s+', ' ', between(t, 'Components of Participating Organizations', 'Funding Opportunity Title', 800)).strip()
        keyd = between(t, 'Key Dates', 'Required Application Instructions', 6000)
        due_part = between(keyd, 'Application Due Dates', 'Expiration Date', 5000)
        if re.search(r'standard dates apply', keyd, re.I): why.append('due dates are NIH standard dates (not listed in the notice)')
        due = sorted({d for d in dates(due_part)})
        nxt = next((d for d in due if d >= today), None)
        exp = dates(between(keyd, 'Expiration Date', '\n', 80) or between(keyd, 'Expiration Date', 'Due Dates', 200))
        expired = bool(exp) and exp[0] < today
        if expired: why.append(f'expired {exp[0]}')
        elif not nxt and not any('standard' in w for w in why): why.append('no future application due date')
        elig_org = between(t, 'Eligible Organizations', 'Required Registrations', 4000)
        flat = re.sub(r'\s+', ' ', re.sub(r'\|', ' ', elig_org))
        foreign = [re.sub(r'Institutions', 'Organizations', x) for x in re.findall(r'(Non-domestic \(non-U\.S\.\) Entities \(Foreign (?:Organizations|Institutions)\) (?:are|are not) eligible to apply\.)', flat)]
        if not elig_org or not foreign: why.append('eligible organisations or foreign-organisation rule not found')
        elig_ind = re.sub(r'\s+', ' ', between(t, 'Eligible Individuals (Program Director/Principal Investigator)', '2. Cost Sharing', 1500) or between(t, 'Eligible Individuals', '2. Cost Sharing', 1500)).strip()
        if not elig_ind: why.append('eligible individuals section not found')
        # Section II body (the table of contents repeats the headings, so take the last occurrence)
        s2i = t.rfind('Section II. Award Information'); s3i = t.find('Section III. Eligibility Information', s2i + 10)
        sec2 = t[s2i: s3i if s3i > 0 else s2i + 6000] if s2i >= 0 else ''
        ab = sec2.find('Award Budget')
        award = re.sub(r'\s+', ' ', re.sub(r'\|', ' ', sec2[ab + len('Award Budget'):] if ab >= 0 else '')).strip()
        award = re.sub(r'NIH grants policies as described in the NIH Grants Policy Statement will apply.*$', '', award).strip()
        award = re.sub(r'^Information\s*', '', award)[:700]
        if not award: why.append('award information not found')
        instr = between(t, 'Required Application Instructions', 'Table of Contents', 1500)
        gm = re.search(r'follow the instructions in the ([^.]{0,60}?)\s*Instructions in the How to Apply', instr)
        guide_kind = gm.group(1).strip() if gm else ''
        if 'How to Apply' not in instr: why.append('application instructions not found')
        page_lim = 'Page Limitations' in t or 'page limits' in t.lower()
        orgs = [o.strip() for o in re.findall(r'\n\s*\|?\s*([A-Z][A-Za-z/(),.\- ]{3,90}?)\s*\|?\s*\n', elig_org) if 'eligible' not in o.lower() and 'following' not in o.lower()]
        indiv_award = bool(re.match(r'(F\d\d|K\d\d|K99|DP[125])', activity))
        foreign_ok = bool(foreign) and 'are eligible' in foreign[0]
        ok = not why
        rec = dict(base)
        rec.update({
            'key': f'nih-{fon.lower()}' if fon else key, 'status': 'verified' if ok else 'unverified',
            'title': f"{title} ({fon})"[:300] if title else base.get('title'),
            'category': 'fellowship' if indiv_award else 'grant_award',
            'subcategory': ('Individual fellowship/career award, submitted through an institution' if indiv_award else 'US federal research grant (NIH)'),
            'organization': {'name': f"National Institutes of Health — {comps[:150]}" if comps else 'National Institutes of Health (NIH)', 'website_url': 'https://www.nih.gov/', 'country_code': 'US', 'city': 'Bethesda'},
            'description': (f"NIH {activity.split(' ')[0] if activity else ''} funding opportunity {fon}" + (f" from {comps[:120]}" if comps else '') + '. ' +
                            ('Supports a named individual (fellowship or career development); the application is submitted by the applicant institution. ' if indiv_award else 'Research funding applied for by an eligible organisation. ') +
                            (f"Next due date {nxt.isoformat()}." if nxt else '')).strip(),
            'country_code': 'US', 'city': 'Bethesda', 'location_precision': 'country', 'mode': 'in_person', 'lat': 38.9847, 'lng': -77.0947,
            'coverage_level': 'multi_country' if foreign_ok else 'country',
            'eligibility_scope': 'unknown' if foreign_ok else 'national', 'eligible_countries': [] if foreign_ok else ['US'],
            'international_applicants': 'yes' if foreign_ok else 'no',
            'applicant_type': 'organization',
            'audiences': ['professionals'] + (['students'] if re.match(r'F3[01]', activity) else []),
            'education_levels': ['graduate'] if re.match(r'F3[01]', activity) else [],
            'eligibility': (f"Applicant organisations: {', '.join(orgs[:12])}{'…' if len(orgs) > 12 else ''}. {foreign[0] if foreign else ''} "
                            f"Individuals: {elig_ind[:600]}").strip(),
            'award_text': award[:500] or None, 'funding_available': 'yes', 'cost_type': 'free', 'application_fee': 'none',
            'availability': 'open' if nxt else ('closed' if expired else 'unknown'), 'deadline': nxt.isoformat() if nxt else None,
            'recurrence': 'recurring' if len(due) > 1 else 'temporary', 'time_commitment': 'unknown',
            'next_cycle': f"Due dates in this notice: {', '.join(d.isoformat() for d in due if d >= today)[:300]}; expires {exp[0].isoformat() if exp else 'not stated'}.",
            'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(),
            'source_key': 'nih-guide', 'source_license': 'NIH Guide for Grants and Contracts (US federal, public domain); LocalLink summary',
            'checklist_type': 'grant', 'external_id': base.get('external_id'), 'documents_status': 'specified' if ok else 'unknown',
            'required_documents': [{'name': 'SF424 (R&R) application per the NIH How to Apply – Application Guide' + (f" ({guide_kind} instructions)" if guide_kind else ''), 'stage': 'application'},
                                   {'name': 'Notice-specific instructions in Section IV (page limits per the NIH page-limits table)', 'stage': 'application'},
                                   {'name': 'Registrations: SAM.gov (UEI), Grants.gov, eRA Commons', 'stage': 'application'}] if ok else [],
            'application_steps': ['Check eligibility and the notice-specific instructions.', 'The applicant organisation submits via NIH ASSIST, Grants.gov Workspace or a system-to-system solution by 5:00 p.m. local time on a due date.'],
            'evidence': {'source_kind': 'official_document', 'url': src, 'process': f'rules:nih-guide-structure {today}',
                         'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                         'sources': [{'url': src, 'publisher': 'NIH Guide for Grants and Contracts', 'accessed': today.isoformat(), 'updated': None,
                                      'claims': ['components', 'activity code', 'due dates', 'expiration', 'eligible organisations', 'foreign eligibility', 'eligible individuals', 'award budget', 'application instructions'], 'level': 'confirmed', 'contradictions': None}],
                         'note': 'Applicant is an organisation; individual awards are submitted through the institution.'},
        })
        for k in ('_conditions_excerpt',): rec.pop(k, None)
        if ok: rec.pop('verification_note', None)
        else: rec['verification_note'] = 'Not verified: ' + '; '.join(why) + '.'
        for w in why: reasons[re.sub(r'\d{4}-\d\d-\d\d', 'DATE', w)] = reasons.get(re.sub(r'\d{4}-\d\d-\d\d', 'DATE', w), 0) + 1
        (rejected if (expired or 'no future application due date' in why) else records).append(rec)
json.dump({'batch': 'nih-guide-01', 'format': 3, 'created': today.isoformat(), 'focus': 'NIH funding opportunities checked against their full NIH Guide announcements.', 'listings': records}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': [{'key': r['key'], 'title': r['title'], 'reason': r['verification_note']} for r in rejected]}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in records)
print(f'{len(records)} current notices: {v} verified, {len(records) - v} not; {len(rejected)} expired (rejected)'); print(json.dumps(reasons, indent=1))
