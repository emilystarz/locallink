# Monthly automation

`scripts/monthly-update.mjs` runs on the 1st of every month via `.github/workflows/monthly-update.yml`.
You can also run it any time from **GitHub → Actions → Monthly update → Run workflow**.

## What it does
1. Re-checks the source link of every **AI Found** listing and organization (respects `robots.txt`, about one request per second).
2. Records the **last checked** date for links that respond.
3. Counts a failure only when a page is clearly gone (404/410 or the domain no longer exists). After **3 failed months in a row** the listing becomes **Needs Review**. Nothing is ever deleted.
4. Marks listings whose deadline has passed as expired, and flags AI Found listings whose deadline passed over 30 days ago as Needs Review. It never invents or moves deadlines.
5. Adds new listings from the public feeds in `sources.json` (labelled AI Found + Unverified).
6. Counts possible duplicates and writes a summary to the `update_runs` table (shown on the About page).

## Adding a discovery feed
Add an entry to `feeds` in `sources.json`:

```json
{
  "url": "https://example.org/opportunities.rss",
  "category": "volunteering",
  "country_code": "GB",
  "city": "London",
  "lat": 51.5072,
  "lng": -0.1276,
  "mode": "in_person",
  "language": "en",
  "max_items": 20
}
```

`category` must be one of: internship, research, volunteering, scholarship, competition, education_program, tutoring, community_resource, support_service, event.

## What is limited and why
- There is **no free, unlimited web-search API** (Google's is paid/limited) and **no free AI API**, so LocalLink does not "search the whole web" automatically. Discovery only covers feeds you list here.
- Feeds rarely include eligibility, cost or deadlines, so discovered items show those as "Not provided" and link to the source.
- GitHub pauses scheduled workflows in repositories with no activity for 60 days. If that happens, re-enable it under **Actions**.
