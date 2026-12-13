"""For staged Grants.gov records (other than NIH Guide and NSF, which are read from their own announcements), downloads
the full announcement (NOFO/FOA) attached to each opportunity on simpler.grants.gov and stores it as text.
US federal public-domain documents. Read-only; robots.txt respected; ~1 request/second.
Usage: python3 fetch-grantsgov-nofos.py <grantsgov.json> <out.tar.gz>"""
import html, io, json, re, subprocess, sys, tarfile, time, urllib.parse, urllib.request, urllib.robotparser, datetime
src, out = sys.argv[1:3]
UA = 'LocalLink research (github.com/emilystarz/locallink)'
today = datetime.date.today().isoformat()
rp = urllib.robotparser.RobotFileParser('https://simpler.grants.gov/robots.txt')
try: rp.read()
except Exception: pass
def get(url):
    r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=90); return r.read()
tf = tarfile.open(out, 'w:gz'); n = skip = fail = 0
for r in json.load(open(src))['listings']:
    org = r['organization']['name']; url = r.get('website_url') or ''
    if 'Institutes of Health' in org or 'nsf.gov' in url or 'Science Foundation' in org: continue
    if r.get('deadline') and r['deadline'] < today: continue
    gid = r['key'].replace('grantsgov-', '')
    page = f'https://simpler.grants.gov/opportunity/{gid}'
    if not rp.can_fetch(UA, page): skip += 1; continue
    try:
        h = get(page).decode('utf-8', 'ignore')
        links = [html.unescape(u) for u in re.findall(r'href="(https://files\.simpler\.grants\.gov/[^"]+)"', h)]
        # prefer the announcement itself
        pick = [u for u in links if re.search(r'foa|nofo|announcement|baa|aps|solicitation|rfa|program_statement|notice', u, re.I) and re.search(r'\.(pdf|docx?)$', u, re.I)]
        pick = pick or [u for u in links if re.search(r'\.pdf$', u, re.I) and not re.search(r'SF-?424|SF-?LLL|budget|template|form', u, re.I)]
        if not pick: skip += 1; continue
        time.sleep(1)
        data = get(pick[0]); tmp = '/tmp/nofo.bin'; open(tmp, 'wb').write(data)
        if data[:4] == b'%PDF': txt = subprocess.run(['pdftotext', '-layout', tmp, '-'], capture_output=True, text=True).stdout
        elif data[:2] == b'PK':
            import zipfile; x = zipfile.ZipFile(tmp).read('word/document.xml').decode(); txt = html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'</w:p>', '\n', x)))
        else: skip += 1; continue
        b = f'# source: {pick[0]}\n# page: {page}\n# record: {r["key"]}\n{txt}'.encode()
        ti = tarfile.TarInfo(r['key'] + '.txt'); ti.size = len(b); tf.addfile(ti, io.BytesIO(b)); n += 1
    except Exception as e:
        fail += 1; print('fail', gid, e)
    time.sleep(1)
tf.close(); print(f'NOFOs fetched: {n}; skipped (no announcement file): {skip}; failed: {fail}')
