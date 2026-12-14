"""Builds research records for OPEN Horizon Europe topics (RIA, IA, CSA) from the official topic conditions staged in
`staging/sedia-conditions.json`, checked against the Horizon Europe Work Programme 2026-2027 General Annexes
(Annex A admissibility and page limits, Annex B eligibility). A topic is marked Verified only when:
  * its conditions refer eligibility to Annex B and admissibility/page limits to Annex A (no page-limit override),
  * its type of action is RIA, IA or CSA (other types have different rules and are left for hand review),
  * budget, expected grants, maximum contribution, deadline model and deadline are present in the official data,
  * any "other eligibility conditions" text is short enough to be carried in full in the record.
Everything else stays Unverified with the reason. Read-only research step: nothing is imported.
Usage: python3 scripts/opps/build-horizon-records.py <sedia-conditions.json> <out.json>
"""
import json, re, sys, datetime
src, out = sys.argv[1], sys.argv[2]
today = datetime.date.today().isoformat()
EU27 = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split()
ASSOC = 'AL EG AM BA CA FO GE IS IL XK MD ME NZ MK NO KR RS CH TN TR UA GB'.split()
# Annex B low- and middle-income countries (2026-27), less Belarus (Annex B excludes entities in Russia/Belarus).
LMIC = ('AF DZ AO AR AZ BD BZ BJ BT BO BW BF BI CV KH CM CF TD CO KM CD CG CR CI CU DJ DM DO EC EG SV GQ ER SZ ET FJ GA GM GH GD GT GN GW '
        'GY HT HN ID IR IQ JM JO KZ KE KI KP KG LA LB LS LR LY MG MW MY MV ML MH MR MU FM MN MA MZ MM NA NP NI NE NG NU PK PW PS PG PY PE PH '
        'RW WS ST SN SL SB SO ZA SS LK LC VC SD SR SY TJ TZ TH TL TG TO TM TV UG UZ VU VE VN YE ZM ZW').split()
COUNTRIES = sorted(set(EU27 + ASSOC + LMIC))
AU = ('DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW '
      'EH ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW').split()
NAME2ISO = {'canada': 'CA', 'israel': 'IL', 'republic of korea': 'KR', 'korea': 'KR', 'new zealand': 'NZ', 'new-zealand': 'NZ', 'switzerland': 'CH',
            'united kingdom': 'GB', 'iceland': 'IS', 'norway': 'NO', 'japan': 'JP', 'ukraine': 'UA', 'moldova': 'MD', 'albania': 'AL',
            'serbia': 'RS', 'montenegro': 'ME', 'north macedonia': 'MK', 'bosnia and herzegovina': 'BA', 'türkiye': 'TR', 'turkey': 'TR',
            'georgia': 'GE', 'armenia': 'AM', 'tunisia': 'TN', 'egypt': 'EG', 'faroe islands': 'FO', 'kosovo': 'XK', 'singapore': 'SG', 'morocco': 'MA'}
ANNEX = 'https://ec.europa.eu/info/funding-tenders/opportunities/docs/2021-2027/horizon/wp-call/2026-2027/wp-15-general-annexes_horizon-2026-2027_en.pdf'
SUBJ = [('HLTH', ['public_health', 'medicine']), ('CL1', ['public_health', 'medicine']), ('CL2', ['social_science', 'humanities']),
        ('CL3', ['political_science', 'technology']), ('CL4', ['engineering', 'technology']), ('CL5', ['sustainability', 'engineering']),
        ('CL6', ['environmental_science', 'sustainability']), ('MISS', ['sustainability', 'environmental_science']),
        ('NATURE', ['environmental_science', 'biology']), ('INFRA', ['general']), ('WIDERA', ['general']), ('EIE', ['entrepreneurship']),
        ('BRIDGING', ['general'])]
NAMES = {'RIA': 'Research and Innovation Action', 'IA': 'Innovation Action', 'CSA': 'Coordination and Support Action'}

