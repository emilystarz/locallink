# How LocalLink research runs (standing authority, set by the owner 2026-12-13)

Research, evaluation, classification, verification, rejection, deduplication and staging are done independently under
the documented standards (`research/VERIFICATION.md`, the 13-item checklist, validator rules). Routine decisions are not
sent for approval; the reasoning is recorded in each record (`evidence.note`, `verification_note`) and in batch notes.

## Standing decisions

1. EU (and other) funding calls with a limited application window are `recurrence: temporary`, not one-time events.
2. Verified organisation-only funding counts toward the 25,000 target when it meets every verification and licensing
   requirement. Every record states `applicant_type`: `individual`, `organization` or `both`; reports split counts by it.
3. Community services are a separate directory category and never count toward 25,000.
4. Verification standards are applied consistently and never lowered to raise the count.
5. Expired, duplicate, irrelevant and out-of-scope records are rejected automatically, with the reason recorded.
6. Verified, unverified, needs-review, expired and rejected records are kept in separate states/files.
7. Research continues across countries, languages, opportunity types, age groups and service categories without
   per-batch approval.
8. Technical work continues in parallel and does not block research.
9. Ambiguous cases are classified conservatively as Needs review; the owner is interrupted only for decisions that need
   their authority.

## Still requires the owner

- Spending money, paid services, accepting external terms, legally uncertain licensing decisions.
- Production migrations and the first production import (migration + pilot process). After that process is approved,
  later batches follow its documented safeguards without per-batch approval.
- Deleting community submissions, reviews, accounts or other user-created content.

## Reporting

Consolidated reports at milestones only (every ~500 newly verified opportunities, or a major technical phase): new and
cumulative verified opportunities (by applicant type), new community services, coverage, rejected/expired/unverified
totals, technical progress and blockers, and only decisions that genuinely need the owner.
