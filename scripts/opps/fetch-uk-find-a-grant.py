"""Stages UK government grants from Find a grant (find-government-grants.service.gov.uk; Open Government Licence v3.0):
the listing pages and each grant's detail page, as text. Read-only; robots.txt respected; 1 request/second."""
import html, io, re, sys, tarfile, time, urllib.request, urllib.robotparser
out = sys.argv[1]; UA = 'LocalLink research (github.com/emilystarz/locallink)'; BASE = 'https://www.find-government-grants.service.gov.uk'
rp = urllib.robotparser.RobotFileParser(BASE + '/robots.txt')
try: rp.read()
except Exception: pass
def get(u):
    if not rp.can_fetch(UA, u): raise Exception('robots disallow')
    return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'ignore')
def text(h):
    h = re.sub(r'(?is)<(script|style|noscript|svg|header|footer|nav)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|/dt|/dd|h\d[^>]*)>', '\n', h)
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))))
slugs = []
for p in range(1, 30):
    h = get(f'{BASE}/grants?skip={(p - 1) * 10}&limit=10&page={p}')
    found = [s for s in re.findall(r'href="/grants/([a-z0-9-]+)"', h) if s not in slugs]
    if not found: break
    slugs += found; time.sleep(1)
print('grants listed:', len(slugs))
tf = tarfile.open(out, 'w:gz')
for s in slugs:
    try:
        u = f'{BASE}/grants/{s}'; b = f'# source: {u}\n{text(get(u))}'.encode()
        ti = tarfile.TarInfo(s + '.txt'); ti.size = len(b); tf.addfile(ti, io.BytesIO(b))
    except Exception as e: print('fail', s, e)
    time.sleep(1)
tf.close(); print('done')
