# Reconciled counts (2026-12-13)

These counts come from the latest dry-run harvest of each source, run in GitHub Actions. **Nothing here is imported.**

The numbers are different kinds of count and are never added together:

| Term | Meaning |
|---|---|
| **Original** | Rows in the downloaded file. |
| **Duplicates** | Rows that describe the same facility as another row in the same file. A duplicate is any pair within about 200 m with matching name or address keys. The first row is kept; the rest are counted here and removed. Cross-source duplicates are checked later, at import, against the live database. Across the ODbL boundary they are flagged for a person to decide and never merged automatically. |
| **Main / Optional** | Unique rows that pass the inclusion criteria. Main rows go on the main map. Optional rows go only on the optional layer, which is off by default. |
| **Held** | Unique rows that may qualify but lack something required, for example hours or a current status. Not imported. |
| **Excluded** | Unique rows that fail the inclusion criteria, for example car parks, private access or closed facilities. |
| **Eligible for Verified** | Rows that could become Verified if a record-specific status check succeeds. Three conditions: main tier only (optional-layer records are never counted); from a source approved or approved with conditions; and existence evidence from the operator's own data. |
| **Counted toward 25,000** | Verified and imported. |

**Identity:** original = main + optional + held + excluded + duplicates. Every row reconciles.

| Source | Licence status | Original | Duplicates | Main | Optional | Held | Excluded | Check | Eligible for Verified | Verified | Counted |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Toronto Public Library branches | approved with conditions | 112 | 0 | 100 | 0 | 0 | 12 | ✓ | 100 | 0 | 0 |
| NYC public computer centres | approved with conditions | 515 | 2 | 393 | 0 | 117 | 3 | ✓ | 393 | 0 | 0 |
| Paris toilets | **pending review** | 611 | 5 | 463 | 85 | 58 | 0 | ✓ | 0 (licence) | 0 | 0 |
| Paris fountains | **pending review** | 1,323 | 22 | 0 | 1,216 | 85 | 0 | ✓ | 0 | 0 | 0 |
| Melbourne toilets | approved with conditions | 74 | 0 | 0 | 0 | 74 | 0 | ✓ | 0 | 0 | 0 |
| Melbourne fountains | approved with conditions | 338 | 10 | 0 | 328 | 0 | 0 | ✓ | 0 (optional only) | 0 | 0 |
| Buenos Aires libraries | approved with conditions | 58 | 0 | 0 | 0 | 58 | 0 | ✓ | 0 | 0 | 0 |
| Australia National Toilet Map | **blocked** | 25,686 | 243 | 5,547 | 13,217 | 0 | 6,679 | ✓ | 0 (licence) | 0 | 0 |
| Singapore community clubs | approved with conditions | 129 | 0 | 0 | 0 | 123 | 6 | ✓ | 0 | 0 | 0 |
| Singapore sport facilities | approved with conditions | 45 | 0 | 0 | 0 | 45 | 0 | ✓ | 0 | 0 | 0 |
| Taipei toilets | approved with conditions | 1,536 | 176 | 457 | 392 | 0 | 511 | ✓ | 457 | 0 | 0 |
| **Total** | | **30,427** | **458** | **6,960** | **15,238** | **560** | **7,211** | ✓ | **950** | **0** | **0** |

Notes:
- **Taipei.** The existence fields are from the operator's data, but status confirmation would need each toilet's own operator page. Most toilets have no such page, so in practice few of the 457 can reach Verified. Toilets and fountains are no longer being collected (Doc A).
- **NYC.** 393 rows are eligible in principle. But many require a library card or membership, which is shown as an access condition, not a reason to exclude. The pilot found that page checks of NYC operator pages are inconsistent. See `research/pilot/NYC-EVIDENCE.md`.
- **Live database today.** 269 listings. 36 are marked verified under the earlier standard. The goal counter is 0, because none was re-assessed against the current checklist with `counts_toward_goal`.
- **Opportunity research (Stream A).** 11 research records: 2 Verified, 7 Unverified, 2 Needs review. None imported. See `research/opportunities/PROGRESS.md`.
