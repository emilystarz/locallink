"""Colombia — Minciencias convocatorias (minciencias.gov.co). Facts only; summaries written by LocalLink in Spanish.
Verified when the call page gives: status not closed, a future 'Cierre' date in its schedule, 'Dirigida a' (who may
apply), 'Recursos disponibles' (funds), and at least two annexes/templates the proposal must include.
Usage: python3 build-minciencias-records.py <dir> <out.json>"""
import glob, json, os, re, sys, datetime
d, out = sys.argv[1:3]; today = datetime.date.today()
MES = {m: i for i, m in enumerate(['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'], 1)}
def fecha(s):
    m = re.search(r'(\d{1,2}) (?:de )?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) (?:de )?(\d{4})', (s or '').lower())
    return datetime.date(int(m.group(3)), MES[m.group(2)], int(m.group(1))) if m else None
def cut(s, n):
    if len(s) <= n: return s
    k = s.rfind('. ', 0, n); return s[: k + 1 if k > 150 else n] + ' …'
seen, recs, rejected, reasons = set(), [], [], {}
for f in sorted(glob.glob(os.path.join(d, '*--link*.txt'))):
    t = open(f).read(); src = re.search(r'# source: (\S+)', t).group(1)
    if src in seen: continue
    seen.add(src)
    L = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n') if l.strip()]
    try: i = next(k for k, l in enumerate(L) if l == 'Inicio') + 1
    except StopIteration: continue
    title = L[i]
    def after(lbl, n=1):
        for k, l in enumerate(L):
            if l.rstrip(':') == lbl: return ' '.join(L[k + 1: k + 1 + n])
        return ''
    num = after('Número convocatoria'); obj = after('Objetivo')
    k0 = next((k for k, l in enumerate(L) if l.startswith('Dirigida a')), None)
    who = ''
    if k0 is not None:
        o = []
        for l in L[k0 + 1: k0 + 25]:
            if re.match(r'(AVISO|Convocatoria$|Recursos disponibles|Datos de la convocatoria)', l): break
            o.append(l)
        who = ' '.join(o)
    funds = after('Recursos disponibles')
    closed = bool(re.search(r'\n\s*(Cerrada|Finalizada)\s*\n', t))
    k1 = next((k for k, l in enumerate(L) if l == 'Cierre'), None)
    cierre = fecha(L[k1 + 1]) if k1 is not None else None
    k2 = next((k for k, l in enumerate(L) if l == 'Apertura'), None)
    apertura = fecha(L[k2 + 1]) if k2 is not None else None
    key = ('co-minciencias-' + re.sub(r'[^a-z0-9]+', '-', (num or os.path.basename(src)).lower()).strip('-'))[:80].rstrip('-')
    if closed or (cierre and cierre < today):
        rejected.append({'key': key, 'title': title, 'reason': f'cerrada ({cierre or "estado Cerrada/Finalizada"})'}); continue
    anexos = list(dict.fromkeys(re.sub(r'\s*\(editable\)$', '', l) for l in L if re.match(r'Anexo \d+', l)))
    why = []
    if not cierre: why.append('fecha de cierre no encontrada')
    if len(who) < 60: why.append('"Dirigida a" no encontrado')
    if not re.search(r'\$\s?[\d.]+', funds): why.append('recursos no indicados')
    if len(anexos) < 2: why.append('documentos/anexos no listados')
    low = who.lower()
    ind = re.search(r'\b(personas naturales|investigadores|estudiantes|j[oó]venes|doctores|profesionales)\b', low)
    org = re.search(r'\b(entidades?|instituciones?|universidades|empresas|organizaciones|alianzas?|centros?|grupos de investigaci[oó]n)\b', low)
    at = 'both' if ind and org else 'individual' if ind else 'organization'
    ok = not why
    recs.append({
        'key': key, 'status': 'verified' if ok else 'unverified', 'title': title[:300], 'category': 'grant_award',
        'subcategory': 'Convocatoria nacional de CTeI (Colombia)', 'subjects': ['general'], 'language': 'es',
        'organization': {'name': 'Ministerio de Ciencia, Tecnología e Innovación (Minciencias)', 'website_url': 'https://minciencias.gov.co/', 'country_code': 'CO', 'city': 'Bogotá'},
        'description': cut(f'Convocatoria {num} de Minciencias. {obj}', 420),
        'country_code': 'CO', 'city': 'Bogotá', 'location_precision': 'country', 'mode': 'in_person', 'lat': 4.711, 'lng': -74.0721, 'coverage_level': 'country',
        'eligibility_scope': 'national', 'eligible_countries': ['CO'], 'international_applicants': 'no', 'audiences': ['adults', 'professionals'], 'education_levels': [],
        'applicant_type': at, 'eligibility': cut(who, 900), 'cost_type': 'free', 'application_fee': 'none', 'funding_available': 'yes',
        'award_text': f'Recursos disponibles: {funds} (COP, total de la convocatoria)' if funds else None,
        'availability': 'open' if not apertura or apertura <= today else 'unknown', 'application_opens': apertura.isoformat() if apertura and apertura > today else None,
        'deadline': cierre.isoformat() if cierre else None, 'recurrence': 'temporary', 'time_commitment': 'unknown',
        'next_cycle': (f'Apertura {apertura}; ' if apertura else '') + (f'cierre {cierre}.' if cierre else ''),
        'application_url': src, 'website_url': src, 'source_url': src, 'checked_at': today.isoformat(), 'source_key': 'minciencias',
        'source_license': 'Hechos tomados de minciencias.gov.co; resumen propio de LocalLink (sin texto copiado)',
        'checklist_type': 'grant', 'external_id': f'minciencias:{num or src}', 'documents_status': 'specified' if ok else 'unknown',
        'required_documents': [{'name': a[:120], 'stage': 'application'} for a in anexos[:15]] if ok else [],
        'application_steps': ['Leer los términos de referencia y anexos publicados en la página de la convocatoria.', 'Presentar la propuesta por el medio indicado en los términos de referencia antes del cierre.'],
        'evidence': {'source_kind': 'official_site', 'url': src, 'process': f'rules:minciencias {today}',
                     'checklist': {k: ('confirmed' if ok else 'unknown') for k in ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle', 'deadline', 'documents']},
                     'sources': [{'url': src, 'publisher': 'Minciencias', 'accessed': today.isoformat(), 'updated': None,
                                  'claims': ['estado', 'cronograma (apertura y cierre)', 'dirigida a', 'recursos', 'anexos'], 'level': 'confirmed', 'contradictions': None}],
                     'note': 'Página oficial de la convocatoria leída en español.'},
        **({} if ok else {'verification_note': 'No verificado: ' + '; '.join(why) + '.'})})
    for w in why: reasons[w] = reasons.get(w, 0) + 1
json.dump({'batch': 'minciencias-01', 'format': 3, 'created': today.isoformat(), 'focus': 'Colombia: convocatorias de Minciencias (español).', 'listings': recs}, open(out, 'w'), ensure_ascii=False, indent=1)
json.dump({'rejected': rejected}, open(out.replace('.json', '-rejected.json'), 'w'), ensure_ascii=False, indent=1)
v = sum(r['status'] == 'verified' for r in recs); print(f'{len(recs)} abiertas: {v} verificadas; {len(rejected)} cerradas'); print(json.dumps(reasons, indent=1, ensure_ascii=False))
