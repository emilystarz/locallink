"""Extracts candidate facts from staged Erasmus Mundus programme pages (for review and record building)."""
import json, re, sys, glob, os, datetime
d = sys.argv[1]; today = datetime.date.today()
MON = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec'
DATE = re.compile(rf'(\d{{1,2}})(?:st|nd|rd|th)?\s+({MON})\.?,?\s+(20\d\d)|({MON})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(20\d\d)|(\d{{1,2}})[./](\d{{1,2}})[./](20\d\d)', re.I)
MN = {m[:3].lower(): i for i, m in enumerate(['January','February','March','April','May','June','July','August','September','October','November','December'], 1)}
def parse(m):
    try:
        if m.group(1): return datetime.date(int(m.group(3)), MN[m.group(2)[:3].lower()], int(m.group(1)))
        if m.group(4): return datetime.date(int(m.group(6)), MN[m.group(4)[:3].lower()], int(m.group(5)))
        return datetime.date(int(m.group(9)), int(m.group(8)), int(m.group(7)))
    except Exception: return None
cat = {c['project']: c for c in json.load(open(os.path.join(d, 'catalogue.json')))}
out = []
for f in sorted(glob.glob(os.path.join(d, '*.txt'))):
    t = open(f).read(); pid = os.path.basename(f)[:-4]
    lines = [l.strip() for l in t.split('\n') if l.strip()]
    pages = re.findall(r'## PAGE (\S+)', t)
    key = []
    for i, l in enumerate(lines):
        if re.search(r'deadline|application (period|window|round)|applications? (open|close|from|until)|apply (by|before|until)|call for applications|intake|scholarship', l, re.I) and len(l) < 400:
            ctx = ' '.join(lines[i:i + 3])[:400]
            ds = [parse(m) for m in DATE.finditer(ctx)]; ds = [x for x in ds if x]
            if ds: key.append({'text': ctx, 'dates': [x.isoformat() for x in ds]})
    docs = sorted({w for w in re.findall(r'(curriculum vitae|\bCV\b|transcripts?|motivation letter|letters? of (?:motivation|recommendation|reference)|recommendation letters?|passport|English (?:language )?(?:proficiency|test|certificate)|IELTS|TOEFL|diploma|bachelor\S* degree)', t, re.I)}, key=str.lower)
    sch = bool(re.search(r'Erasmus Mundus scholarship|EM scholarship|EMJM scholarship|scholarships? (are|is) available|full scholarships?', t, re.I))
    out.append({'project': pid, 'name': cat.get(pid, {}).get('name'), 'site': cat.get(pid, {}).get('site'), 'pages': pages, 'failed': t.count('## FAIL'),
                'scholarship_mentioned': sch, 'date_lines': key[:12], 'documents_found': docs})
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
print(len(out), 'programmes;', sum(1 for o in out if o['date_lines']), 'with dated application lines;', sum(o['scholarship_mentioned'] for o in out), 'mention scholarships')
