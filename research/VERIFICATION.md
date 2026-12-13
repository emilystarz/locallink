# LocalLink verification standard

Every record carries a checklist (`evidence.checklist`, batch format 3). Each check records **what kind of
evidence** supports it, not just whether someone looked. The importer stores the checklist in
`verification_evidence` together with the source URL, the dataset version and the date checked.

## Evidence values

| Value | Meaning |
|---|---|
| `confirmed` | **Record-specific** evidence: the provider's or operator's own page or document for *this* record states it. The URL and date are recorded. |
| `source_reported` | A field of an official dataset states it for this record (dataset name, version/date recorded). Not independently confirmed. |
| `not_published` | The provider's own source was checked and does not say. Shown as "Not specified by provider". A directory that omits a detail is not enough. |
| `not_applicable` | The check does not apply (e.g. opening hours for an online-only programme). |
| `unknown` | Not checked, nothing found, only secondary sources, or the field is missing. Shown as "Unknown". (Older batches used `unconfirmed`; it means the same.) |

A missing field is never a fact: unknown cost is **not** "free", missing hours are **not** "open 24/7", a
wheelchair-accessible flag does **not** establish every accessibility feature, and a dataset row saying
"in service" does **not** prove the facility works today.

## Facilities: two evidence levels

Facility checklists (`restroom`, `drinking_water`, `public_place`, `computer_access`) are split:

**A. Source-verified existence** — `exists`, `exact_location`, `operator`, `public_access` (and `services`
for computer centres). Each must be `confirmed`, or `source_reported` by the **operator's or responsible
authority's own dataset** (`evidence.operator_dataset: true`, e.g. the City of Toronto publishing Toronto
Public Library branches, the Ville de Paris publishing its own toilets). A third-party aggregator never
satisfies this.

**B. Detail-verified information** — `status` (current operation), `hours`, `accessibility`, `cost`,
`services`, `access_restrictions`, `seasonal`, `contact`. Each is shown with its own evidence level.

**Counting rule for facilities.** A facility is **Verified** and counts toward the 25,000 goal only if
part A is met **and** `status` is `confirmed` from a record-specific source no older than 12 months. The
source must say something positive about current operation, such as current opening hours on the operator's
page for that facility, or the facility listed in the operator's current directory. The absence of a closure
notice is not enough (see "Evidence quality"). A dataset field alone never confirms status. Other detail checks never block counting, but the listing shows
each one honestly ("Hours: from the City of Toronto's branch data, 2026-12", "Cost: unknown").

Records that meet A but not the status check are imported, when approved, as **Unverified** with the
internal label *"existence verified from official data"*; they appear on the map but do not count.

## Other listing types

For `helpline`, `service`, `scholarship`, `grant`, `program` and `organization`, every **core** check must be
`confirmed` and every **detail** check `confirmed`, `not_published` or `not_applicable`.

| Type | Used for | Core | Detail |
|---|---|---|---|
| `restroom` | public toilets, showers | existence (A) + status | hours, accessibility, cost, access_restrictions, seasonal, contact |
| `drinking_water` | fountains, refill points (optional layer only) | existence (A) + status | hours, seasonal |
| `public_place` | libraries, community centres, gardens, makerspaces, parks… | existence (A) + status | hours, accessibility, cost, services, access_restrictions, contact |
| `computer_access` | public computer / Wi-Fi centres | existence (A, incl. services) + status | hours, accessibility, cost, access_restrictions, contact |
| `helpline` | phone, text or chat services | operator, access_channel, coverage, status | hours, cost, audience, languages |
| `service` | legal aid, benefits help, food banks, clinics, tax help… | operator, service_offered, coverage, access_route, status | eligibility, cost, hours, documents, appointment, languages |
| `scholarship` | scholarships, bursaries, financial aid | provider, eligibility, funding, application_route, official_link, status_or_cycle | deadline, documents, education_level, nationality_residency, selection_criteria |
| `grant` | grants for individuals or organisations | provider, applicant_type, eligibility, funding, application_route, status_or_cycle | deadline, documents |
| `program` | research, internships, competitions, courses, residencies… | provider, eligibility, format_location, application_route, status_or_cycle | dates_deadline, cost_compensation, documents, age_education |
| `organization` | community organisations with a public offering | exists, public_offering, participation_route, coverage, status | membership, contact |

