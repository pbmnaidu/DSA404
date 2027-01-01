# DSA404 UX review

## Scope and confidence

This is a source-based review of the local product and its bundled sheet data. The supplied walkthrough is useful evidence of user friction. I did not reproduce the signed-in browser session, the 480 px layout, external ChatGPT draft behavior, or live sync and contest services. Visual and service observations below remain candidates for runtime verification. No application code was changed.

## Priority plan

Effort estimates are relative engineering estimates, including focused tests. S is a small change, M spans components or flows, and L involves data migration, scheduling or judging infrastructure.

| Priority | Change and current evidence | Acceptance criteria | Success measure | Effort |
|---|---|---|---|---|
| P0 | Separate execution from correctness. `CodeChefCompilerModal.tsx` enables submission after exit code 0 and saves the code. Label this as a self-reported completion unless a real judge verdict exists. Bind run status to code, language and input; invalidate it on edits. | A generic Hello World run never displays a judged pass. A changed input or language invalidates the prior run. Save drafts independently. Display judged status only after tests actually pass. | Misclassified completions in sampled sessions, completion corrections, run-to-save abandonment. | S–M for truthful labels; L for judging |
| P0 | Fix resource labels and submission URLs. The first problem points to GFG while the menu hardcodes LeetCode. The editor initializes the optional submission link from the canonical problem link. Derive labels from validated destination hosts and keep problem and submission URLs separate. | GFG and LeetCode links have correct labels. Unknown/search destinations get neutral labels. A new submission URL is empty unless supplied. Audit all mappings and report unresolved links. | Wrong-destination reports and sampled link accuracy. | M |
| P0 | Repair sheet counts and topic mapping. `getSectionsForSheet` constructs canonical Core sections from exact-title matches, dropping unmatched entries from its returned problem lists. Preserve all source entries and distinguish source topics from canonical pattern mappings. | Every source item is reachable in its sheet; counts use the displayed scope; unmapped items remain visible. Test all six sheets and duplicates. | Reachable/source ratio, count discrepancies, sheet-switch exits. | M–L |
| P1 | Fix page-size selection. Problems initializes to 10 but offers 20, 50 and 100. Offer 10 as well or initialize to 20. | Exactly one option selected on load; range and pagination match the selected size after filtering and changing pages; empty results show 0. | Pagination-related support reports, page-size changes followed by successful browsing. | S |
| P1 | Make Today task-first. Existing Today already has resume and next-streak milestone UI. Reduce hero spacing, put the next task and resume action first, and group schedule changes with impact previews and undo where feasible. | At 1024 and 480 px the next action is visible without excessive scrolling; schedule changes explain affected days and recover safely. | Time to first task start, task-start rate, schedule reversals. | M |
| P1 | Verify responsive and editor layouts at 480, 768, 1024 and desktop widths. Stack crowded panels earlier, allow badges to wrap as units, use editor/output tabs on small screens and avoid nested scrolling. Provide problem-specific I/O scaffolds where verified examples exist. | No clipped controls or page-level horizontal overflow; keyboard focus remains visible; controls have accessible names and work in both themes. Test on real phones and with a screen reader. | Layout defects, mobile task completion and editor abandonment. | M |
| P1 | Improve review and backlog empty states. Review already has flags and topic reminders; backlog already supports revision days. Add links to Today or Problems and contextual actions. Pilot an opt-in due-review queue on top of existing records. | Empty states offer a working next step. Queue handles snooze, completion, rescheduling and opt-out without duplicating tasks. | Due-review completion, reminder opt-outs, repeat weekly use. | S for empty states; L for automation |
| P1 | Profile and contest reliability. Profile source already has a LeetCode-specific example. GitHub chart uses an external image and reports render failure separately from activity sync. Verify current runtime state, validate handles and expose retry/edit actions. Contest feed and connection support may differ. | Sync and chart errors have separate statuses; retry works; feed and connection labels match their actual capabilities. Attendance controls have visible text and accessible names in both themes. | Sync and chart failure rates separately, recovery rate, contest filter usage. | M |
| P2 | Clarify navigation and onboarding. Messages currently contains announcements and feedback. Rename to Announcements & Feedback or explain its purpose. Test grouping Roadmap with Today, Topics with Problems, Backlog with Review; keep Guide, Settings and Profile accessible. Offer sheet and pace choices early. | Existing deep links remain usable; first-time users can choose a plan and pace, then start a task; contextual help opens the relevant guide. | Onboarding completion, first-task activation, navigation task success. | M |
| P2 | AI Tutor handoff. The prompt builder includes the selected problem in the ChatGPT URL. The reported stale draft could originate in the destination. Reproduce in a clean session before attributing cause. Make copy explicit and explain the external destination. | Switching problems produces distinct correct URLs; no automatic clipboard writes; existing drafts remain intact in the app. Test the external handoff separately. | Handoff failures and user-reported context mismatches. | S–M |
| P2 | Build coverage and weak-area views only after data reconciliation. Reuse existing roadmap mapping and progress rather than adding duplicate dashboards. Add optional contest platform/date filters and calendar export if demand warrants. | Each pattern shows mapped and unmapped counts; weak areas explain the signal and offer a next task. Distinguish timed contests from long challenges and show long durations in days. | Coverage-view task starts, review conversion, opt-in calendar use. | M–L |

