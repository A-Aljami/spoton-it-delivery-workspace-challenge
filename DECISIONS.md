# Technical Decisions

## Summary

Implemented all 5 levels of the IT Delivery Workspace plus a creative feature:

- **Level 1**: Work Items CRUD with PostgreSQL, JWT auth, search/filter, "My Work"
- **Level 2**: Backend-enforced workflow transitions with valid forward/backward moves
- **Level 3**: QA Checks CRUD with readiness gating (blocks release unless all checks pass)
- **Level 4**: Releases with linked work items and deploy cascade (items → released)
- **Level 5**: Persistent score system with idempotency, 34 backend tests, Smart Next Action creative feature

## Testing Approach

### Manual Testing (by developer)
- Logged into the app and clicked through every page and feature
- Created work items, moved through all workflow states, added QA checks, created releases, deployed
- Tested edge cases: whitespace inputs, past dates, modifying released items, deploying empty releases
- Found 8 categories of bugs through manual testing that Claude's code generation missed (see AI_USAGE.md)

### Automated Tests (34 total)
- Work Item CRUD (3 tests): create, retrieve, delete, not-found
- Workflow Transitions (5 tests): happy path, invalid jumps, skip detection, backward moves
- QA Gating (4 tests): no checks, failed checks, pending checks, all passed
- Release Deployment (5 tests): cascade, non-ready linking, double deploy, empty deploy, deployed edit lock
- Released Item Locking (5 tests): edit, delete, QA add, QA update, QA delete — all blocked
- Input Validation (9 tests): whitespace titles, QA fields, versions, past dates, invalid filters
- All tests run against a real PostgreSQL database (no mocks)

## Database Design

Using the provided `setup-db.sql` schema with 5 tables:

- **work_items** — core entity with CHECK constraints on type, status, priority enums
- **qa_checks** — FK to work_items with CASCADE delete, CHECK on status (pending/passed/failed)
- **releases** — unique version, CHECK on deployment_status
- **release_work_items** — join table with composite PK preventing duplicate links
- **score_events** — UNIQUE(user_id, action, entity_id) for idempotent scoring

**Why no ORM**: The starter only includes `pg` as a dependency. No TypeORM/Prisma was provided. Raw SQL with parameterized queries keeps it simple, visible, and matches the starter's intent.

**Why SERIAL over UUID**: The schema uses `SERIAL PRIMARY KEY` (auto-incrementing integers). Simpler for a demo, no UUID extension needed.

## API Design

### Work Items
| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/it-workspace/summary` | Dashboard counts |
| GET | `/it-workspace/work-items` | List with filters (?status, priority, assignee, search, myWork) |
| POST | `/it-workspace/work-items` | Create (awards +1 score) |
| GET | `/it-workspace/work-items/:id` | Detail with QA aggregate counts |
| PATCH | `/it-workspace/work-items/:id` | Update fields |
| PATCH | `/it-workspace/work-items/:id/status` | Transition with validation |
| DELETE | `/it-workspace/work-items/:id` | Delete (cascades QA checks) |

### QA Checks
| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/it-workspace/work-items/:id/qa-checks` | List checks for item |
| POST | `/it-workspace/work-items/:id/qa-checks` | Create check (awards +1 if passed) |
| PATCH | `/it-workspace/work-items/:wId/qa-checks/:cId` | Update (awards +1 if marking passed) |
| DELETE | `/it-workspace/work-items/:wId/qa-checks/:cId` | Delete check |

### Releases
| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/it-workspace/releases` | List with work item counts |
| POST | `/it-workspace/releases` | Create (duplicate version → 409) |
| GET | `/it-workspace/releases/:id` | Detail with linked work items |
| PATCH | `/it-workspace/releases/:id` | Update / deploy (awards +3) |
| POST | `/it-workspace/releases/:id/link` | Link ready work items |
| DELETE | `/it-workspace/releases/:rId/work-items/:wId` | Unlink item |
| DELETE | `/it-workspace/releases/:id` | Delete (blocked if deployed) |

### Score
| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/score/me` | Total + last 50 events |
| POST | `/score/events` | Manual award (idempotent) |

**Design decisions:**
- `useFactory` in `DatabaseModule` does a test connection at startup — app fails fast if Postgres is unreachable
- `OnApplicationShutdown` closes the pool gracefully
- Score award returns consistent `{ awarded: boolean, event: object|null }` shape
- `ON CONFLICT DO NOTHING` handles idempotency at the DB level
- `SUM()` computed in SQL, not JavaScript
- Events query capped with `LIMIT 50`
- Pool creation inside `useFactory` so importing the module in tests doesn't create a real DB connection
- Duplicate release version returns `409 Conflict` instead of raw Postgres error
- `updateWorkItem` and `transitionWorkItem` re-fetch via `getWorkItem()` to return consistent shape with QA counts