## Labels shown to people

The overall status stays **Verified / Unverified / Needs review / Expired or closed / Availability unknown**.
Under it, the listing shows the evidence for each check that applies, for example:

- Existence and location — *from the operator's official data (dataset, date)* or *confirmed on the operator's page (date)*
- Public access — confirmed / from official data / unknown
- Operating status — confirmed on (date) / reported in official data (date) / unknown
- Hours, accessibility, cost, services — confirmed / from official data / not specified by provider / unknown

## What each check means

- **exists / provider / operator** — the official source names who runs it, and that body exists.
- **exact_location** — coordinates or an address from the operator's own data or page; a city-level pin is never exact.
- **public_access** — who can use it, including any restriction (customers only, members, residents, age, library card).
- **status / status_or_cycle** — currently operating (facilities: record-specific evidence ≤ 12 months), or the next cycle is known.
- **access_restrictions** — what someone needs to use it (library card, membership, key, age), as stated by the operator.
- **hours, cost, accessibility, services, contact, seasonal** — as stated for this record; the source decides the evidence value.
- **documents** — what applicants must prepare and when; `not_published` shows "Not specified by provider".

## Evidence quality (corrected 2026-12-13)

**Order of preference** for any claim:

1. The operator's or provider's own page for this specific facility or opportunity.
2. The operator's official current directory or list.
3. A current official notice, such as a closure, renovation or call for applications.
4. Other credible evidence, such as an official dataset or a government page about the programme. These are
   recorded, but they never confirm current operation on their own.

**What each claim records** (`evidence.sources[]` in batch format 3):
- the source URL;
- the publisher;
- the date accessed;
- the date published or last updated (or "not stated");
- the exact claim it supports;
- the evidence level;
- any contradiction found.

**Rules.**
- **Repeat checks are not independent.** Two checks of the same page on the same day, or by the same
  automated run, are one piece of evidence. Agreement between repeat runs shows the check is stable, nothing
  more.
- **A 403, timeout or "fetch failed" is not evidence.** It does not show the facility is closed, and it does
  not show it is open. The record stays where it was, usually Unverified.
- **A missing or moved page is not proof of closure.** It is a reason to look again: the operator's directory,
  a renamed page, or a notice.
- **No closure notice is not proof of operation.** Status needs positive, current evidence.
- **Official datasets support existence and location, not current operation.**
- **There is no universal two-source rule.** One record-specific operator page can confirm a claim. Several
  secondary sources together still cannot.
- **Conflicting evidence means Needs review.** Examples: one run finds a closure notice and another does not;
  two official pages disagree on who is eligible. Record both sources and the contradiction. Do not pick the
  convenient one.
- **Unconfirmed means Unverified.** Do not upgrade a record to complete a pilot or batch.

## Record-specific page checks

`scripts/check-pages.mjs` (run by the "Check operator pages" workflow) fetches each candidate's own operator
page, respecting robots.txt and a 2-second delay per host, and records: HTTP status, final URL, whether the
facility name and the address or postal code appear, and whether closure words appear. A page check can
confirm `exists` (the operator's page names this facility), `exact_location` (address match) and `operator`
(operator's domain). It proposes `status` only when the page shows current operating information, such as
hours, and no closure, renovation or relocation notice. A person reviews that proposal before it counts. It
never confirms hours, cost or accessibility unless those are matched explicitly. Failed fetches (403, timeout)
are recorded as "not checked", never as closed or open.

## Sources that never verify on their own

Search snippets, AI summaries, third-party directories and aggregators, news articles, and pages that mention a
service in passing. They can find candidates; verification follows the lead back to the provider.

## Licences

Every record carries `source_key` (an entry in `research/sources/registry.json`), the licence and the required
attribution. Sources whose approval is not `approved` or `approved_with_conditions` are never imported.
See `research/sources/ODBL-PARIS.md` and `research/sources/AU-TOILET-MAP.md`.
