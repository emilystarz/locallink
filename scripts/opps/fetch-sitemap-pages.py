"""Stages official pages listed in a site's sitemap, as text. Read-only; robots.txt respected; 1 request/second.
Usage: python3 fetch-sitemap-pages.py <sitemap-url> <url-regex> <out.tar.gz> [max-pages]
Sitemap indexes are followed one level. Only URLs matching the regex are fetched."""
import socket; socket.setdefaulttimeout(60)
import html, io, re, sys, tarfile, time, urllib.parse, urllib.request, urllib.robotparser
sm, rx, out = sys.argv[1:4]; mx = int(sys.argv[4]) if len(sys.argv) > 4 else 2000
UA = 'LocalLink research (github.com/emilystarz/locallink)'
base = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(sm))
rp = urllib.robotparser.RobotFileParser(base + '/robots.txt')
try: rp.read()
except Exception as e: print('robots.txt unreadable:', e); sys.exit(1)
CD = max(1, float(rp.crawl_delay(UA) or 1))
def get(u):
    if not rp.can_fetch(UA, u): raise Exception('robots disallow')
    time.sleep(CD - 1)  # honour Crawl-delay
    return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'ignore')
def text(h):
    h = re.sub(r'(?is)<(script|style|noscript|svg|header|footer|nav)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|/dt|/dd|/th|/td|h\d[^>]*)>', '\n', h)
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))))
urls, x = [], get(sm)
subs = re.findall(r'<sitemap>\s*<loc>([^<]+)</loc>', x)
for s in subs or [None]:
    y = x if s is None else get(s.strip())
    for u in re.findall(r'<url>\s*<loc>([^<]+)</loc>', y):
        u = html.unescape(u.strip())
        if re.search(rx, u) and u not in urls: urls.append(u)
    if s: time.sleep(1)
print('urls matched:', len(urls)); urls = urls[:mx]
tf = tarfile.open(out, 'w:gz'); ok = 0
for u in urls:
    try:
        b = f'# source: {u}\n# fetched: {time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}\n{text(get(u))}'.encode()
        name = re.sub(r'[^a-z0-9-]+', '-', urllib.parse.urlparse(u).path.lower()).strip('-')[:120] or 'index'
        ti = tarfile.TarInfo(name + '.txt'); ti.size = len(b); tf.addfile(ti, io.BytesIO(b)); ok += 1
    except Exception as e: print('fail', u, e)
    time.sleep(1)
tf.close(); print('fetched', ok)
