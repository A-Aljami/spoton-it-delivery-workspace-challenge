-- ============================================
-- SpotOn IT Delivery Workspace — Database Setup
-- Run once: psql -h localhost -U postgres -d spoton_challenge -f setup-db.sql
-- ============================================

-- 1) WORK ITEMS
-- This is the main table. Every feature, bug, improvement, or maintenance task is a row here.
CREATE TABLE IF NOT EXISTS work_items (
  id            SERIAL PRIMARY KEY,            -- auto-incrementing unique ID
  title         VARCHAR(255) NOT NULL,          -- short title like "Fix login bug"
  description   TEXT,                           -- longer details about the work
  type          VARCHAR(20) NOT NULL            -- feature | bug | improvement | maintenance
                CHECK (type IN ('feature', 'bug', 'improvement', 'maintenance')),
  status        VARCHAR(20) NOT NULL DEFAULT 'backlog'  -- where it is in the workflow
                CHECK (status IN ('backlog', 'planned', 'in_progress', 'qa', 'ready_for_release', 'released')),
  priority      VARCHAR(10) NOT NULL DEFAULT 'medium'   -- how urgent
                CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee      VARCHAR(100),                   -- who's working on it (free text for now)
  due_date      DATE,                           -- target completion date
  created_by    VARCHAR(100) NOT NULL,          -- who created it (from JWT user)
  created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 2) QA CHECKS
-- Each work item can have multiple QA checks. A tester adds these to verify the work is correct.
-- The FK (foreign key) means: if the work item is deleted, its QA checks are deleted too (CASCADE).
CREATE TABLE IF NOT EXISTS qa_checks (
  id              SERIAL PRIMARY KEY,
  work_item_id    INTEGER NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  test_title      VARCHAR(255) NOT NULL,        -- what is being tested
  expected_result TEXT,                          -- what should happen
  actual_result   TEXT,                          -- what actually happened
  status          VARCHAR(10) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'passed', 'failed')),
  tester          VARCHAR(100),                  -- who ran the test
  notes           TEXT,                          -- optional extra context
  created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 3) RELEASES
-- A release groups work items that ship together, like "v1.2.0".
CREATE TABLE IF NOT EXISTS releases (
  id                SERIAL PRIMARY KEY,
  version           VARCHAR(50) NOT NULL UNIQUE,  -- e.g. "v1.2.0" — must be unique
  release_date      DATE,                          -- planned or actual date
  summary           TEXT,                          -- short description of what's in this release
  deployment_status VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (deployment_status IN ('draft', 'scheduled', 'deployed', 'rolled_back')),
  created_at        TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 4) RELEASE ↔ WORK ITEMS (join table)
-- This connects releases to work items. Many-to-many: one release has many items,
-- and an item could theoretically be in multiple releases.
-- The PRIMARY KEY on (release_id, work_item_id) prevents linking the same item twice.
CREATE TABLE IF NOT EXISTS release_work_items (
  release_id    INTEGER NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  work_item_id  INTEGER NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  PRIMARY KEY (release_id, work_item_id)
);

-- 5) SCORE EVENTS
-- Tracks points earned from engineering actions.
-- The UNIQUE constraint on (user_id, action, entity_id) prevents duplicate points
-- for the same action on the same entity (e.g. can't get "deploy" points twice for the same release).
CREATE TABLE IF NOT EXISTS score_events (
  id          SERIAL PRIMARY KEY,
  user_id     VARCHAR(100) NOT NULL,            -- which user earned points
  action      VARCHAR(100) NOT NULL,            -- what they did (e.g. "create_work_item")
  entity_id   VARCHAR(100) NOT NULL,            -- which entity (e.g. work item ID "42")
  points      INTEGER NOT NULL,                 -- how many points
  created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, action, entity_id)           -- prevents duplicate scoring
);
