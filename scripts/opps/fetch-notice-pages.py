"""Fetches the full announcement pages linked from staged Grants.gov records (NIH Guide notices, NSF pages) and stores
their text in a tarball for per-notice verification. US federal public-domain pages. Read-only; respects robots.txt;
1 request/second per host."""
import json, os, re, sys, tarfile, time, html, urllib.request, urllib.robotparser, io
src, out, pattern = sys.argv[1], sys.argv[2], sys.argv[3]
UA = 'LocalLink research (github.com/emilystarz/locallink)'
robots = {}
def allowed(url):
    host = re.match(r'https?://[^/]+', url).group(0)
    if host not in robots:
        rp = urllib.robotparser.RobotFileParser(host + '/robots.txt')
        try:
            req = urllib.request.Request(host + '/robots.txt', headers={'User-Agent': UA})
            rp.parse(urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'ignore').splitlines())
        except Exception as e:
            # Some federal sites refuse robots.txt to datacentre clients (403). Use a copy of the site's robots.txt read
            # in a normal browser, stored in research/sources/robots/<host>.txt, so the site's own rules still apply.
            local = os.path.join('research/sources/robots', re.sub(r'^https?://', '', host) + '.txt')
            if os.path.exists(local): rp.parse(open(local).read().splitlines()); print('robots.txt from stored copy', host, e)
            else: rp = None; print('robots.txt unavailable, skipping host', host, e); robots[host] = 'skip'; return False
        robots[host] = rp
    if robots[host] == 'skip': return False
    return robots[host] is None or robots[host].can_fetch(UA, url)
def text(h):
    h = re.sub(r'(?is)<(script|style|nav|header|footer)[^>]*>.*?</\1>', ' ', h)
    h = re.sub(r'(?i)<(br|/p|/div|/h\d|/li|/tr|h\d[^>]*)>', '\n', h)
    h = re.sub(r'(?i)</t[dh]>', ' | ', h)
    return re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))).replace('\n ', '\n')
recs = json.load(open(src))['listings']
tf = tarfile.open(out, 'w:gz'); n = fail = 0
for r in recs:
    url = (r.get('website_url') or '').replace('http://', 'https://')
    if pattern == 'nih-fon':
        # NIH notices whose Grants.gov record links only to Grants.gov: derive the NIH Guide URL from the FON in the title.
        fm = re.search(r'\b((PA[RS]?|RFA)-[A-Z]{0,2}-?\d{2}-\d{3})\)\s*$', r.get('title', ''))
        if 'Institutes of Health' not in r['organization']['name'] or 'grants.nih.gov' in url or not fm: continue
        url = f"https://grants.nih.gov/grants/guide/{'rfa-files' if fm.group(2) == 'RFA' else 'pa-files'}/{fm.group(1)}.html"
    elif not re.search(pattern, url): continue
    if not allowed(url): print('robots disallow', url); continue
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        resp = urllib.request.urlopen(req, timeout=60)
        body = text(resp.read().decode('utf-8', 'ignore'))
        data = f'# source: {resp.geturl()}\n# record: {r["key"]}\n{body}'.encode()
        info = tarfile.TarInfo(r['key'] + '.txt'); info.size = len(data); tf.addfile(info, io.BytesIO(data)); n += 1
    except Exception as e:
        fail += 1; print('fail', url, e)
    time.sleep(1)
tf.close(); print(f'notice pages fetched: {n}, failed: {fail}')
