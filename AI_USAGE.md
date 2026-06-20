# AI Usage

## Tools Used

| Tool | Used? | Notes |
| --- | --- | --- |
| ChatGPT | No | |
| Claude | Yes | Claude Code (Sonnet 4.6) via CLI — used for planning, code generation, debugging, and self-review |
| Codex | No | |
| Cursor | No | |
| Other | No | |

## Summary

Claude Code was used as a development assistant throughout the challenge. I directed all decisions, reviewed every output, tested the application manually in the browser, and caught multiple categories of bugs that Claude missed. Claude proposed the architecture and wrote code — I verified correctness, rejected weak suggestions, caught bugs through manual testing, and made the final engineering decisions.

## Main Areas AI Helped With

- Architecture: Implementation plan, execution order, file structure decisions
- Backend: Full NestJS service/controller for work items, QA checks, releases, score system
- Frontend: Work item list/detail pages, releases pages, Smart Next Action feature, score page
- Database: Reviewed `setup-db.sql` schema, wired `pg.Pool` with health check and graceful shutdown
- Tests: 34 integration tests covering workflow transitions, QA gating, release deployment, locking, and input validation
- Debugging: Fixed port conflicts, DB connection issues, type mismatches
- Documentation: AI_USAGE.md, DECISIONS.md, PROMPT_LOG.md

## What I (the Developer) Tested Manually

### Planning Phase
- Reviewed Claude's initial 8-phase implementation plan and rejected it — told Claude to research the codebase more deeply before committing. This forced Claude to find 6 issues in its own plan (bad sequencing, over-engineering, missed blocker, wrong CSS framework, weak creative feature, unnecessary routing).

### After Phase 0/1 (DB + Score Migration)
- Told Claude to self-review its own code before I would accept it. Claude found 6 bugs on first review, then 3 more on second review. I verified all fixes via curl tests.
- Caught that Claude forgot to create `PROMPT_LOG.md` — it only created `AI_USAGE.md` and `DECISIONS.md`.
- Caught that Claude forgot to update documentation after fixing bugs — reminded it that every error must be logged immediately.

### After Full Build (All Phases)
- Started Docker Desktop and ran the full application
- Found Docker container wasn't running — the `ECONNREFUSED` error proved the fail-fast DB check (added in Phase 0) worked correctly
- Logged into the app with test credentials and clicked through every page

### Browser Testing — Bugs I Found
1. **Unprofessional UI**: Buttons were oversized (11px padding), badges all the same orange color, no hover states, forms looked rough. Told Claude to polish it.
2. **Whitespace-only inputs accepted**: I typed spaces into the title field and it saved successfully. No trimming anywhere — frontend or backend. Told Claude to fix all input fields.
3. **QA checks modifiable after release**: After deploying a release and marking items as released, I could still click "Pass" and "Fail" on QA checks. The action buttons should have been hidden and the backend should have blocked it.
4. **Released items still editable/deletable**: Edit and Delete buttons still showed on released work items. Backend didn't prevent it either.
5. **QA required fields were optional**: I noticed `Expected Result`, `Actual Result`, and `Tester` were all optional. You can't have a quality check without recording what you expected, what happened, and who tested. Told Claude to make them required.
6. **Optional fields that should be required**: Audited all fields across all DTOs and identified which optional fields were actually critical for data quality.
7. **Type safety gaps**: Asked Claude to verify that string fields reject integers and integer fields reject strings across all DTOs.
8. **Past dates accepted**: I could set a due date to 2020 — no validation prevented past dates on work items or releases. Told Claude to block it on both frontend and backend.

### White-Box Testing — Directed by Me
- Told Claude to do a line-by-line code audit before I reviewed. This caught 13 additional issues including:
  - Backend API bypass: `ready_for_release → released` was still allowed via direct API call even though frontend hid the button
  - Deployed releases could still be edited via API
  - Strings not trimmed in update methods (only create)
  - Score award errors could crash the main operation
  - Empty releases could be deployed
  - No filter validation (invalid status/priority silently returned empty)
  - Timezone bug in due date comparison

## What AI Got Wrong

### Planning Errors (caught by me before any code was written)
1. **Bad sequencing**: First plan put score migration at Phase 5. Had it backwards — score endpoints already exist.
2. **Over-engineered file structure**: Proposed separate DTO files in a `dto/` folder. Broke project conventions.
3. **Unnecessary page routing**: Proposed separate `/create` pages when modals are better for 2-day scope.
4. **Missed a blocker**: Didn't catch missing `test-setup.ts` until I told it to research more.
5. **Weak creative feature pick**: Initially chose "Release Readiness Board" which is just a filtered list.
6. **Almost suggested adding Tailwind**: Starter uses plain CSS. Adding Tailwind would signal not reading the codebase.

