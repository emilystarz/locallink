"""Lists all active NIH Guide funding opportunities (PA, PAR, RFA) via the NIH Guide search service and fetches each
announcement page as text (US federal, public domain). Read-only; robots.txt respected (stored copy for grants.nih.gov);
1 request/second. Usage: python3 fetch-nih-active.py <out.tar.gz>"""
import html, io, json, re, sys, tarfile, time, urllib.request, urllib.robotparser, os
out = sys.argv[1]; UA = 'LocalLink research (github.com/emilystarz/locallink)'
def get(u, accept='*/*'):
    return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': accept}), timeout=90).read().decode('utf-8', 'ignore')
rp = urllib.robotparser.RobotFileParser(); rp.parse(open('research/sources/robots/grants.nih.gov.txt').read().splitlines())
def text(h):
    h = re.sub(r'(?is)<(script|style|nav|header|footer)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|h\d[^>]*)>', '\n', h); h = re.sub(r'(?i)</t[dh]>', ' | ', h)
    return re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))).replace('\n ', '\n')
docs = []
for page in range(1, 60):
    u = f'https://search.grants.nih.gov/guide/api/data?perpage=100&sort=rel_date:desc&type=active&parentic=all&primaryic=all&activitycodes=all&doctype=all&parentfoa=all&daterange=01021991-12312099&clinicaltrials=all&fields=all&spons=true&query=&page={page}'
    try: d = json.loads(get(u, 'application/json'))
    except Exception as e: print('list fail', page, e); break
    hits = d.get('data', {}).get('hits', {}).get('hits', []) if isinstance(d.get('data'), dict) else d.get('hits', {}).get('hits', [])
    if not hits: break
    for h in hits:
        s = h.get('_source', h); num = s.get('docnum') or s.get('id'); url = s.get('url') or s.get('doc_url')
        if num and re.match(r'(PA|PAR|PAS|RFA)-', str(num)): docs.append((num, url))
    time.sleep(1)
docs = list(dict.fromkeys(docs)); print('active NOFOs listed:', len(docs))
tf = tarfile.open(out, 'w:gz'); n = 0
for num, url in docs:
    url = url or f"https://grants.nih.gov/grants/guide/{'rfa-files' if num.startswith('RFA') else 'pa-files'}/{num}.html"
    url = url.replace('http://', 'https://')
    if not rp.can_fetch(UA, url): continue
    try:
        b = f'# source: {url}\n# record: nihguide-{num.lower()}\n{text(get(url))}'.encode()
        ti = tarfile.TarInfo(num + '.txt'); ti.size = len(b); tf.addfile(ti, io.BytesIO(b)); n += 1
    except Exception as e: print('fail', num, e)
    time.sleep(1)
tf.close(); print('fetched', n)