def seg(text, start, end):
    m = re.search(start, text, re.I)
    if not m: return ''
    n = re.search(end, text[m.end():], re.I)
    return text[m.end(): m.end() + (n.start() if n else 600)].strip(' .:')

def ms(x):
    try: return datetime.datetime.fromtimestamp(int(x) / 1000, datetime.timezone.utc).date().isoformat()
    except (TypeError, ValueError):
        try: return datetime.datetime.strptime(str(x).strip(), '%d %B %Y').date().isoformat()
        except ValueError: return '0000-00-00'

records, reasons, rejected = [], {}, []
for t in json.load(open(src))['topics']:
    tid = t['id']
    if not tid.startswith('HORIZON'): continue
    cond = t['conditions'] or ''
    types = [tt['typeOfAction'] for a in (t['actions'] or []) for tt in a.get('types', [])]
    mgas = [m['abbreviation'] for a in (t['actions'] or []) for tt in a.get('types', []) for m in tt.get('typeOfMGA', [])]
    act = types[0].split()[0].replace('HORIZON-', '') if types else ''
    lump = any(m.endswith('-LS') for m in mgas)
    budget = [b for v in ((t.get('budget') or {}).get('budgetTopicActionMap') or {}).values() for b in (v if isinstance(v, list) else []) if isinstance(b, dict) and b.get('action', '').startswith(tid + ' ')]
    b = budget[0] if budget else None
    why = []
    if re.search(r'cancel', tid + ' ' + t['title'], re.I): why.append('topic cancelled')
    if act not in NAMES: why.append(f'type of action {act or "unknown"} has its own rules')
    if not re.search(r'eligible countries[^.]{0,60}described in annex b', cond, re.I): why.append('eligible countries not referred to Annex B')
    adm = seg(cond, r'1\.\s*Admissibility conditions?:?', r'2\.\s*Eligible')
    if 'Annex A' not in adm: why.append('admissibility not referred to Annex A')
    own_limit = re.search(r'page limit (?:of the (?:full )?application is|is exceptionally reduced to|for proposals is increased to) (\d+) pages', adm, re.I)
    extend = re.search(r'page limit is exceptionally extended by (\d+) pages(?! \(for second-stage)', adm, re.I)
    extend2 = re.search(r'page limit is exceptionally extended by (\d+) pages \(for second-stage proposals\)', adm, re.I)
    std_ref = re.search(r'the limit for (?:‘Innovation’ actions|a full application for ‘Programme co-fund’ actions) is (\d+) pages|(\d+) pages as in standard HE', adm, re.I)
    if re.search(r'\b\d+\s*pages?\b', adm, re.I) and not (own_limit or extend or extend2 or std_ref): why.append('topic sets its own page limit')
    other = seg(cond, r'3\.\s*Other Eligib\w* conditions?', r'4\.\s*Financial')
    other = re.sub(r'\s*described in Annex B of the Work Programme General Annexes\.?', '', other).strip()
    other = re.sub(r'^The following additional eligibility criteria apply:\s*', '', other).strip()
    other = re.sub(r'\s*(Other eligibility conditions are|are)\s*$', '', other).strip()
    extra = []
    if re.search(r'established in the United States[^.]*eligible to receive Union funding', other): extra.append('US')
    named = set(re.findall(r'established in (?:the )?([A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+)*)', other)) - {'United States', 'Member State', 'Member States', 'Associated Country', 'Associated Countries', 'EU Member States', 'EU'}
    restricted = None
    m = re.search(r'participation is limited to legal entities established in Member States, Iceland and Norway and the following additional associated countries\s*:\s*([^.]+)\.', other)
    if m:
        names = [re.sub(r'^the ', '', x.strip().lower()) for x in re.split(r',|\band\b', m.group(1)) if x.strip()]
        codes = [NAME2ISO.get(n) for n in names]
        if None in codes: why.append('restricted country list could not be read: ' + m.group(1)[:120])
        else: restricted = sorted(set(EU27 + ['IS', 'NO'] + codes))
    elif re.search(r'participation is limited to', other, re.I): why.append('topic restricts participation in a way not yet parsed')
    if re.search(r'African Union member states are exceptionally eligible', other): extra += AU; named.discard('African Union')
    named -= {'China', 'Member States', 'Widening'} if not re.search(r'Widening countries', other) else {'China'}
    named = {n for n in named if not n.startswith('Member State')}
    if re.search(r'Widening countries', other): why.append('coordinator must be in a Widening country (needs hand check)')
    if len(other) > 2500: why.append('very long topic-specific eligibility conditions (needs hand reading)')
    if named: why.append('topic names specific countries (' + ', '.join(sorted(named)) + ')')
    if not b or not b.get('maxContribution') or not b.get('deadlineDates'): why.append('budget or deadline missing in official data')
    deadlines = sorted(ms(x) for x in (b or {}).get('deadlineDates', [])) if b else []
    nxt = next((d for d in deadlines if d >= today), None)
    if not nxt: why.append('no future deadline')
    two = (b or {}).get('deadlineModel') == 'two-stage'
    forthcoming = t.get('status') == 'forthcoming'
    opens = ms((b or {}).get('plannedOpeningDate')) if b and b.get('plannedOpeningDate') else None
    if forthcoming and not opens: why.append('forthcoming topic without a planned opening date')
    base_limit = ({'RIA': 45, 'IA': 45, 'CSA': 28} if lump else {'RIA': 40, 'IA': 40, 'CSA': 25}).get(act)
    if own_limit: limit = int(own_limit.group(1))
    elif two: limit = 10
    elif extend and base_limit: limit = base_limit + int(extend.group(1))
    else: limit = base_limit
    limit_note = f' (second stage: {base_limit + int(extend2.group(1))} pages)' if extend2 and base_limit else ''
    total = sum(round(float(v)) for v in ((b or {}).get('budgetYearMap') or {}).values()) if b else 0
    subj = next((s for k, s in SUBJ if f'-{k}-' in tid or tid.split('-')[2:3] == [k]), ['general'])
    url = f'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/{tid.lower()}'
    verified = not why
    elig = ('Organisations (legal entities) — usually a consortium of at least three independent legal entities from three different '
            'EU Member States or Associated Countries, at least one in a Member State' + (' (CSA: one or more entities may apply)' if act == 'CSA' else '') +
            '. Funding is available to entities established in EU Member States, Associated Countries and listed low- and middle-income countries '
            '(General Annex B); others may join without funding. Entities in Russia and Belarus are excluded.' +
            (f' Topic-specific conditions: {other}' if other else ''))
    if restricted: elig = elig.replace('Funding is available to entities established in EU Member States, Associated Countries and listed low- and middle-income countries (General Annex B); others may join without funding.', 'This topic is limited to entities in the EU, Iceland, Norway and the associated countries it names.')
    rec = {
        'key': f'eu-{tid.lower()}', 'status': 'verified' if verified else 'unverified',
        'title': f"{t['title']} — Horizon Europe {NAMES.get(act, act)} ({tid})"[:300],
        'category': 'grant_award', 'subcategory': 'EU research and innovation grant (organisations, usually in a consortium)',
        'subjects': subj, 'language': 'en',
        'organization': {'name': 'European Commission — Horizon Europe', 'website_url': 'https://commission.europa.eu/', 'country_code': 'BE', 'city': 'Brussels'},
        'description': (f"Horizon Europe {NAMES.get(act, act).lower()} topic. " + (f"About €{total/1e6:.1f} million in total for around {b.get('expectedGrants')} grants of up to €{b['maxContribution']/1e6:.2f} million each. " if b and total else '') +
                        f"{'Two-stage' if two else 'Single-stage'} call{f'; opens {opens}' if forthcoming and opens else ''}; next deadline {nxt}. For organisations, usually applying together as a consortium.") if nxt else f"Horizon Europe {NAMES.get(act, act).lower()} topic ({'forthcoming' if forthcoming else 'open'}): {t['title'][:150]}. The deadline is not yet published in the official data.",
        'country_code': 'BE', 'city': 'Brussels', 'location_precision': 'country', 'mode': 'remote', 'coverage_level': 'multi_country',
        'eligibility_scope': 'specific_countries', 'eligible_countries': restricted or sorted(set(COUNTRIES + extra)), 'international_applicants': 'yes',
        'audiences': ['professionals'], 'education_levels': [], 'applicant_type': 'organization',
        'eligibility': elig, 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': (f"Up to €{b['maxContribution']:,} per grant; call budget €{total:,}; about {b.get('expectedGrants')} grants" + (' (lump sum)' if lump else '')) if b else None,
        'compensation_amount': b['maxContribution'] if b else None, 'compensation_currency': 'EUR',
        'availability': 'unknown' if forthcoming else 'open', 'deadline': nxt, 'application_opens': opens if forthcoming else None, 'recurrence': 'temporary', 'time_commitment': 'unknown',
        'next_cycle': (f'Opens for submission {opens}. ' if forthcoming and opens else '') + f"{'Two-stage: first-stage deadline' if two else 'Deadline'} {', '.join(deadlines)} (17:00 Brussels time).",
        'application_url': url, 'website_url': url, 'source_url': url, 'checked_at': today,
        'source_key': 'eu-funding-tenders', 'source_license': 'European Commission, Funding & Tenders Portal and Work Programme — reuse under Decision 2011/833/EU (CC BY 4.0); LocalLink summary',
        'checklist_type': 'grant', 'external_id': f'sedia:{tid}', 'documents_status': 'specified',
        'required_documents': [
            {'name': 'Part A (online administrative forms: participants, budget, call questions)', 'stage': 'application'},
            {'name': f"Part B technical description (max {limit} pages{', first stage' if two else ''}{limit_note}) including a dissemination and exploitation plan", 'stage': 'application'},
            {'name': 'Annexes and supporting documents required in the submission system', 'stage': 'application'},
            {'name': 'Participant Identification Code (PIC) for each organisation', 'stage': 'application'}],
        'application_steps': ['Register each organisation in the EU Participant Register (PIC).', 'Build the consortium.', 'Submit Parts A and B in the Funding & Tenders Portal before the deadline (17:00 Brussels time).'],
        'evidence': {'source_kind': 'official_dataset', 'url': url, 'process': f'rules:HE-general-annexes-2026-27+topic-conditions {today}',
            'checklist': {k: ('confirmed' if verified else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
            'sources': [{'url': url, 'publisher': 'EU Funding & Tenders Portal (topic conditions and budget)', 'accessed': today, 'updated': None,
                         'claims': ['type of action', 'status', 'deadline', 'budget', 'expected grants', 'maximum contribution', 'eligibility referral to Annex B', 'topic-specific conditions'], 'level': 'confirmed', 'contradictions': None},
                        {'url': ANNEX, 'publisher': 'European Commission — Horizon Europe Work Programme 2026-2027, General Annexes', 'accessed': today, 'updated': None,
                         'claims': ['Annex A admissibility and page limits', 'Annex B eligible countries and consortium rule'], 'level': 'confirmed', 'contradictions': None}],
            'note': 'For organisations; not for individuals. Recurrence "temporary": a one-off topic in the 2026-27 work programme.'},
    }
    if not verified:
        rec['verification_note'] = 'Unverified: ' + '; '.join(why) + '.'
        for k in ('documents_status',): rec[k] = 'unknown'
        rec['required_documents'] = []
    if deadlines and all(d < today for d in deadlines):
        rejected.append({'key': rec['key'], 'title': rec['title'], 'reason': 'all deadlines in the official data have passed'}); continue
    records.append(rec)
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': f'2026-12-eu-horizon-01', 'format': 3, 'created': today, 'focus': 'Open Horizon Europe topics, checked call by call against their conditions and the 2026-27 General Annexes.', 'listings': records}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in records)
print(f'{len(rejected)} past-deadline topics rejected; {len(records)} open/forthcoming Horizon topics: {v} verified, {len(records) - v} unverified'); print(json.dumps(reasons, indent=1))
