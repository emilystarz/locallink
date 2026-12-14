"""Stages the Erasmus Mundus Joint Masters catalogue (EACEA, CC BY 4.0) and the public pages of each master's own
website (home page plus links whose text mentions admission, application, apply, scholarship, deadline, fees), as text,
for per-programme verification. Read-only; robots.txt respected; ~1 request/second.
Output: a tar.gz with catalogue.json and one <project>.txt per programme."""
import html, io, json, re, sys, tarfile, time, urllib.parse, urllib.request, urllib.robotparser
out = sys.argv[1]
UA = 'LocalLink research (github.com/emilystarz/locallink)'
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en'})
    r = urllib.request.urlopen(req, timeout=40); return r.geturl(), r.read().decode('utf-8', 'ignore')
def text(h):
    h = re.sub(r'(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|h\d[^>]*)>', '\n', h)
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))))
robots = {}
def ok(url):
    host = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(url))
    if host not in robots:
        rp = urllib.robotparser.RobotFileParser(host + '/robots.txt')
        try: rp.read()
        except Exception: rp = None
        robots[host] = rp
    rp = robots[host]
    return rp is None or rp.can_fetch(UA, url)
progs = []
for p in range(0, 20):
    try: _, h = get(f'https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en?page={p}')
    except Exception as e: print('catalogue page fail', p, e); break
    main = h[h.find('<main'):] if '<main' in h else h
    anchors = re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', main, re.S)
    found = 0
    for i in range(len(anchors) - 1):
        href, label = anchors[i]; nxt = anchors[i + 1][0]
        m = re.search(r'projects/search/details/(\d+)', nxt)
        if m and not re.search(r'eacea\.ec\.europa|erasmus-plus\.ec\.europa', href) and href.startswith('http'):
            progs.append({'name': text(label).strip(), 'site': html.unescape(href), 'project': m.group(1)}); found += 1
    if not found: break
    time.sleep(1)
seen = set(); progs = [x for x in progs if not (x['project'] in seen or seen.add(x['project']))]
print('catalogue programmes:', len(progs))
tf = tarfile.open(out, 'w:gz')
def add(name, s):
    b = s.encode(); ti = tarfile.TarInfo(name); ti.size = len(b); tf.addfile(ti, io.BytesIO(b))
add('catalogue.json', json.dumps(progs, ensure_ascii=False, indent=1))
KEY = re.compile(r'admission|apply|application|scholarship|deadline|fee|candidat|how-to|entry|calendar|dates|faq|requirements|eligib|grant|funding|prospective', re.I)
for x in progs:
    parts = []
    try:
        if not ok(x['site']): parts.append('# robots disallow home'); raise Exception('robots')
        final, h = get(x['site']); parts.append(f'## PAGE {final}\n' + text(h)[:20000])
        links = []
        for href, label in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', h, re.S):
            u = urllib.parse.urljoin(final, html.unescape(href))
            if urllib.parse.urlparse(u).netloc == urllib.parse.urlparse(final).netloc and (KEY.search(text(label)) or KEY.search(href)) and u not in links and u != final:
                links.append(u)
        for u in links[:12]:
            time.sleep(1)
            if not ok(u): continue
            try: f2, h2 = get(u); parts.append(f'## PAGE {f2}\n' + text(h2)[:20000])
            except Exception as e: parts.append(f'## FAIL {u} {e}')
    except Exception as e:
        parts.append(f'## FAIL {x["site"]} {e}')
    add(f"{x['project']}.txt", f"# name: {x['name']}\n# site: {x['site']}\n# project: {x['project']}\n" + '\n'.join(parts))
    time.sleep(1)
tf.close(); print('done')