## Frontend Design

**Staying with plain CSS** — Extended `globals.css` patterns. No Tailwind.

**Pages built:**
- `/pm/it-workspace` — Work items list with search, status/priority filters, "My Work" toggle, create modal
- `/pm/it-workspace/[id]` — Detail with edit modal, status transition buttons, QA checks table with pass/fail actions, add QA modal
- `/pm/releases` — Release cards with status colors, create modal
- `/pm/releases/[id]` — Detail with deploy button, linked items table, link modal with checkbox selection
- `/pm/readiness` — Smart Next Action: analyzes all items and recommends prioritized actions
- `/pm/score` — Score total and event history (existing, updated types)

**Modals over separate pages** — Reduces routing complexity, smoother UX for demo.

**Loading/empty/error states** — Every page handles all three states explicitly.

## Workflow Rules

- **Valid transitions enforced in backend service**, not just frontend
- Forward: backlog → planned → in_progress → qa → ready_for_release → released
- Backward allowed: qa → in_progress, ready_for_release → qa
- **QA readiness rule**: Cannot move to ready_for_release unless >= 1 QA check exists AND all are passed
- **Release deployment rule**: Only ready_for_release items can be linked; deploying cascades linked items to released via DB transaction; cannot deploy same release twice
- **Score idempotency**: UNIQUE constraint on (user_id, action, entity_id) prevents duplicate points via INSERT ... ON CONFLICT DO NOTHING

## Score Events

| Action | Points | Trigger |
| --- | --- | --- |
| Create work item | +1 | POST /work-items |
| Move to QA | +1 | PATCH /work-items/:id/status → qa |
| Complete QA check | +1 | Create or update QA check with status=passed |
| Move to ready_for_release | +2 | PATCH /work-items/:id/status → ready_for_release |
| Deploy release | +3 | PATCH /releases/:id → deployed |

## Creative Feature: Smart Next Action

Analyzes all work items and generates a prioritized list of recommended actions:
- Missing assignee → "Assign someone"
- Backlog items → "Move to Planned"
- In QA with no checks → "Add QA checks"
- Failed QA → "Fix failed checks"
- All QA passed → "Move to Ready for Release"
- Overdue items → "Take action"
- Due soon → "Prioritize"

Actions sorted by priority (high → medium → low) with color-coded borders.

## Tradeoffs

- **Raw SQL over ORM**: More manual work but no extra dependency, full control, matches starter
- **No pagination**: LIMIT 100 on work items, LIMIT 50 on score events — sufficient for demo scale
- **Modals over separate routes**: Less "proper" but faster to build and demo
- **No WebSockets**: Simple REST + refetch after mutations
- **N+1 in linkWorkItems**: Individual queries per item for validation and insertion. Acceptable for demo scale.
- **Deploy uses DB transaction**: Ensures release status and work item statuses update atomically
- **Re-fetch after update/transition**: Extra query but ensures consistent response shape with QA aggregate counts

## Locking Rules

After user review, added locking behavior:
- **Released work items**: Cannot be edited, deleted, or have QA checks modified. Backend rejects with 400 error. Frontend hides edit/delete/QA action buttons.
- **Deployed releases**: Cannot be modified, deleted, or have items linked/unlinked. Frontend hides all mutation buttons.
- **Frontend does not show "Released" as a manual transition target** — items only become released through the deploy cascade flow.

## Input Validation

- All text inputs are `.trim()`ed on both frontend (before submit) and backend (in service methods — create and update)
- Empty-after-trim titles, test titles, and versions are rejected with descriptive error messages
- Frontend shows validation error before even calling the API
- Score action/entityId are trimmed in `score.service.ts`
- Filter query params for status/priority are validated against known enum values — invalid values return 400 instead of silently returning empty results
- `TransitionDto` only accepts statuses up to `ready_for_release` — `released` is not a valid manual transition target (only happens via deploy cascade)
- QA checks require `expectedResult`, `actualResult`, and `tester` — these are not optional because a quality check without knowing what's expected, what happened, and who tested is not meaningful. Only `notes` and `status` (defaults to pending) remain optional
- All date fields (due date, release date) reject past dates — validated on backend with timezone-safe local midnight comparison, and on frontend with `min={today}` on date inputs. Today's date is allowed, only strictly past dates are rejected
- Score awards use `tryAward()` — wrapped in try/catch so a score DB error doesn't crash the main operation
- Empty releases cannot be deployed — must have at least one linked work item
- Deployed releases are fully locked — no field updates, no linking/unlinking, no re-deploy

## Unfinished Work

- Frontend tests (backend has 15 integration tests)
- Real user management (single hardcoded user)
- Pagination with cursor/offset
- WebSocket notifications for real-time updates
- Audit trail / history of status changes
