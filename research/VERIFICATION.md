# LocalLink verification checklists

A listing is **Verified** only when an official source (the provider's own site or document, a
government site or directory, or the operator's/government's own open dataset) has been opened and
the checks for its listing type are recorded in `evidence.checklist` (batch format 3), together with
the source URL and the date checked. The importer stores the checklist in `verification_evidence`.

Each check is recorded as one of:

| Value | Meaning |
|---|---|
| `confirmed` | The official source states it, and the listing says the same. |
| `not_published` | The provider's **own** source was checked and does not state it. The listing shows "Not specified by provider". A directory that omits a detail is not enough for this value. |
| `not_applicable` | The check does not apply (e.g. opening hours for an online-only programme). |
| `unconfirmed` | Not yet checked, checked only in a secondary source or search result, or the source is too old (older than 12 months for operating status). |

**Counting rule.** A record counts toward the 25,000 goal only if it is `verified`, it is not expired
or closed, it is on the main map layer (optional-layer records such as drinking fountains never
count), every **core** check is `confirmed`, and every **detail** check is `confirmed`,
`not_published` or `not_applicable`.

## Checklists

| Type | Used for | Core (must be confirmed) | Detail |
|---|---|---|---|
| `restroom` | public toilets, public showers | exists, exact_location, public_access, status | operator, hours, cost, accessibility, seasonal |
| `drinking_water` | fountains, refill points (optional layer) | exists, exact_location, public_access, status | operator, hours, seasonal |
| `public_place` | libraries, community centres, gardens, makerspaces, parks… | exists, operator, exact_location, public_access, status | hours, cost, services, accessibility |
| `computer_access` | public computer / Wi-Fi centres | exists, operator, exact_location, public_access, services, status | hours, cost, accessibility, access_requirements |
| `helpline` | phone, text or chat services without a walk-in site | operator, access_channel, coverage, status | hours, cost, audience, languages |
| `service` | legal aid, benefits help, food banks, clinics, settlement, tax help… | operator, service_offered, coverage, access_route, status | eligibility, cost, hours, documents, appointment, languages |
| `scholarship` | scholarships, bursaries, tuition waivers, financial aid | provider, eligibility, funding, application_route, official_link, status_or_cycle | deadline, documents, education_level, nationality_residency, selection_criteria |
| `grant` | grants for individuals or organisations | provider, applicant_type, eligibility, funding, application_route, status_or_cycle | deadline, documents |
| `program` | research, internships, competitions, courses, fellowships, residencies… | provider, eligibility, format_location, application_route, status_or_cycle | dates_deadline, cost_compensation, documents, age_education |
| `organization` | community organisations with a public offering | exists, public_offering, participation_route, coverage, status | membership, contact |

### What each check means

- **exists / provider / operator** — the official source names who runs it, and that body exists.
- **exact_location** — coordinates come from the operator's own data or an official map; a city-level pin is never "exact".
- **public_access** — anyone can use it (or the restriction is recorded: customers only, members, residents).
- **status / status_or_cycle** — currently operating, or for annual programmes the next cycle is known or the programme is confirmed as recurring; the source is no older than 12 months. A closed application window is **not** a failed status.
- **access_channel / access_route / application_route** — the phone number, web form, address or application portal works and is the official one.
- **coverage** — the country, region or service area actually served (a remote service is not assumed worldwide).
- **funding** — amount and what it covers (tuition, living costs, travel…), or "varies" when the provider says so.
- **documents** — what the provider says applicants must prepare, at which stage (application / after selection / at the visit), and any translation or certification rule. If the provider publishes nothing, `not_published` and the site shows "Not specified by provider".
- **hours, cost, accessibility, languages, audience, eligibility, appointment, seasonal** — as stated by the provider.

## Sources that never verify on their own

Search-result snippets, AI summaries, third-party directories and aggregators, news articles, and
pages that only mention a service in passing. They can be used to **find** candidates; verification
must follow the lead back to the provider or a government source.

## Licences

Every record carries `source_key` (an entry in `research/sources/registry.json`), the licence and the
required attribution text. Records from a source whose approval is not `approved` or
`approved_with_conditions` are never imported. See `research/sources/ODBL-PARIS.md` for the Paris
share-alike obligations.
