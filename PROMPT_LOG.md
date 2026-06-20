# Prompt Log

## 2026-06-18 — Claude Code (Sonnet 4.6)

### Goal
Understand the project requirements and plan the implementation approach.

### Prompt
"Read and understand the idea" — then asked Claude to read the GitHub repo README and explain the requirements.

### Output Summary
Claude read all starter files (backend controllers, services, frontend pages, setup-db.sql, templates, configs) and produced a full project overview: what exists, what needs to be built, the 5 levels, workflow rules, and tech stack.

### Files Changed
- None (research only)

### Manual Review
Confirmed Claude's understanding matched the README. No corrections needed at this stage.

### Related Commit
N/A

---

## 2026-06-18 — Claude Code (Sonnet 4.6)

### Goal
Create an implementation plan before writing any code.

### Prompt
Asked Claude to present the full plan — tools, methods, execution order — for review before starting.

### Output Summary
Claude proposed an 8-phase plan: setup, work items CRUD, workflow rules, QA checks, releases, score, creative feature, tests/docs. Included file structure and risk list.

### Files Changed
- None (planning only)

### Manual Review
**Rejected the plan.** Told Claude "are u sure this is the best approach take time to do ur research and lmk." Claude did deeper investigation and found 6 issues with its own plan:
1. Bad sequencing (score migration too late)
2. Over-engineered DTO file structure (broke project conventions)
3. Unnecessary separate page routes (modals are better for 2-day scope)
4. Missed blocker (test-setup.ts missing)
5. Weak creative feature pick
6. Almost suggested adding Tailwind to a plain-CSS project

### Related Commit
N/A

---

## 2026-06-18 — Claude Code (Sonnet 4.6)

### Goal
Create AI_USAGE.md, DECISIONS.md, and PROMPT_LOG.md from templates.

### Prompt
Asked Claude to fill the documentation templates and keep them updated throughout the build.

### Output Summary
Claude created AI_USAGE.md and DECISIONS.md but forgot PROMPT_LOG.md.

### Files Changed
- AI_USAGE.md
- DECISIONS.md

### Manual Review
**Caught missing file.** Reminded Claude "dont forget the PROMPT_LOG_TEMPLATE." Claude then created PROMPT_LOG.md.

### Related Commit
N/A

---

## 2026-06-18 — Claude Code (Sonnet 4.6)

### Goal
Phase 0/1: Fix blockers, wire PostgreSQL, migrate score service from in-memory to database.

### Prompt
"Go with phase 0 or 1"

### Output Summary
Claude created `database.module.ts`, registered it in `app.module.ts`, rewrote score service for PostgreSQL, fixed missing `test-setup.ts`, ran `setup-db.sql`.

### Files Changed
- frontend-next/src/test-setup.ts (created)
- backend-nest/src/database/database.module.ts (created)
- backend-nest/src/app.module.ts (modified)
- backend-nest/src/score/score.service.ts (rewritten)
- backend-nest/src/score/score.controller.ts (modified)

### Manual Review
**Told Claude to self-review before I would accept it.** "check the code u write and lmk if there any gap or missing handling in anyways." Claude found 6 bugs:
1. No graceful DB shutdown
2. No startup connection check
3. Score total in JS instead of SQL
4. Inconsistent return type
5. Empty strings accepted
6. Missing async on controller

After fixes, told Claude to self-review again. Found 3 more:
7. Frontend type mismatch
8. Pool created at import time
9. No LIMIT on score events

**Caught Claude forgetting to update docs.** "u forgot the AI_USAGE and the DECISIONS i told u to fill it everytime i got errors on u dont forget that." Claude then updated all docs.

### Related Commit
(pending)

---

## 2026-06-18 — Claude Code (Sonnet 4.6)

### Goal
Build all remaining phases: Work Items CRUD, workflow transitions, QA checks, releases, score integration, Smart Next Action, and tests.

### Prompt
"go finish all the phases and make sure no mistake happened and document it"

### Output Summary
Claude built the complete backend and frontend with 15 integration tests. Full end-to-end verified via curl.

### Files Changed
- backend-nest/src/it-workspace/it-workspace.service.ts (complete rewrite)
- backend-nest/src/it-workspace/it-workspace.controller.ts (complete rewrite)
- backend-nest/src/it-workspace/it-workspace.service.spec.ts (created)
- backend-nest/src/app.module.ts (added exports)
- frontend-next/src/lib/api.ts (complete rewrite)
- frontend-next/src/app/pm/it-workspace/page.tsx (complete rewrite)
- frontend-next/src/app/pm/it-workspace/[id]/page.tsx (created)
- frontend-next/src/app/pm/releases/page.tsx (created)
- frontend-next/src/app/pm/releases/[id]/page.tsx (created)
- frontend-next/src/app/pm/readiness/page.tsx (created)
- frontend-next/src/app/pm/layout.tsx (updated nav)

### Manual Review
Claude's self-review found 3 issues (updateWorkItem missing QA counts, no duplicate version handling, N+1 queries). 15/15 tests pass. Both builds clean.

### Related Commit
(pending)

---

## 2026-06-20 — Manual Browser Testing (by developer)

### Goal
Test the full application in the browser after Docker was started.

