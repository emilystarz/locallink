// Writes <out>/tile-counts.json: how many map places fall in each coarse tile (levels 3 and 6) per layer.
// The map uses it for far-out views instead of sending one count request per tile (56 on a world view).
// Uses the public anon key, so it counts exactly what visitors can see. Read-only. Run at deploy and after imports.
import { writeFileSync, mkdirSync } from 'node:fs';
import { KIND } from './research-lib.mjs';
const url = (process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, ''), key = (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const out = process.argv[2] ?? 'public';
if (!url || !key) { console.log('No Supabase settings; tile counts skipped.'); process.exit(0); }
const places = Object.entries(KIND).filter(([, k]) => k === 'place').map(([c]) => c);
const H = { apikey: key, Authorization: `Bearer ${key}` };
const lon2x = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => { const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
async function all(withLayer) {
  const rows = []; const cols = withLayer ? 'id,lat,lng,map_layer' : 'id,lat,lng';
  for (let from = 0; ; from += 1000) {
    const q = `${url}/rest/v1/resources?select=${cols}&category=in.(${places.join(',')})&lat=not.is.null&mode=neq.remote&order=id`;
    const r = await fetch(q, { headers: { ...H, Range: `${from}-${from + 999}` } });
    if (!r.ok) { if (withLayer && from === 0) return null; throw new Error(`HTTP ${r.status}`); }
    const page = await r.json(); rows.push(...page); if (page.length < 1000) break;
  }
  return rows;
}
const rows = (await all(true)) ?? (await all(false));
const counts = {};
for (const r of rows) for (const z of [3, 6]) {
  const k = `${r.map_layer ?? 'main'}/${z}/${lon2x(r.lng, z)}/${lat2y(r.lat, z)}`;
  counts[k] = (counts[k] ?? 0) + 1;
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/tile-counts.json`, JSON.stringify({ generated: new Date().toISOString(), levels: [3, 6], total: rows.length, counts }));
console.log(`tile-counts.json: ${rows.length} places, ${Object.keys(counts).length} tiles`);
