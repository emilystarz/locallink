# Source reviews — 2026-12-13

Facts below come from the publishers' own pages and catalogue entries; the harvester re-reads the licence field and
dataset version on every run (`research/harvest` logs). Not legal advice. Australia: `AU-TOILET-MAP.md`. Paris:
`ODBL-PARIS.md`.

## Toronto Public Library branches — pilot candidate

| Item | Finding |
|---|---|
| Dataset | "Library Branch General Information", City of Toronto Open Data Portal (`library-branch-general-information`); publisher on the catalogue: City of Toronto; data owner: Toronto Public Library |
| Version | resource last modified 2026-02-20 (read from the CKAN catalogue on each run) |
| Licence on the catalogue | `open-government-licence-toronto` → Open Government Licence – Toronto v1.0 (based on OGL – Ontario 1.0) |
| TPL's own policy | TPL's open-data policy says TPL datasets on the City portal are under "Open Government Licence - Toronto Public Library" v1.0, with its own attribution statement |
| Permissions (both) | worldwide, royalty-free, perpetual, non-exclusive; copy, modify, publish, adapt, distribute, commercial use |
| Attribution | Both statements are shown, with links: "Contains information licensed under the Open Government Licence – Toronto." and "Contains information licensed under the Open Government Licence - Toronto Public Library." |
| Exclusions | personal information; third-party rights the provider cannot license; names, crests, logos and official symbols; trademarks/patents. The branch file contains none of these that LocalLink uses (no logos or images are copied). |
| Applies to downloaded records? | Yes — the licence is the catalogue licence of this exact dataset; the discrepancy is only in which name TPL uses, handled by giving both statements. |
| Record evidence | Existence, location, operator, public access, services flags and hours are **source-reported** by the operator's own dataset. tpl.ca branch pages: see the pilot run (robots.txt is respected; if it disallows automated checks, records stay Unverified). |

## NYC Citywide Public Computer Centers — pilot candidate

| Item | Finding |
|---|---|
| Dataset | NYC Open Data `sejx-2gn3`, Office of Technology and Innovation; rows updated 2026-03-26 |
| Licence | No licence field on the dataset. NYC Open Data terms of use apply; Local Law 11 of 2012 requires public datasets to be available without registration, licence requirement or restrictions on use (attribution may be required). Modification and redistribution: not restricted. |
| Access rules (official operator pages) | NYPL: valid library card required for computers (free for anyone who lives, works, studies or pays property tax in NY State). BPL: library card or $1 Guest Pass. QPL: QPL card + PIN for most workstations. NYC Parks: recreation-centre membership (free under 25; $25 for 62+, disability, veterans; adult fees vary). NYC Aging older adult centres: free membership for New Yorkers aged 60+. |
| Held | DYCD centres (72): the city describes Cornerstone programmes as for NYCHA residents while some operators say open to all — unresolved, so held. 44 "Temporarily closed". 1 with no agency. |
| Not invented | The dataset's `access_requirements` = Y/N flag is not shown as a rule; only the operator's published rule is. |

## Singapore Community Clubs — held

Licence: Singapore Open Data Licence v1.0 (portal-wide; the dataset metadata has no licence field). Attribution
format from the licence page: "Contains information from {dataset} accessed on {date} from {source} which is made
available under the terms of the Singapore Open Data Licence version 1.0 {link}". No rights for downstream
sub-licensees. Access: the People's Association pages checked describe clubs as shared spaces for residents and list
study areas and rentals but do not say who may use the facilities; held until stated.

## Taipei public toilets — licence clear; not in the first pilot

Open Government Data License v1.0 (Taiwan), stated as compatible with CC BY 4.0. Required notice: "[agency] [year]
[dataset name and version]", the OGDL statement, and https://data.gov.tw/license. Cost is unknown (no fee field);
public access comes from the city's public-toilet register. 176 in-dataset duplicates (several toilets in one
building) collapse to one listing each.

## City of Melbourne — fountains optional layer; toilets held

The City's portal links CC BY 4.0 for both datasets (data.gov.au mirrors show CC BY 3.0 AU; the publisher's portal
is used). Toilets: last updated 2024-08 — held. Fountains: optional layer only, never counted.

## Buenos Aires libraries — held

CC BY 2.5 AR. The file mixes public and private libraries and has no hours or access rules.

## Sources kept for later (research queue)

Melbourne toilets (needs a current update), Singapore community clubs (needs public-access rules), Singapore sport
facilities (needs a current update), Buenos Aires libraries (public/private status), Australia (licence), DYCD/NYCHA
computer centres (per-centre access rules).
