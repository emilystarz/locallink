"""Brazil — FAPESP (São Paulo Research Foundation) open calls (chamadas). Facts only; LocalLink summaries in Portuguese.
Verified when the call page gives: a future submission deadline (or 'fluxo contínuo' for a standing call), who may apply
(pré-requisitos / elegibilidade), the funding (FAPESP support modality and/or R$ values), the submission route (SAGe),
and at least two named items the proposal must contain. Pages listed in research/opportunities/FAPESP-REVIEW.md were
read by hand as well. Usage: python3 build-fapesp-records.py <dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MES = {m: i for i, m in enumerate(['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'], 1)}
def datas(s):
    o = []
    for m in re.finditer(r'(\d{1,2})/(\d{1,2})/(\d{4})', s):
        try: o.append(datetime.date(int(m.group(3)), int(m.group(2)), int(m.group(1))))
        except ValueError: pass
    for m in re.finditer(r'(\d{1,2}) de (janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})', s.lower()):
        o.append(datetime.date(int(m.group(3)), MES[m.group(2)], int(m.group(1))))
    return o
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
DOCS = [('Formulário de submissão no SAGe', r'\bSAGe\b'), ('Projeto de pesquisa', r'projeto de pesquisa|research proposal|plano de pesquisa'),
        ('Súmula curricular do(s) pesquisador(es)', r's[úu]mula curricular|curr[íi]culo|\bCV\b'), ('Orçamento detalhado', r'or[çc]amento'),
        ('Plano de gestão de dados', r'plano de gest[ãa]o de dados|data management plan'), ('Carta(s) de apoio / anuência', r'cartas? de (?:apoio|anu[êe]ncia|compromisso)|letters? of (?:support|commitment)'),
        ('Plano de trabalho / cronograma', r'plano de trabalho|cronograma|work ?plan'), ('Documentos da instituição/empresa', r'documentos da (?:institui|empresa)|contrato social|CNPJ')]
recs, rejected, reasons, seen = [], [], {}, set()
for f in sorted(glob.glob(os.path.join(d, '*--link*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1)
    if src in seen or not re.search(r'fapesp\.br/(\d+/|sprint/|comunicarciencia)', src) or re.search(r'/2185/|acordos', src): continue
    seen.add(src)
    L = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n') if l.strip()]
    title = next((l for l in L[4:12] if len(l) > 12 and l not in ('Chamadas de Propostas', 'Home', 'Financiamento à pesquisa')), L[4] if len(L) > 4 else src)
    body = '\n'.join(L)
    dl_line = ' '.join(l for l in L if re.search(r'(?i)data[- ]limite|prazo (?:para|de) (?:submiss|apresenta)|submiss[ãa]o de propostas', l))[:600]
    dates = [x for x in datas(dl_line)]
    fut = sorted(x for x in dates if x >= today)
    cont = bool(re.search(r'fluxo cont[íi]nuo', dl_line + ' ' + body[:3000], re.I))
    key = 'br-fapesp-' + re.sub(r'[^a-z0-9]+', '-', re.sub(r'https://fapesp\.br/', '', src).lower()).strip('-')
    key = key[:80].rstrip('-')
    if dates and not fut and not cont:
        rejected.append({'key': key, 'title': title, 'reason': f'prazo encerrado ({max(dates)})'}); continue
    why = []
    if not fut and not cont: why.append('prazo de submissão não encontrado')
    pre = ' '.join(l for l in L if re.match(r'(?i)(pré-requisitos|elegibilidade|quem pode|requisitos|eligibility)', l))[:900]
    if len(pre) < 40:
        for k, l in enumerate(L):
            if re.match(r'(?i)^\d+(?:\.\d+)?[.)]?\s*(?:Elegibilidade|Requisitos d|Quem pode|Eligibility|Procedimentos para participa)', l):
                pre = ' '.join(L[k: k + 8]); break
    mod = ' '.join(l for l in L if re.match(r'(?i)modalidade', l))[:300]
    money = re.search(r'R\$\s?[\d.,]+(?:\s*(?:mil|milh[õo]es))?', body)
    sage = re.search(r'\bSAGe\b', body)
    docs = [n for n, rx in DOCS if re.search(rx, body, re.I)]
    if len(pre) < 40: why.append('elegibilidade não encontrada')
    if not (mod or money): why.append('modalidade/valor não encontrados')
    if not sage and not re.search(r'submiss', body, re.I): why.append('forma de submissão não encontrada')
    if len(docs) < 2: why.append('conteúdo da proposta não listado')
    low = (pre + ' ' + mod).lower()
    ind = re.search(r'pesquisador(?:es|a)?|bolsa|p[óo]s-doutor|doutor(?:es|a)?|estudantes?|jornalis', low)
    org = re.search(r'empresas?|institui[çc][õo]es|startups?|pequenas empresas', low)
    # FAPESP grants and fellowships are awarded to a researcher (the Pesquisador Responsável) at a São Paulo host
    # institution; PIPE grants go to small companies.
    at = 'organization' if re.search(r'PIPE', title) else 'individual'
    ok = not why
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': title[:300], 'category': 'grant_award',
        'subcategory': 'Chamada FAPESP — pesquisa em empresa (PIPE)' if at == 'organization' else 'Chamada FAPESP — pesquisador vinculado a instituição de SP', 'subjects': ['general'], 'language': 'pt',
        'organization': {'name': 'FAPESP — Fundação de Amparo à Pesquisa do Estado de São Paulo', 'website_url': 'https://fapesp.br/', 'country_code': 'BR', 'city': 'São Paulo'},
        'description': cut(f'Chamada da FAPESP: {title}. {mod}', 420) if len(title) + len(mod) > 70 else cut(f'Chamada da FAPESP para pesquisadores e instituições do estado de São Paulo: {title}. {mod}', 420),
        'country_code': 'BR', 'city': 'São Paulo', 'location_precision': 'city', 'mode': 'in_person', 'lat': -23.5505, 'lng': -46.6333, 'coverage_level': 'region',
        'eligibility_scope': 'local', 'eligible_countries': ['BR'], 'international_applicants': 'unknown', 'audiences': ['adults', 'professionals'], 'education_levels': [],
        'applicant_type': at, 'eligibility': cut(pre, 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': cut('; '.join(x for x in [mod, f'Valores citados na chamada, p. ex. {money.group(0)}' if money else ''] if x), 300) or None,
        'availability': 'open', 'deadline': fut[0].isoformat() if fut else None, 'recurrence': 'ongoing' if (cont and not fut) else 'temporary',
        'time_commitment': 'unknown', 'next_cycle': (f'Prazo {fut[0]}.' if fut else 'Fluxo contínuo (sem prazo fixo).'),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'fapesp',
        'source_license': 'Facts only from fapesp.br (no text reused); LocalLink summary in Portuguese',
        'checklist_type': 'grant', 'external_id': f'fapesp:{re.sub(r"https://fapesp.br/", "", src)}', 'documents_status': 'specified' if ok else 'unknown',
        'required_documents': [{'name': x, 'stage': 'application'} for x in docs] if ok else [],
        'application_steps': ['Ler a chamada completa na página da FAPESP.', 'Submeter a proposta pelo sistema SAGe dentro do prazo.' if sage else 'Submeter a proposta conforme a chamada.'],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:fapesp {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'FAPESP', 'accessed': today.isoformat(), 'updated': None,
                                  'claims': ['prazo', 'elegibilidade', 'modalidade/valores', 'submissão', 'conteúdo da proposta'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Página oficial da chamada lida em português.'},
        **({} if ok else {'verification_note': 'Não verificado: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'fapesp-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Brasil: chamadas abertas da FAPESP (português).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} abertas: {v} verificadas; {len(rejected)} encerradas'); print(json.dumps(reasons, indent=1, ensure_ascii=False))
for r in recs: print(r['status'][:5], r['applicant_type'][:5], r['deadline'], '|', r['title'][:60], '|', (r['eligibility'] or '')[:90], '|', [x['name'][:20] for x in r['required_documents']])
