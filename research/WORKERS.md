# Parallel research workers — protocol

Started 2026-12-14 to raise throughput toward 25,000 qualifying opportunities without lowering standards.
Read `research/VERIFICATION.md`, `research/OPERATING.md` and `research/sources/DECISIONS-2026-12-14.md` first.

## Assignments (each worker owns one queue; no two workers research the same source)

| Worker id | Scope |
|---|---|
| `w-africa` | Africa: national research councils/funds, government scholarship boards, AU/AfDB/regional bodies, African foundations, francophone and lusophone sources |
| `w-latam` | Latin America and the Caribbean (Spanish, Portuguese, French, English): CONACYT/SECIHTI, CNPq/CAPES/state FAPs other than FAPESP, ANID, Minciencias (already staged), ICETEX, AMEXCID, CONICET, Caribbean bodies |
| `w-mena-casia` | Middle East and North Africa (Arabic, Hebrew, Persian, Turkish) and Central Asia: national science funds, government scholarships (e.g. Türkiye Bursları, Study in Saudi), Gulf foundations, Kazakhstan/Uzbekistan programmes |
| `w-east-asia` | Japan, Korea, China, Taiwan, Hong Kong, Mongolia: JSPS/JST/MEXT/JASSO, NRF Korea/NIIED, CSC China, NSTC/MOE Taiwan, HK RGC; local-language sources |
| `w-south-se-asia` | South Asia and Southeast Asia: India (DST, DBT, ICSSR, AICTE, state boards), Pakistan HEC, Bangladesh, Sri Lanka, Nepal; ASEAN, Indonesia, Malaysia, Thailand, Vietnam, Philippines, Singapore |
| `w-global` | Global and multinational: UN agencies (UNESCO, UNDP, UNICEF youth), World Bank/IMF/ADB/IDB programmes, OECD, Commonwealth, Fulbright commissions, global foundations (Gates, Ford, Open Society, Mastercard Foundation, Aga Khan), global competitions, internships, volunteering (UNV) |
| `w-europe` | Europe national and regional (non-English first): DFG, DAAD (if reachable), ANR, NWO, SNSF, FWF, Research Council of Norway, Swedish/Danish/Finnish councils, Spanish BDNS/AEI, Italian MUR, Polish NCN, Czech/Baltic/Balkan agencies; national scholarship programmes for foreigners |
| `w-north-america-oceania` | Canada (NSERC, SSHRC, CIHR, Canada Council, provincial), US non-federal (state arts/humanities councils, large foundations, Fulbright US), Australia (ARC, NHMRC, state), New Zealand, Pacific Islands |
| `w-terms` | Licence and terms checks: Erasmus Mundus consortium websites, the five facts-only sources (UKRI, FAPESP, Wellcome, Royal Society, Minciencias), and every new source workers propose |
| `w-summaries` | Writes LocalLink's own short descriptions and eligibility summaries for `summary_pending` records (from the facts, never pasted) |

## Shared files (merge-safe: each worker writes only its own files)

* `research/queues/<worker>.json` — the worker's source queue: `{"worker", "scope", "updated", "sources": [{"key", "name", "url",
  "family" (government database / research council / scholarship body / international org / university / foundation /
  competition / internship / training), "language", "status": "unexplored | in_progress | searched | not_usable",
  "licence_note", "robots_note", "candidates_seen", "verified", "rejected", "notes"}]}`. Update it as you go.
* `research/opportunities/<worker>-NN.json` — the worker's records (format 3, same schema as existing batches;
  validate with `node scripts/validate-batch.mjs <file>`).
* `research/sources/proposed/<worker>.json` — new sources for the registry, `approval: "pending_review"`. Only the
  coordinator merges into `research/sources/registry.json`. Records from a pending source stay held from import.
* `research/summaries/<source_key>.json` — LocalLink wording keyed by record key (only `w-summaries`).

## Rules every worker follows

1. **Before researching a source:** `python3 scripts/opps/find-dup.py --source <domain>`. If another queue claims it, skip it.
   **Before writing a record:** `python3 scripts/opps/find-dup.py "<title>" "<official url>"`.
2. **Evidence:** a record is Verified only when the official page (or official document) confirms every checklist
   item: provider, who can apply (applicant type and geographic eligibility), what is offered (amount or benefits),
   an application route, an open/upcoming cycle with a future deadline or a documented rolling basis, and what the
   application must include. Otherwise status `unverified` (or `needs_review`) with `verification_note`. Closed or
   past calls are not recorded as open; recurring programmes are counted only when the upcoming cycle is confirmed.
3. **No copying.** Write every description and eligibility text in your own words from the facts (short, plain,
   in the page's language or English). Titles, names, dates, amounts and document names are facts. Never paste page
   paragraphs, images or logos.
4. **Access rules.** Respect robots.txt, rate limits, paywalls and logins. Never bypass a 403/429/challenge; record it and
   move on. No paid APIs or services; never accept terms or create accounts. An inaccessible source proves nothing.
5. **Fetching.** Use WebSearch for discovery. Read official pages with WebFetch when it works, or through the runner:
   `gh api -X POST repos/emilystarz/locallink/actions/workflows/fetch-documents.yml/dispatches -f ref=main
   -f 'inputs[urls]=<worker>-<name>=<https-url> …' -f 'inputs[batch]=<worker>'` then
   `scripts/staging-get.sh docs/<worker>-<name>.txt /tmp/<worker>/<name>.txt` (robots.txt is checked; text is stored
   encrypted). For many pages of one site use `fetch-notices.yml` with `inputs[pattern]=linked|<list file>|<anchor regex>|max=N`
   and a unique `inputs[name]=<worker>-<site>`; then `scripts/staging-get.sh staging/<name>.tar.gz /tmp/x.tgz`.
6. **Counting.** Do not count businesses, information pages, services, closed calls, past events, duplicates,
   announcements without an application route, or one multi-country programme split by country.
7. **Git.** Work in your own clone: `git clone https://github.com/emilystarz/locallink /home/claude/workers/<worker>` and run every command there (the staging decryption key is at `/root/.locallink-keys/`). Commit only your files, then
   `for i in $(seq 1 10); do git pull -q --rebase origin main && git push -q origin main && break; sleep $((RANDOM % 15 + 5)); done`.
   Never run `scripts/opps/audit.py --apply` or `export-verified.py` (the coordinator runs them). Never touch Supabase.
8. **Stop and report** when your top sources are exhausted or after about 3 hours of work, with: sources searched,
   candidates seen, verified/unverified/rejected counts, licensing notes, and the most promising unexplored sources.