### Code Errors (caught by Claude's self-review, directed by me)
7. No graceful DB shutdown — fixed with `OnApplicationShutdown`
8. No DB connection validation at startup — fixed with `useFactory`
9. Score total computed in JavaScript instead of SQL — fixed with `SUM()`
10. Inconsistent return type from score award — fixed to `{ awarded, event }`
11. Empty strings accepted in score DTO — fixed with `@IsNotEmpty()`
12. Forgot to update docs after finding bugs — only fixed when I reminded it
13. Frontend type mismatch (`id: string` vs `number`, missing `entityId`)
14. Pool still created at module import time — moved inside `useFactory`
15. No LIMIT on score events query — added `LIMIT 50`
16. updateWorkItem/transitionWorkItem returned data without QA counts
17. No duplicate version handling on release creation — added `ConflictException`
18. linkWorkItems uses N+1 queries — accepted as tradeoff

### Bugs Found by Me During Browser Testing
19. **Input fields accepted whitespace-only strings** — no `.trim()` anywhere
20. **QA checks modifiable on released items** — no backend guard, no frontend hiding
21. **Released items editable/deletable** — no locking on backend or frontend
22. **UI was unprofessional** — oversized buttons, same-color badges, no hover states
23. **Frontend showed "Released" as manual transition** — should only happen via deploy

### Bugs Found by White-Box Audit (directed by me)
24. Backend allowed `ready_for_release → released` API bypass
25. `updateRelease` didn't block edits on deployed releases
26. `updateQaCheck` didn't trim string fields
27. `updateRelease` didn't trim version/summary
28. Score award could crash the main operation
29. Score service accepted whitespace-only action/entityId
30. Deployed empty release was allowed
31. `Content-Type: application/json` set on body-less DELETE requests
32. Due date timezone bug in Smart Actions page
33. No tests for locking rules
34. Conflict error showed untrimmed version

### Bugs Found by Me During Field Audit
35. **QA required fields were optional** — `expectedResult`, `actualResult`, `tester` should all be required
36. **QA update didn't reject empty required fields** — could blank out tester via PATCH
37. **Date fields accepted past dates** — no validation on any date input
38. **No auth guard on frontend routes**: `/pm/*` pages had no token check — unauthenticated users could navigate directly and see the shell with API errors. Added redirect to `/login` in `PmLayout`.
39. **Unused `isLocked` variable**: Declared but never referenced in detail page. Dead code removed.
40. **`validateDateNotInPast` crashed on malformed dates**: Extended ISO 8601 like `+002026-06-20` passed `@IsDateString()` but produced `NaN` from split logic, silently skipping validation. Added regex + `isNaN` guard.
41. **`updateRelease` returned inconsistent shape**: Deploy returned `getRelease()` (with `workItems`), normal update used `RETURNING` (without). Fixed: all paths return `getRelease()`.
42. **Work item linkable to multiple releases**: DB allowed it but deploying two releases with the same item is logically wrong. Added check rejecting link if item is already in another release.
43. **Score page had old starter text**: Still said "Starter score page. Interns should integrate..." — updated to reflect fully integrated score.
44. **Modals didn't close on backdrop click**: Only Cancel button worked. Added `onClick={onClose}` on overlay with `stopPropagation` on modal.
45. **Date input in edit form showed timezone offset**: DB `DATE` returned `2026-06-20T00:00:00.000Z` but `<input type="date">` needs `YYYY-MM-DD`. Added `.split('T')[0]`.

## Commands Run

```bash
npm run install:all
docker compose up -d postgres
psql -h localhost -U postgres -d spoton_challenge -f setup-db.sql
npm run dev:api
npm run dev:web
npm run build:api
npm run build:web
npm run test:api
curl (full end-to-end API tests)
```

## Known Limitations

- No pagination on work items or releases — filtered to LIMIT 100/50
- No real user management — single hardcoded test user
- No WebSocket/real-time updates — simple REST with refetch after mutations
- linkWorkItems uses N+1 queries — acceptable for demo scale
- No frontend tests — backend has 34 integration tests
- Score events from test runs may accumulate in DB (clean with `DELETE FROM score_events`)

## Prompt Log

See `PROMPT_LOG.md` for detailed per-step AI interaction log.
