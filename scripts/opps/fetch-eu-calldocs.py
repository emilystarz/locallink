"""Downloads the 'Call document' PDF linked from each non-Horizon EU topic's conditions (staged sedia-conditions.json)
and converts it to text under staging/eu-calldocs/<topic>.txt. Public Commission documents (CC BY 4.0). Read-only;
1 request per second to ec.europa.eu."""
import json, os, re, subprocess, sys, time, urllib.request
src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
done = 0
for t in json.load(open(src))['topics']:
    if t['id'].startswith(('HORIZON', 'EURATOM')): continue
    path = os.path.join(outdir, re.sub(r'[^A-Za-z0-9._-]', '_', t['id']) + '.txt')
    if os.path.exists(path): continue
    cands = [l for l in t.get('links', []) if re.search(r'call[ -]?document|call fiche|call-fiche', l['text'] + ' ' + l['url'], re.I) and l['url'].startswith('http')]
    if not cands: continue
    url = cands[0]['url']
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'LocalLink research (github.com/emilystarz/locallink)'})
        data = urllib.request.urlopen(req, timeout=60).read()
        tmp = '/tmp/cd.bin'; open(tmp, 'wb').write(data)
        if data[:4] == b'%PDF':
            subprocess.run(['pdftotext', '-layout', tmp, path], check=True)
            with open(path) as f: body = f.read()
            with open(path, 'w') as f: f.write(f'# source: {url}\n' + body)
            done += 1
    except Exception as e:
        print('fail', t['id'], url, e)
    time.sleep(1)
print('call documents fetched:', done)
