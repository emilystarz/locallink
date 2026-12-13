// Checks research batch files offline (no database needed):
//   node scripts/validate-batch.mjs research/batches/2026-12-hs-01.json [more files...]
// Also checks for duplicates against the starter listings in src/data/seed.json.
import { readFileSync } from 'node:fs';
import { validateListing, duplicateReason, listingId, KIND } from './research-lib.mjs';

const files = process.argv.slice(2);
if (!files.length) { console.error('Usage: node scripts/validate-batch.mjs <batch.json> [...]'); process.exit(2); }
const seed = JSON.parse(readFileSync(new URL('../src/data/seed.json', import.meta.url)));
const orgName = Object.fromEntries(seed.organizations.map((o) => [o.key, o.name]));
const starters = seed.resources.map((r) => ({ ...r, organization: { name: orgName[r.org] ?? '' } }));

let bad = 0, total = 0;
const keys = new Set();
for (const f of files) {
  const batch = JSON.parse(readFileSync(f, 'utf8'));
  if (!Array.isArray(batch.listings)) { console.error(`${f}: missing "listings" array`); bad++; continue; }
  const counts = {};
  for (const l of batch.listings) {
    total++;
    counts[l.status] = (counts[l.status] ?? 0) + 1;
    const problems = l.status === 'rejected' ? (l.rejection_reason ? [] : ['rejected listings need rejection_reason']) : validateListing(l, { strict: (batch.format ?? 1) >= 2, format: batch.format ?? 1 });
    if (keys.has(l.key)) problems.push('key used twice');
    keys.add(l.key);
    if (l.status !== 'rejected') {
      for (const s of starters) {
        const why = duplicateReason(l, s);
        if (why && listingId(l.key) !== listingId(s.key)) problems.push(`looks like starter listing "${s.key}" (${why}) — reuse key "${s.key}" to update it`);
      }
    }
    if (problems.length) { bad++; console.log(`✗ ${l.key ?? '(no key)'}: ${problems.join('; ')}`); }
  }
  const kinds = batch.listings.reduce((c, l) => ((c[KIND[l.category] ?? '?'] = (c[KIND[l.category] ?? '?'] ?? 0) + 1), c), {});
  console.log(`${f}: ${batch.listings.length} listings`, counts, kinds);
}
console.log(bad ? `\n${bad} of ${total} listings need fixing.` : `\nAll ${total} listings are valid.`);
process.exit(bad ? 1 : 0);
