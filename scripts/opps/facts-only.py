"""Enforces the facts-only rule for sources whose page text LocalLink may not copy (registry license mentions
'facts only'). For every record in the given batch files:
  * the text the builder extracted from the page (description, eligibility, award_text) is moved OUT of the repository
    into the research workspace (~/.locallink-private/extracts/<source>/<key>.json), where writers use it to draft;
  * the record gets LocalLink's own wording from research/summaries/<source_key>.json when a summary exists
    (written by a person or a research worker from the facts, never pasted);
  * otherwise it gets a factual template and `summary_pending: true`. Pending records stay Verified in staging but are
    NOT exported as import candidates (export-verified.py skips them).
Usage: python3 scripts/opps/facts-only.py research/opportunities/<batch>.json [...]"""
import json, os, re, sys
REG = {s['key']: s for s in json.load(open('research/sources/registry.json'))['sources']}
FACTS_ONLY = {k for k, s in REG.items() if re.search(r'facts only', s.get('license', ''), re.I)}
PRIV = os.path.expanduser('~/.locallink-private/extracts')
def money(s):
    m = re.findall(r'(?:£|\$|€|R\$|COP\s?\$?|CNY\s?)\s?[\d][\d,.]*(?:\s*(?:million|m|k|mil|milhões))?', s or '')
    return ', '.join(dict.fromkeys(m[:3]))
for f in sys.argv[1:]:
    d = json.load(open(f)); changed = 0
    for l in d.get('listings', []):
        src = l.get('source_key')
        state_prog = src == 'business-gov-au' and '(' in (l.get('subcategory') or '')  # state programmes listed on business.gov.au
        if src not in FACTS_ONLY and not state_prog: continue
        p = os.path.join(PRIV, src); os.makedirs(p, exist_ok=True)
        ext = os.path.join(p, l['key'] + '.json')
        old = {k: l.get(k) for k in ('description', 'eligibility', 'award_text')}
        if not l.get('_templated') and any(old.values()):
            json.dump({'url': l.get('source_url'), 'title': l['title'], **old}, open(ext, 'w'), ensure_ascii=False, indent=1)
        S = {}
        sp = f'research/summaries/{src}.json'
        if os.path.exists(sp): S = json.load(open(sp)).get(l['key'], {})
        es = 'es' if l.get('language') == 'es' else 'pt' if l.get('language') == 'pt' else 'en'
        dl = l.get('deadline') or ''
        when = {'en': f'Deadline {dl}.' if dl else ('Open with no fixed deadline.' if l.get('recurrence') == 'ongoing' else 'Dates as announced on the official page.'),
                'es': f'Cierre {dl}.' if dl else 'Fechas según la página oficial.', 'pt': f'Prazo {dl}.' if dl else 'Datas conforme a página oficial.'}[es]
        who = {'individual': {'en': 'individual applicants', 'es': 'personas', 'pt': 'pesquisadores (pessoa física)'},
               'organization': {'en': 'organisations', 'es': 'entidades', 'pt': 'empresas ou instituições'},
               'both': {'en': 'individuals and organisations', 'es': 'personas y entidades', 'pt': 'pessoas e instituições'}}[l.get('applicant_type', 'organization')][es]
        org = l['organization']['name']
        amt = money(old.get('award_text') or '') or money(old.get('description') or '')
        tmpl_desc = {'en': f"{l['title']} — funding from {org} for {who}. {('Amounts stated: ' + amt + '. ') if amt else ''}{when}",
                     'es': f"{l['title']} — convocatoria de {org} dirigida a {who}. {('Montos: ' + amt + '. ') if amt else ''}{when}",
                     'pt': f"{l['title']} — chamada da {org} para {who}. {('Valores: ' + amt + '. ') if amt else ''}{when}"}[es]
        tmpl_elig = {'en': f'Open to {who}; see the official page for the full eligibility rules.', 'es': f'Dirigida a {who}; ver las condiciones completas en la página oficial.',
                     'pt': f'Para {who}; ver as condições completas na página oficial.'}[es]
        l['description'] = S.get('description') or (tmpl_desc if len(tmpl_desc) >= 80 else tmpl_desc + ' Details on the official page.')
        l['eligibility'] = S.get('eligibility') or tmpl_elig
        l['award_text'] = S.get('award_text') or (amt or None)
        l['summary_pending'] = not (S.get('description') and S.get('eligibility'))
        l['_templated'] = True
        changed += 1
    json.dump(d, open(f, 'w'), ensure_ascii=False, indent=1)
    print(f'{f}: {changed} facts-only records ({sum(1 for l in d["listings"] if l.get("summary_pending"))} awaiting a LocalLink summary)')
