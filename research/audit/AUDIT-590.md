# Audit of the 590 verified opportunity research records (2026-12-13)

Script: `scripts/opps/audit.py` (results: `research/audit/2026-12-13-audit-590.json`; each changed record carries
`evidence.audit[]` with date, old and new status and reasons).

**Result: 581 of the original 590 passed.**

| Outcome | Records | Detail |
|---|---|---|
| Kept Verified | 581 | |
| Downgraded to Unverified | 6 | NIH notices whose Section II award information could not be read once the award parser was corrected (it had been capturing the table-of-contents heading "Information" for 39 records; 33 now carry the real award budget, salary and project period) |
| Expired | 3 | NSFAS 2027 (applications closed 31 Oct 2026), NSF GRFP FY2027 (closed Oct 2026; next round not announced), MEXT Research Students (2027 round closed; 2028 not announced) |
| Duplicates | 3 | NSF postdoctoral fellowships (MSPRF, AGS-PRF, PRFB) found by both the hand batch and the NSF solicitation batch; the hand records (richer evidence) are kept |
| Corrected, still Verified | 1 | Humboldt Research Fellowship: current window full; next window opens 15 March 2027 (recorded as upcoming) |

Checks run on every record: official source and evidence record (publisher, access date), open or genuinely upcoming
cycle (future deadline, stated ongoing basis, or published opening date), deadlines computed from an annual rule
corroborated by the Grants.gov close date, eligibility present and specific, applicant type consistent with eligibility
text, funding information present and not boilerplate, required documents recorded, reuse basis recorded (US federal
public domain; EU CC BY 4.0; facts-only with an original summary), no one-time events, an application route, and
duplicates by external id and by full normalised title + provider. A random sample of 8 records across the four
automated sources was also compared by hand with the source text.
