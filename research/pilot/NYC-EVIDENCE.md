# NYC public computer centres: evidence report

**Status: research continues. All records stay Unverified or Needs review. Nothing is imported.**

The last pilot proposal listed 12 NYC rows; your note refers to 11. All 12 are reported here so none is dropped silently.

Pages were read on 2026-12-13 by the "Gather record evidence (read-only)" workflow, runs 49143016511 and 49164379998. robots.txt was respected and requests were spaced 2 s apart per host.

How to read the results:
- A 403/405 or a failed fetch is recorded as **not checked**. It is not evidence of closure or of operation.
- The dataset is *Citywide Public Computer Centers* (NYC Open Data `sejx-2gn3`, Office of Technology and Innovation, metadata updated 2026-03-26). It supports existence and location only.
  - Its own "status" column has 471 "Currently open" and 44 "Temporarily closed" rows.
  - That column is a dataset value, not current evidence.

## Access conditions (operator sources)

| Operator | What access requires | Evidence |
|---|---|---|
| New York Public Library (NYPL) | Branches are open to all during posted hours. A free NYPL card is available to anyone 13 or older who lives, works, attends school or pays property tax in New York State; children 12 and under apply with a parent's signature. Visitors from outside NY State get a temporary card for holds only. The card page says a physical card lets you reserve a computer. | nypl.org/help/library-card, read 2026-12-13 (**Confirmed**). Whether walk-in computer use without a card is possible: **Unknown**. |
| Brooklyn Public Library (BPL) | Card, or $1 Guest Pass for two 30-minute sessions. | Recorded in an earlier session. bklynlibrary.org returned **403** today, so it was **not rechecked**. |
| Queens Public Library (QPL) | Card and PIN for most public computers. | Recorded earlier. queenslibrary.org **fetch failed** today, so **not rechecked**. |
| NYC Aging older adult centres | Free membership for people 60+; centres are run by contracted providers. | NYC Aging (earlier session). The provider pages could not be read today (403). |
| NYC Parks recreation centres | Membership: free under 25; $25/year for 62+, people with disabilities and veterans; adult fees higher. | Recorded earlier. nycgovparks.org returned **405** today, so **not rechecked**. |

A card or membership requirement is shown as an access condition, not as "not public".

## Record by record

| # | Record | Operator page today | Status evidence | Contradictions | Could qualify? | Now |
|---|---|---|---|---|---|---|
| 1 | 125th Street Library (224 E 125th St) | nypl.org/locations/125th-street, read | Page shows weekly hours (Mon 11–7, Tue–Wed 10–6, Thu 11–7, Fri–Sat 10–5, Sun closed). A "Now Open!" banner says it reopened after a large-scale renovation and that computers can be used. Marked "Fully Accessible". | Yes. Last session one run found "temporarily closed" and another did not find the name. Search results also show older NYPL mirror pages with a closure. Today's operator page is current and positive. | Yes, once the conflict is resolved by your rule. Computer access needs an NYPL card (see above). | **Needs review** |
| 2 | 53rd Street Library (18 W 53rd St) | read | Weekly hours (Mon–Sat 11–6, Sun closed); "Fully Accessible"; no closure notice. | Earlier run: "name not found" (transient). | Yes | Unverified (proposed Verified on your review) |
| 3 | 58th Street Library (127 E 58th St) | read | Weekly hours (Mon–Thu 10–6, Fri–Sat 10–5, Sun closed). "Partially Accessible": computer classroom and community room are not wheelchair accessible. | Earlier run: "name not found" (transient). | Yes. Accessibility must say the computer classroom is not accessible. | Unverified (proposed Verified on your review) |
| 4 | Adams Street Library (BPL) | 403, not checked | none today | Earlier: 403, then confirmed | Possibly | Unverified |
| 5 | Arlington Library (BPL) | 403, not checked | none today | Earlier: 403, then confirmed | Possibly | Unverified |
| 6 | Arverne Library (QPL) | fetch failed, not checked | none | Failed every time | Unknown until QPL is reachable | Unverified |
| 7 | Astoria Library (QPL) | fetch failed, not checked | none | Failed every time | Unknown | Unverified |
| 8 | New Lane Neighborhood Older Adult Center (CASC, Staten Island) | 403, not checked | none | Earlier: 403, then off-domain page (cascsiny.org) | Possibly. Members 60+ only. | Unverified |
| 9 | Marlboro Older Adult Center (JCCGCI) | No facility page identified. BPL's Neighborhood Tech page returned 403. | none | Earlier: 403, then confirmed | Possibly. Members 60+. | Unverified |
| 10 | Center for Adults Living Well @ the Y (54 Nagle Ave) | NYPL "Neighborhood Tech Help" page read. It lists the YM & YWHA as a site for this drop-in service on certain days, not as a computer centre with posted hours. | Partial: the service exists at this address on set days | The dataset describes a computer centre with daily hours (7:30–9:30); the operator page describes scheduled help sessions. | Only if re-described as the scheduled Tech Help service | **Needs review** |
| 11 | Shirley Chisholm Recreation Center (NYC Parks) | 405, not checked | none | Earlier: 405/403 | Possibly. Membership required. | Unverified |
| 12 | Alfred E. Smith Recreation Center (NYC Parks) | 405, not checked | none | Earlier: 405/403 | Possibly. Membership required. | Unverified |

**Summary:**
- No upgrades were made.
- Records 2 and 3 now have current operator evidence: hours, accessibility, no notice. They could become Verified if you accept the operator page as sufficient.
- Records 1 and 10 have conflicts.
- The other eight have no readable operator page from GitHub's servers. They stay Unverified.
- **Next step:** try these sites from a normal browser session (the built-in browser), with your permission, since they block automated readers. Do not treat the blocks as closures.

## The DYCD eligibility conflict (Cornerstone community centres)

This is separate from the 12 records above. It affects the held DYCD rows in the dataset.

- The City's own pages say Cornerstone programmes are at NYCHA community centres and serve young people and adults. The City benefits portal and Growing Up NYC both say Cornerstone is "available to NYCHA residents who are Kindergarten-age or older".
- A provider's page (Hispanic Family Services, read in an earlier session) says its programming is open to all ages. It does not say whether non-residents may join.
- **Conclusion:**
  - Official City sources give a residency condition: NYCHA residents.
  - The provider source speaks to age, not residency. The two are not strictly contradictory, but together they leave open whether non-residents can use computers at these centres.
  - DYCD rows stay **Needs review**.
- **Draft wording if they are ever listed:** "For NYCHA residents (kindergarten age and up), according to the City of New York. Ask the centre whether others can join."
