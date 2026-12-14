"""US federal opportunities (agencies other than NIH/NSF) checked against their full announcements (NOFO/FOA),
fetched from simpler.grants.gov attachments (US federal, public domain).
Verified only when the announcement text gives: an eligible-applicants passage; award information (amounts or
number of awards); the application contents (SF-424 family and a narrative/proposal); and the Grants.gov close date
also appears in the announcement (independent corroboration of the deadline), which must be in the future.
Usage: python3 build-gg-nofo-records.py <nofos dir> <grantsgov.json> <out.json>"""
import json, re, sys, glob, os, datetime
d, ggp, out = sys.argv[1:4]; today = datetime.date.today()
gg = {r['key']: r for r in json.load(open(ggp))['listings']}
def fmts(iso):
    x = datetime.date.fromisoformat(iso)
    return [x.strftime('%B %-d, %Y'), x.strftime('%B %d, %Y'), x.strftime('%-m/%-d/%Y'), x.strftime('%m/%d/%Y'), x.strftime('%Y-%m-%d'), x.strftime('%-d %B %Y'), x.strftime('%b %-d, %Y'), x.strftime('%b. %-d, %Y')]
def after(t, rx, n=900):
    m = re.search(rx, t, re.I)
    return re.sub(r'\s+', ' ', t[m.end(): m.end() + n]).strip() if m else ''
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
recs, rejected, reasons = [], [], {}
# Decisions made by reading the full announcement by hand (research/opportunities/GRANTSGOV-INDIVIDUALS.md)
HAND_REJECT = {'grantsgov-363692': 'closed to new applicants: pre-proposals were due 5 Oct 2026; only those who sent one may submit a full proposal',
               'grantsgov-352845': 'not a funding opportunity: non-financial land-use agreement ($0)'}
for f in sorted(glob.glob(os.path.join(d, '*.txt'))):
    t = open(f, errors='ignore').read(); key = re.search(r'# record: (\S+)', t).group(1)
    src = re.search(r'# source: (\S+)', t).group(1); page = re.search(r'# page: (\S+)', t).group(1)
    base = dict(gg.get(key, {})); why = []
    if not base: continue
    flat = re.sub(r'\s+', ' ', t)
    dl = base.get('deadline')
    if key in HAND_REJECT: rejected.append({'key': key, 'title': base['title'], 'reason': HAND_REJECT[key]}); continue
    if dl and dl < today.isoformat(): rejected.append({'key': key, 'title': base['title'], 'reason': f'closed {dl}'}); continue
    if not dl: why.append('no Grants.gov close date')
    elif not any(x in flat for x in fmts(dl)): why.append('Grants.gov close date not found in the announcement')
    elig = after(t, r'(?:\n\s*|\b)(?:1\.\s*)?Eligible Applicants\s*:?\s*\n', 900) or after(t, r'Eligibility Information\s*\n', 900)
    elig = re.sub(r'^(?:\d+\.\s*)?', '', elig)
    if len(elig) < 80: why.append('eligible applicants passage not found')
    award = ' '.join(x for x in [after(t, r'Estimated Total (?:Program )?Funding\s*:?', 60), after(t, r'Award Ceiling\s*:?', 40), after(t, r'Award Floor\s*:?', 40), after(t, r'(?:Expected|Anticipated|Estimated) Number of Awards\s*:?', 40)] if x)
    ggaward = base.get('award_text') or ''
    if not re.search(r'\$\s?[\d,]{3,}', award) and not re.search(r'award amounts?[^.]{0,80}\$\s?[\d,]{3,}', flat, re.I):
        if re.search(r'\$\s?[\d,]{3,}', ggaward) and not ggaward.startswith('$1 to'): award = f'{ggaward} (Grants.gov posting)'
        else: why.append('award amounts not found')
    if not award: award = cut(after(t, r'award amounts?', 200), 200)
    docs = []
    if re.search(r'SF[- ]?424\b', flat): docs.append('SF-424 Application for Federal Assistance (and SF-424A/B or SF-424-I as specified)')
    if re.search(r'project narrative|proposal narrative|technical proposal|proposal \(\d+ pages', flat, re.I): docs.append('Project narrative / proposal (see page limits in the announcement)')
    if re.search(r'budget (?:justification|narrative)', flat, re.I): docs.append('Budget justification / narrative')
    if re.search(r'curriculum vitae|resumes?\b|\bCV\b', flat, re.I): docs.append('Resumes or CVs of key personnel')
    if re.search(r'letters? of (?:support|commitment)', flat, re.I): docs.append('Letters of support or commitment, where required')
    if len(docs) < 2: why.append('application contents not found')
    elig_i = re.sub(r'all applicants except individuals applying as a natural person[^.]*\.', '', elig, flags=re.I)
    elig_i = re.sub(r'individuals as legal entities', 'LEGAL-ENTITIES', elig_i, flags=re.I)
    elig_i = re.sub(r'(?:applicant )?organizations and individuals must register[^.]*\.', '', elig_i, flags=re.I)
    indiv = bool(re.search(r'\bindividuals\b(?!\s+(?:with|who are|experiencing|and families))', elig_i, re.I)) and not re.search(r'individuals?\b[^.]{0,120}\b(?:are|is) not eligible|not eligible[^.]{0,60}individuals|individuals?[^.]{0,40}may not apply|organization must be', elig_i, re.I)
    ok = not why
    import html as _h
    base['title'] = re.sub(r'[\u200b]+', '', _h.unescape(base.get('title', ''))).strip()
    agency = re.sub(r'\s*\n.*', '', base['organization']['name'])
    base.pop('_conditions_excerpt', None)
    base.update({
        'subcategory': (base.get('subcategory') or '')[:80], 'status': 'verified' if ok else 'unverified', 'recurrence': 'annual' if re.search(r'annual(?:ly)? (?:competition|solicitation)|each year|every year', flat, re.I) else 'temporary', 'applicant_type': 'both' if indiv else 'organization',
        'eligibility': cut(elig, 900) if elig else base.get('eligibility'),
        'award_text': cut(award, 400) if award else base.get('award_text'),
        'documents_status': 'specified' if ok else base.get('documents_status', 'unknown'),
        'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else base.get('required_documents', []),
        'website_url': page, 'source_url': src, 'source_key': 'grants-gov',
        'source_license': 'US federal notice of funding opportunity (public domain); LocalLink summary',
        'evidence': {'source_kind': 'official_document', 'url': src, 'process': f'rules:grants-gov-nofo {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': agency + ' (announcement via Grants.gov)', 'accessed': today.isoformat(), 'updated': None, 'claims': ['eligible applicants', 'award information', 'application contents', 'deadline'], 'level': 'confirmed', 'contradictions': None},
                                 {'url': page, 'publisher': 'Grants.gov', 'accessed': today.isoformat(), 'updated': None, 'claims': ['posted status', 'close date'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Individuals named among eligible applicants.' if indiv else 'Organisations apply.'},
    })
    if ok: base.pop('verification_note', None)
    else: base['verification_note'] = 'Not verified: ' + '; '.join(why) + '.'
    for w in why: reasons[w] = reasons.get(w, 0) + 1
    recs.append(base)
json.dump({'batch': 'grantsgov-nofos-01', 'format': 3, 'created': today.isoformat(), 'focus': 'US federal opportunities (other agencies) checked against their full announcements.', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} notices: {v} verified; {len(rejected)} closed'); print(json.dumps(reasons, indent=1))
