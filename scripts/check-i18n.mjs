// Checks that every language file has every key from en.json, with the same {{placeholders}},
// and that every translation key used in the code exists. Run: npm run test:i18n
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../src/locales/', import.meta.url);
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const PLURAL = /_(zero|one|two|few|many|other)$/;
const en = Object.fromEntries(flat(JSON.parse(readFileSync(new URL('en.json', dir)))));
const vars = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');
let problems = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json')) {
  const loc = Object.fromEntries(flat(JSON.parse(readFileSync(new URL(file, dir)))));
  for (const [k, v] of Object.entries(en)) {
    if (PLURAL.test(k)) continue;
    if (!(k in loc)) { console.log(`${file}: missing ${k}`); problems++; continue; }
    if (vars(v) !== vars(loc[k]) && !(vars(v) === 'count' && vars(loc[k]) === '')) { console.log(`${file}: placeholder mismatch in ${k}`); problems++; }
    if (`${k}_other` in en && !(`${k}_other` in loc)) { console.log(`${file}: missing plural ${k}_other`); problems++; }
  }
  for (const k of Object.keys(loc)) if (!(k.replace(PLURAL, '') in en) && !(k in en)) { console.log(`${file}: extra key ${k}`); problems++; }
}
// keys used in code
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.tsx?$/.test(e.name) ? [new URL(e.name, d)] : []));
for (const f of walk(new URL('../src/', import.meta.url))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)) {
    if (!(m[1] in en) && !(`${m[1]}_other` in en)) { console.log(`${f.pathname.split('/src/')[1]}: unknown key ${m[1]}`); problems++; }
  }
  for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z0-9_.]+)\.\$\{/g)) {
    if (!Object.keys(en).some((k) => k.startsWith(m[1] + '.'))) { console.log(`${f.pathname}: unknown key prefix ${m[1]}`); problems++; }
  }
}
console.log(problems ? `${problems} problem(s)` : 'All translation files are complete.');
process.exit(problems ? 1 : 0);
