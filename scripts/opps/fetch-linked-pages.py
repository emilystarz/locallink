"""For each listed official page, stages the page and the pages it links to with an apply/guidelines link, as text.
Read-only; robots.txt of every host respected; 1 request/second; at most 3 linked pages per source page.
Usage: python3 fetch-linked-pages.py <urls.txt> <anchor-regex> <out.tar.gz> [max-links-per-page]"""
import socket; socket.setdefaulttimeout(60)
import html, io, re, sys, tarfile, time, urllib.parse, urllib.request, urllib.robotparser
lst, arx, out = sys.argv[1:4]; HREF = None
if '|href=' in arx: arx, HREF = arx.split('|href=', 1)
MAXL = int(sys.argv[4]) if len(sys.argv) > 4 else 3
UA = 'LocalLink research (github.com/emilystarz/locallink)'; RP = {}
def allowed(u):
    b = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(u))
    if b not in RP:
        rp = urllib.robotparser.RobotFileParser(b + '/robots.txt')
        try: rp.read()
        except Exception: rp = None   # unreadable robots.txt: do not fetch that host
        RP[b] = rp
    return RP[b] is not None and RP[b].can_fetch(UA, u)
def delay(u):
    rp = RP.get('{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(u)))
    try: return max(1, float(rp.crawl_delay(UA) or 1)) if rp else 1
    except Exception: return 1
def get(u, hops=0):
    if not allowed(u): raise Exception('robots disallow or unreadable')
    time.sleep(delay(u) - 1)  # honour Crawl-delay (the loop already waits 1 s)
    r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60)
    data = r.read()
    if data[:4] == b'%PDF' or 'pdf' in (r.headers.get('Content-Type') or ''):
        import subprocess, tempfile
        with tempfile.NamedTemporaryFile(suffix='.pdf') as tf_:
            tf_.write(data); tf_.flush()
            txt = subprocess.run(['pdftotext', '-layout', tf_.name, '-'], capture_output=True, text=True, timeout=120).stdout
        return r.geturl(), '<pre>' + html.escape(txt) + '</pre>'
    h = data.decode('utf-8', 'ignore')
    m = (re.search(r'(?is)<meta[^>]+http-equiv=["\']?refresh["\']?[^>]+content=["\'][^>]*?url=\s*[\'"]?([^"\'>\s]+)', h)
         or re.search(r'(?is)(?:window\.)?location(?:\.href)?\s*=\s*["\']([^"\']+)["\']', h) or re.search(r'(?is)location\.replace\(\s*["\']([^"\']+)', h))
    if m and hops < 2 and len(h) < 5000:  # a redirect page: follow it once more
        time.sleep(1); return get(urllib.parse.urljoin(r.geturl(), html.unescape(m.group(1).strip())), hops + 1)
    return r.geturl(), h
def text(h):
    h = re.sub(r'(?is)<(script|style|noscript|svg|header|footer|nav)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|/dt|/dd|/th|/td|h\d[^>]*)>', '\n', h)
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))))
def add(tf, name, src, body):
    b = f'# source: {src}\n# fetched: {time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}\n{body}'.encode()
    ti = tarfile.TarInfo(name); ti.size = len(b); tf.addfile(ti, io.BytesIO(b))
tf = tarfile.open(out, 'w:gz'); n = m = 0
for u in [l.strip() for l in open(lst) if l.strip()]:
    pu = urllib.parse.urlparse(u); slug = re.sub(r'[^a-z0-9-]+', '-', (pu.path + ('-' + pu.query if pu.query else '')).lower()).strip('-')[:110]
    try: final, h = get(u)
    except Exception as e: print('fail', u, e); time.sleep(1); continue
    add(tf, f'{slug}.txt', u, text(h)); n += 1; time.sleep(1)
    links = []
    for href, a in re.findall(r'(?is)<a\b[^>]*href="([^"#]+)"[^>]*>(.*?)</a>', h):
        a = re.sub(r'<[^>]+>|\s+', ' ', html.unescape(a)).strip()
        if re.search(arx, a, re.I):
            v = urllib.parse.urljoin(final, html.unescape(href))
            if v.startswith('https://') and v != final and v not in links and (not HREF or re.search(HREF, v)): links.append(v)
    for i, v in enumerate(links[:MAXL]):
        try: f2, h2 = get(v); add(tf, f'{slug}--link{i}.txt', f2, f'# linked-from: {u}\n# anchor-target: {v}\n' + text(h2)); m += 1
        except Exception as e: print('link fail', v, e)
        time.sleep(1)
tf.close(); print('pages', n, 'linked pages', m)