## Sheet audit

Counts below were computed from `SHEET_PROBLEMS_MAP` and `getRoadmapCoverage` in the local source. They describe this checkout and do not establish the contents of the publishers' current sheets. The canonical section generator returns 31 sections, including empty ones; metadata still advertises 28 Core topics. The Topics page may also fall back to active-plan days, so actual rendered counts need a signed-in check.

| Sheet | Raw entries | Distinct source topics | Metadata topics | Exact-title mapped | Unmapped |
|---|---:|---:|---:|---:|---:|
| Core 404 | 381 | 28 | 28 | 381 | 0 |
| A2Z | 424 | 16 | 16 | 40 | 384 |
| SDE | 183 | 25 | 26 | 22 | 161 |
| NeetCode | 150 | 18 | 18 | 76 | 74 |
| Love Babbar | 171 | 6 | 15 | 4 | 167 |
| RisingBrains | 97 | 12 | 11 | 58 | 39 |

A2Z has 422 distinct case-insensitive trimmed names among 424 entries. Establish stable problem IDs and define whether counts represent entries, unique problems or cross-sheet memberships. The library also deduplicates by sheet and normalized name, so its total need not equal raw rows. Progress combines plan and practice totals; label those scopes explicitly and avoid summing overlaps as unique problems. The reported 838+, 1,969 and 967 are historical observations and were not reproduced here.

For Babbar, label the bundled 171-entry subset and verify against the publisher before claiming full coverage. For RisingBrains, derive the displayed topic count from the actual source list. SDE and A2Z headings alone cannot establish missing patterns. Build a problem-level map for prefix sums, monotonic structures, binary search on answer, intervals, graph traversal/DSU/shortest paths, DP variants, tries, bits and range queries. Mark uncertain mappings for review.

## Learning and retention decisions

Treat the supplied sheet ratings as provisional impressions of organization. Compare ordering, duplicates, prerequisites and actual pattern coverage before ranking content. Core and A2Z are broad paths, SDE and NeetCode are compact interview paths, and RisingBrains has fewer bundled entries. For a learner already following Striver, continuity may be valuable. Offer NeetCode as a compact option when it fits the learner's goals.

At two new entries per day with no missed days, the bundled counts imply 191 days for Core, 212 for A2Z, 92 for SDE, 75 for NeetCode, 49 for RisingBrains and 86 for Babbar. This excludes review and does not estimate completion probability. For a 75-minute block, let learners set a pace and reserve review time, then revise estimates from their actual history.

## Measurement and rollout

1. Establish a baseline for first task starts, time to start, weekly active learners, review adherence and execution/link errors. Define activation as a new account starting its first task within a chosen window.
2. Ship truthful completion labels, resource fixes and sheet reconciliation first. Add regression tests for counts, duplicates, unmapped entries, URL labels and stale runs.
3. Release task-first layout and responsive fixes next. Compare activation and task-start rates with the baseline, segmented by viewport and new versus returning learners.
4. Pilot review automation and reminders with explicit consent. Track due-review completion alongside opt-outs and notification complaints. Expand only if the pilot improves useful engagement.
# Historical UX review

This review records the original walkthrough. See [implementation notes](DSA404-IMPLEMENTATION.md)
for the changes and deployment checks.
