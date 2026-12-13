// Prints the shape of public API responses so harvesters can be written against real fields. Read-only.
const show = (label, o, depth = 0) => {
  const pad = '  '.repeat(depth);
  if (Array.isArray(o)) { console.log(`${pad}${label}: array(${o.length})`); if (o.length && depth < 4) show('[0]', o[0], depth + 1); return; }
  if (o && typeof o === 'object') { console.log(`${pad}${label}: {`); for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object' && depth < 4) show(k, v, depth + 1); else console.log(`${pad}  ${k}: ${JSON.stringify(v)?.slice(0, 160)}`); } console.log(`${pad}}`); return; }
  console.log(`${pad}${label}: ${JSON.stringify(o)?.slice(0, 160)}`);
};
const post = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const which = process.argv[2];
if (which === 'grantsgov') {
  const s = await post('https://api.grants.gov/v1/api/search2', { oppStatuses: 'posted', rows: 3 });
  show('search2', s);
  const id = s.data?.oppHits?.[0]?.id;
  if (id) show('fetchOpportunity', await post('https://api.grants.gov/v1/api/fetchOpportunity', { opportunityId: Number(id) }));
}
if (which === 'sedia') {
  const q = new URLSearchParams({ apiKey: 'SEDIA', text: '***', pageSize: '3', pageNumber: '1' });
  const form = new FormData();
  form.append('query', new Blob([JSON.stringify({ bool: { must: [{ terms: { type: ['1', '2', '8'] } }, { terms: { status: ['31094501', '31094502'] } }] } })], { type: 'application/json' }));
  form.append('languages', new Blob([JSON.stringify(['en'])], { type: 'application/json' }));
  const r = await fetch(`https://api.tech.ec.europa.eu/search-api/prod/rest/search?${q}`, { method: 'POST', body: form });
  show('sedia', await r.json());
}
if (which === 'ukgrants') {
  const r = await fetch('https://www.find-government-grants.service.gov.uk/grants?page=1', { headers: { 'User-Agent': 'LocalLinkResearch/1.0' } });
  console.log(r.status, (await r.text()).slice(0, 1500));
  const rb = await fetch('https://www.find-government-grants.service.gov.uk/robots.txt'); console.log(await rb.text());
}
if (which === 'erasmus') {
  for (const u of ['https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en', 'https://www.eacea.ec.europa.eu/robots.txt']) {
    const r = await fetch(u, { headers: { 'User-Agent': 'LocalLinkResearch/1.0' } }); const t = await r.text();
    console.log(u, r.status, t.length); console.log(t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 2500));
  }
}
if (which === 'toronto-dataset') {
  // the resource the harvester actually uses (EPSG:4326 GeoJSON)
  const u = 'https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/f5aa9b07-da35-45e6-b31f-d6790eb9bd9b/resource/5f4950b4-c727-4e54-8d0d-972e198268d6/download/tpl-branch-general-information-4326.geojson';
  const r = await fetch(u); console.log('last-modified', r.headers.get('last-modified'));
  const j = await r.json();
  for (const f of j.features) { const p = f.properties; if (/^(ACD|AH|AN|EB|AB|AG|AD|BC|BR|DA|GHP|JS)$/.test(p.BranchCode)) console.log(p.BranchCode, '|', p.BranchName, '|', p.Hours, '|', p.PublicWashroom); }
}
if (which === 'sedia-topic') {
  const q = new URLSearchParams({ apiKey: 'SEDIA', text: '***', pageSize: '5', pageNumber: '1' });
  const form = new FormData();
  form.append('query', new Blob([JSON.stringify({ bool: { must: [{ terms: { type: ['1', '2', '8'] } }, { terms: { status: ['31094501', '31094502'] } }] } })], { type: 'application/json' }));
  form.append('languages', new Blob([JSON.stringify(['en'])], { type: 'application/json' }));
  const res = await (await fetch(`https://api.tech.ec.europa.eu/search-api/prod/rest/search?${q}`, { method: 'POST', body: form })).json();
  for (const r of res.results.slice(0, 5)) { const m = r.metadata; console.log(JSON.stringify({ type: m.type, status: m.status, identifier: m.identifier, callTitle: m.callTitle, deadline: m.deadlineDate, budget: m.budget?.[0]?.slice?.(0, 300), programme: m.frameworkProgramme, url: r.url, furtherInformation: m.furtherInformation?.[0]?.slice?.(0, 200), beneficiaryAdministration: m.beneficiaryAdministration, desc: m.description?.[0]?.slice?.(0, 300) })); }
  const id = res.results.find((r) => r.metadata.type?.[0] === '1')?.metadata.identifier?.[0];
  console.log('topic id', id);
  if (id) { const t = await fetch(`https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/${id.toLowerCase()}.json`); console.log('topicDetails', t.status); if (t.ok) show('topic', await t.json()); }
}