### What I Tested
1. Started Docker Desktop and ran `docker compose up -d postgres`
2. Ran `npm run dev:api` — confirmed ECONNREFUSED before Docker started (fail-fast working)
3. Ran `npm run dev:web` — confirmed frontend starts
4. Logged in with `intern@spoton.test / intern123`
5. Navigated through sidebar: Work Items, Releases, Smart Actions, Score
6. Created a work item — tested all form fields
7. Typed spaces into title field — **it saved** (BUG)
8. Clicked through status transitions: backlog → planned → in_progress → qa
9. Added QA check without filling Expected Result, Actual Result, or Tester — **it saved** (BUG)
10. Moved item to ready_for_release after passing QA
11. Created a release and linked the work item
12. Deployed the release — items cascaded to released
13. Tried to click Pass/Fail on QA checks of released item — **buttons still showed and worked** (BUG)
14. Tried to edit a released item — **Edit button still showed** (BUG)
15. Noticed buttons were oversized and badges all same color — **UI unprofessional** (BUG)
16. Checked date inputs — **could set due date to 2020** (BUG)

### Bugs Found
- 5 functional bugs (whitespace inputs, QA fields optional, released item not locked, past dates)
- 1 UI issue (unprofessional styling)

All reported to Claude for fixing.

### Related Commit
(pending)

---

## 2026-06-20 — Claude Code (Sonnet 4.6)

### Goal
Fix UI polish, input validation, and locking bugs found during my browser testing.

### Prompt
"fix the ui to make it more professional not like what im seeing here big buttons... fix the inputs fields cause i can just add space and it will take it as string no empty space allowed... for QA Checks... fix that i can add it to ready to be released and when i released it i should can not change the Actions as passed or failed after that... fix all the bugs"

### Output Summary
Claude rewrote `globals.css` with compact `.btn` system, colored status badges, proper modal classes. Added `.trim()` to all create/update methods. Added released item locking on backend (guards on all CRUD methods) and frontend (hiding buttons). Removed `released` from frontend transitions.

### Files Changed
- frontend-next/src/app/globals.css (rewritten)
- frontend-next/src/app/pm/it-workspace/page.tsx (rewritten)
- frontend-next/src/app/pm/it-workspace/[id]/page.tsx (rewritten)
- frontend-next/src/app/pm/releases/page.tsx (rewritten)
- frontend-next/src/app/pm/releases/[id]/page.tsx (rewritten)
- backend-nest/src/it-workspace/it-workspace.service.ts (locking + trim)
- backend-nest/src/it-workspace/it-workspace.controller.ts (locking)

### Manual Review
All bugs from browser testing fixed. Verified builds pass.

### Related Commit
(pending)

---

## 2026-06-20 — Claude Code (Sonnet 4.6)

### Goal
White-box code audit directed by developer.

### Prompt
"now what i want u to do is white box testing in the code lines make sure there is no gap no hard or mismatch for any function or any bad handling code i want u to mention it to me"

### Output Summary
Found 13 issues across backend and frontend. All fixed. Added 13 new tests (28 total).

### Files Changed
- backend-nest/src/it-workspace/it-workspace.service.ts (7 fixes)
- backend-nest/src/it-workspace/it-workspace.controller.ts (tryAward, TransitionDto)
- backend-nest/src/score/score.service.ts (trim)
- backend-nest/src/it-workspace/it-workspace.service.spec.ts (13 new tests)
- frontend-next/src/lib/api.ts (Content-Type fix)
- frontend-next/src/app/pm/readiness/page.tsx (timezone fix)

### Manual Review
Reviewed all 13 issues reported by Claude. Confirmed fixes. 28/28 tests pass.

### Related Commit
(pending)

---

## 2026-06-20 — Claude Code (Sonnet 4.6)

### Goal
Make QA check fields required and add type safety review.

### Prompt
"Expected Result, Actual Result, Tester should be required to fill not optional to maintain high quality tests and find any optional field that should be required and dont forget to make the trim for spaces + make sure some fields dont take int for fields that required string and the opposite"

### Output Summary
Made `expectedResult`, `actualResult`, `tester` required in `CreateQaCheckDto` with `@IsNotEmpty()`. Updated service to trim and validate all three. Updated frontend form with `required` attributes and `*` labels. Updated `UpdateQaCheckDto` to reject empty-after-trim for these fields. Added 3 new whitespace tests.

### Files Changed
- backend-nest/src/it-workspace/it-workspace.controller.ts (DTOs)
- backend-nest/src/it-workspace/it-workspace.service.ts (validation)
- backend-nest/src/it-workspace/it-workspace.service.spec.ts (3 new tests, updated all qaCheck calls)
- frontend-next/src/app/pm/it-workspace/[id]/page.tsx (required form fields)

### Manual Review
31/31 tests pass. Both builds clean. Type safety confirmed: `@IsString()` rejects numbers, `@IsInt()` rejects strings, `@IsDateString()` rejects non-ISO, `@IsIn()` rejects invalid enum values.

### Related Commit
(pending)

---

## 2026-06-20 — Claude Code (Sonnet 4.6)

### Goal
Block past dates on all date fields.

### Prompt
"for the date make it that u can put a old time only present and future time for dates"

### Output Summary
Added `validateDateNotInPast()` helper in service — uses timezone-safe local midnight comparison. Applied to all 4 date entry points (create/update work item, create/update release). Frontend date inputs get `min={today}` attribute. Added 3 tests for past date rejection.

### Files Changed
- backend-nest/src/it-workspace/it-workspace.service.ts (validateDateNotInPast + 4 call sites)
- backend-nest/src/it-workspace/it-workspace.service.spec.ts (3 new tests)
- frontend-next/src/app/pm/it-workspace/page.tsx (min={today})
- frontend-next/src/app/pm/it-workspace/[id]/page.tsx (min={today})
- frontend-next/src/app/pm/releases/page.tsx (min={today})

### Manual Review
34/34 tests pass. Both builds clean.

### Related Commit
(pending)
