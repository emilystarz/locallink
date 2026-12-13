# LocalLink

**Discover what's around you. Connect with what matters. Create what's missing.**

LocalLink is a free, international platform connecting people with local resources, opportunities, organizations and communities, and helping them recognize unmet needs and create meaningful change. People cannot access resources they do not know exist.

🌍 **Live site:** https://emilystarz.github.io/locallink/
🛠️ **Set it up:** see **[SETUP.md](SETUP.md)** (step by step, beginner friendly)

---

## Features

| Area | What it does |
|---|---|
| **Explore** (home) | Worldwide Leaflet/OpenStreetMap map with clustering, search by country / city / neighborhood / postal code, per-category toggles, independent **AI Found** and **People Sent** toggles, results for the visible map area sorted by distance, detail panels, opt-in "use my location" (never stored). Mobile bottom sheet. |
| **Discover** | Directory of 24 opportunity types with combinable filters built from the data: type, subject (34-subject taxonomy), age range or "no published age", grade, education level, country / region / city, "open to applicants from…", worldwide eligibility, format, pay vs costs vs fees, application status (open, closing soon, rolling, upcoming, closed), time commitment, hours, source and verification. Filters live in the URL so searches can be shared. |
| **Remote** | A separate page for remote opportunities with the same filters. Remote listings are not placed on the map; in-person and hybrid ones are. |
| **Community** | Organizations with services, how to get involved, public contacts, a mini map and every linked opportunity grouped into events, volunteering and other resources. |
| **What's missing?** | People post missing resources, unmet needs, initiative ideas and neighborhood ideas on a map (locations rounded to ~100 m), add "Me too" support and suggestions, and see listed resources within 50 km. Never claims something doesn't exist; it says "No resources currently listed…". |
| **Contribute** | Real submissions for all 10 categories, organizations and community needs, saved to Supabase and shown immediately with the **People Sent** label. Location search + click-to-place map, international addresses, currencies and phone formats, owner editing. |
| **Reviews** | GitHub sign-in; one review per account per listing (enforced by a database `UNIQUE` constraint); edit, delete, report. Labelled "Community review" and never change verification status. |
| **Verification labels** | Verified · People Sent · Unverified · Needs Review, with source links, last checked date, review counts and a public verification history. Verified can only be set by a moderator *with an evidence link*. |
| **Spam & safety** | All enforced inside the database: rate limits (5/hour, 20/day), duplicate detection (title + place, or normalized URL), URL validation, high-confidence spam patterns, rejection of private emails/phone numbers in text, reports, cautious auto-safeguards, and 30-day suspensions (never permanent, never from a single report). |
| **Monthly upkeep** | A scheduled GitHub Action re-checks AI Found sources (robots.txt-aware), records last-checked dates, marks expired deadlines and flags stale listings, never deleting anything. New opportunities come from a **manual research session with Claude** (see `research/MONTHLY_UPDATE.md`), imported through a dry-run-first workflow with duplicate detection. |
| **Languages** | English, Español, Français, Português, العربية (full right-to-left layout), हिन्दी. Translation files in `src/locales/`; user content is kept in its original language and marked as such. |
| **Moderation** | A small admin page for reports, hiding/unhiding, verification with evidence, corrections and suspensions. |

## How it's built

- **Frontend:** React + Vite + TypeScript, plain CSS (logical properties for RTL), `HashRouter` so every page works on GitHub Pages, including refreshes and shared links.
- **Data & auth:** Supabase Free (PostgreSQL + Row Level Security + GitHub OAuth). Only the public anon/publishable key is in the site; the service-role key is used only by the monthly GitHub Action.
- **Map:** Leaflet + `leaflet.markercluster`, OpenStreetMap tiles (replaceable via `VITE_TILE_URL`), Nominatim geocoding (search on demand only, ≤1 request/second, attributed).
- **Hosting:** GitHub Pages via `.github/workflows/deploy.yml`.
- **Resilience:** if the database isn't configured or can't be reached, the site falls back to the bundled, researched starter listings and says so.

```
src/
  pages/          Explore, Discover, Community, OrganizationPage, ResourcePage, Missing, NeedPage, Contribute, Admin, About
  components/     MapView, ResourceDetail, ResourceCard, Reviews, Dialogs (report/correction), LocationPicker, NeedForm, Header
  lib/            store (data + auth), supabase client, geocoding, formatting, error messages, types
  locales/        en, es, fr, pt, ar, hi
  data/           seed.json (researched listings) → offline.json (generated)
supabase/migrations/
  001_schema.sql  tables, triggers, RLS policies, admin functions
  002_seed.sql    starter listings (generated from seed.json)
scripts/
  test-db.mjs           security/behaviour tests (incl. a trial import of every research batch) run against real PostgreSQL (PGlite)
  check-i18n.mjs        translation completeness check
  build-seed-sql.mjs    regenerates the seed SQL + offline data
  monthly-update.mjs    the monthly job
  validate-batch.mjs    checks a research batch offline
  import-batch.mjs      imports a batch (dry run by default; used by the Import workflow)
  research-lib.mjs      shared validation, duplicate detection and row mapping
research/
  MONTHLY_UPDATE.md     exactly what to ask Claude each month, and the batch format
  coverage.json         resumable research log: queries, countries, counts, gaps, leads
  batches/              research batches (one JSON file per session)
automation/sources.json optional public feeds (empty)
```

## Development

```bash
npm install
cp .env.example .env.local   # optional: add your Supabase URL + anon key
npm run dev                  # http://localhost:5173
npm run test:db              # database rule tests
npm run test:i18n            # translation check
npm run build
```

## Honest limitations

- **No automatic worldwide web search.** No paid search API is used. New listings come from manual research sessions with Claude, saved as batch files and imported only when you run the import. The database does not contain every opportunity in the world, and coverage is uneven by country and language; `research/coverage.json` records what has and hasn't been searched.
- **No machine translation of listings.** Interface text is translated; listings appear in the language they were written in, with a note.
- **Starter listings are "Unverified".** They were researched from official/public sources (linked on each listing), but they are not marked Verified until a moderator checks them and records evidence. Details that could not be confirmed are left as "Not provided".
- **Free-plan limits apply:** Supabase may pause after ~7 days of inactivity (a keep-alive workflow prevents this), and the public OpenStreetMap tile server is meant for light use.
- **Data loading:** the site loads all public listings at once, which is fast up to several thousand listings. Beyond that, switching to server-side search would be the next step.

## Map & data credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Geocoding by [Nominatim](https://nominatim.org/). Starter listings link to their original sources.
