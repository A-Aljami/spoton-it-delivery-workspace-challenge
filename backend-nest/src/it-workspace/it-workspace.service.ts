import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type { RequestUser } from '../common/request-user';

const VALID_TRANSITIONS: Record<string, string[]> = {
  backlog: ['planned'],
  planned: ['in_progress'],
  in_progress: ['qa'],
  qa: ['ready_for_release', 'in_progress'],
  ready_for_release: ['qa'],
  released: [],
};

const VALID_STATUSES = ['backlog', 'planned', 'in_progress', 'qa', 'ready_for_release', 'released'];
const VALID_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

function validateDateNotInPast(dateStr: string, fieldName: string) {
  const match = dateStr.split('T')[0].match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new BadRequestException(`${fieldName} has an invalid date format`);
  }
  const [, ys, ms, ds] = match;
  const date = new Date(Number(ys), Number(ms) - 1, Number(ds));
  if (isNaN(date.getTime())) {
    throw new BadRequestException(`${fieldName} has an invalid date`);
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date.getTime() < today.getTime()) {
    throw new BadRequestException(`${fieldName} cannot be in the past`);
  }
}

@Injectable()
export class ItWorkspaceService {
  constructor(@Inject(DATABASE_POOL) private readonly db: Pool) {}

  async summary() {
    const { rows } = await this.db.query(
      `SELECT
         (SELECT COUNT(*) FROM work_items)::int AS "workItems",
         (SELECT COUNT(*) FROM qa_checks)::int AS "qaChecks",
         (SELECT COUNT(*) FROM releases)::int AS "releases"`,
    );
    return { counts: rows[0] };
  }

  async createWorkItem(
    data: {
      title: string;
      description?: string;
      type: string;
      priority: string;
      assignee?: string;
      dueDate?: string;
    },
    user: RequestUser,
  ) {
    const title = data.title.trim();
    if (!title) throw new BadRequestException('Title cannot be empty');
    const assignee = data.assignee?.trim() || null;
    const description = data.description?.trim() || null;
    if (data.dueDate) validateDateNotInPast(data.dueDate, 'Due date');

    const { rows } = await this.db.query(
      `INSERT INTO work_items (title, description, type, priority, assignee, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, description, type, status, priority, assignee,
                 due_date AS "dueDate", created_by AS "createdBy",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [title, description, data.type, data.priority, assignee, data.dueDate ?? null, user.name],
    );
    return rows[0];
  }

  async listWorkItems(filters: {
    status?: string;
    priority?: string;
    assignee?: string;
    search?: string;
    myWork?: string;
    user?: RequestUser;
  }) {
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (filters.status) {
      if (!VALID_STATUSES.includes(filters.status)) {
        throw new BadRequestException(`Invalid status filter: ${filters.status}`);
      }
      conditions.push(`w.status = $${idx++}`);
      params.push(filters.status);
    }
    if (filters.priority) {
      if (!VALID_PRIORITIES.includes(filters.priority)) {
        throw new BadRequestException(`Invalid priority filter: ${filters.priority}`);
      }
      conditions.push(`w.priority = $${idx++}`);
      params.push(filters.priority);
    }
    if (filters.assignee) {
      conditions.push(`w.assignee ILIKE $${idx++}`);
      params.push(`%${filters.assignee}%`);
    }
    if (filters.search) {
      conditions.push(`(w.title ILIKE $${idx} OR w.description ILIKE $${idx})`);
      params.push(`%${filters.search}%`);
      idx++;
    }
    if (filters.myWork === 'true' && filters.user) {
      conditions.push(`w.assignee = $${idx++}`);
      params.push(filters.user.name);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await this.db.query(
      `SELECT w.id, w.title, w.description, w.type, w.status, w.priority, w.assignee,
              w.due_date AS "dueDate", w.created_by AS "createdBy",
              w.created_at AS "createdAt", w.updated_at AS "updatedAt",
              COUNT(q.id)::int AS "qaTotal",
              COUNT(q.id) FILTER (WHERE q.status = 'passed')::int AS "qaPassed",
              COUNT(q.id) FILTER (WHERE q.status = 'failed')::int AS "qaFailed"
       FROM work_items w
       LEFT JOIN qa_checks q ON q.work_item_id = w.id
       ${where}
       GROUP BY w.id
       ORDER BY w.created_at DESC
       LIMIT 100`,
      params,
    );
    return rows;
  }

  async getWorkItem(id: number) {
    const { rows } = await this.db.query(
      `SELECT w.id, w.title, w.description, w.type, w.status, w.priority, w.assignee,
              w.due_date AS "dueDate", w.created_by AS "createdBy",
              w.created_at AS "createdAt", w.updated_at AS "updatedAt",
              COUNT(q.id)::int AS "qaTotal",
              COUNT(q.id) FILTER (WHERE q.status = 'passed')::int AS "qaPassed",
              COUNT(q.id) FILTER (WHERE q.status = 'failed')::int AS "qaFailed"
       FROM work_items w
       LEFT JOIN qa_checks q ON q.work_item_id = w.id
       WHERE w.id = $1
       GROUP BY w.id`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException('Work item not found');
    return rows[0];
  }

  async updateWorkItem(id: number, data: {
    title?: string;
    description?: string;
    type?: string;
    priority?: string;
    assignee?: string;
    dueDate?: string;
  }) {
    const existing = await this.getWorkItem(id);
    if (existing.status === 'released') {
      throw new BadRequestException('Cannot edit a released work item');
    }

    const fields: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (data.title !== undefined) {
      const title = data.title.trim();
      if (!title) throw new BadRequestException('Title cannot be empty');
      fields.push(`title = $${idx++}`); params.push(title);
    }
    if (data.description !== undefined) { fields.push(`description = $${idx++}`); params.push(data.description.trim() || null); }
    if (data.type !== undefined) { fields.push(`type = $${idx++}`); params.push(data.type); }
    if (data.priority !== undefined) { fields.push(`priority = $${idx++}`); params.push(data.priority); }
    if (data.assignee !== undefined) { fields.push(`assignee = $${idx++}`); params.push(data.assignee.trim() || null); }
    if (data.dueDate !== undefined) {
      if (data.dueDate) validateDateNotInPast(data.dueDate, 'Due date');
      fields.push(`due_date = $${idx++}`); params.push(data.dueDate || null);
    }

    if (fields.length === 0) return existing;

    fields.push(`updated_at = NOW()`);

    await this.db.query(
      `UPDATE work_items SET ${fields.join(', ')} WHERE id = $${idx}`,
      [...params, id],
    );
    return this.getWorkItem(id);
  }

  async transitionWorkItem(id: number, newStatus: string) {
    const item = await this.getWorkItem(id);
    const allowed = VALID_TRANSITIONS[item.status];

    if (!allowed || !allowed.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot transition from '${item.status}' to '${newStatus}'. Allowed: ${allowed?.join(', ') || 'none'}`,
      );
    }

    if (newStatus === 'ready_for_release') {
      const { rows } = await this.db.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'passed')::int AS passed
         FROM qa_checks WHERE work_item_id = $1`,
        [id],
      );
      const { total, passed } = rows[0];
      if (total === 0) {
        throw new BadRequestException('Cannot move to ready_for_release: no QA checks exist');
      }
      if (passed < total) {
        throw new BadRequestException('Cannot move to ready_for_release: not all QA checks have passed');
      }
    }

    await this.db.query(
      `UPDATE work_items SET status = $1, updated_at = NOW() WHERE id = $2`,
      [newStatus, id],
    );
    return this.getWorkItem(id);
  }

  async deleteWorkItem(id: number) {
    const item = await this.getWorkItem(id);
    if (item.status === 'released') {
      throw new BadRequestException('Cannot delete a released work item');
    }
    await this.db.query(`DELETE FROM work_items WHERE id = $1`, [id]);
    return { deleted: true };
  }

  // --- QA Checks ---

  async listQaChecks(workItemId: number) {
    await this.getWorkItem(workItemId);
    const { rows } = await this.db.query(
      `SELECT id, work_item_id AS "workItemId", test_title AS "testTitle",
              expected_result AS "expectedResult", actual_result AS "actualResult",
              status, tester, notes,
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM qa_checks WHERE work_item_id = $1 ORDER BY created_at DESC`,
      [workItemId],
    );
    return rows;
  }

  async createQaCheck(workItemId: number, data: {
    testTitle: string;
    expectedResult: string;
    actualResult: string;
    status?: string;
    tester: string;
    notes?: string;
  }) {
    const item = await this.getWorkItem(workItemId);
    if (item.status === 'released') {
      throw new BadRequestException('Cannot add QA checks to a released work item');
    }
    const testTitle = data.testTitle.trim();
    if (!testTitle) throw new BadRequestException('Test title cannot be empty');
    const expectedResult = data.expectedResult.trim();
    if (!expectedResult) throw new BadRequestException('Expected result cannot be empty');
    const actualResult = data.actualResult.trim();
    if (!actualResult) throw new BadRequestException('Actual result cannot be empty');
    const tester = data.tester.trim();
    if (!tester) throw new BadRequestException('Tester cannot be empty');

    const { rows } = await this.db.query(
      `INSERT INTO qa_checks (work_item_id, test_title, expected_result, actual_result, status, tester, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, work_item_id AS "workItemId", test_title AS "testTitle",
                 expected_result AS "expectedResult", actual_result AS "actualResult",
                 status, tester, notes,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [workItemId, testTitle, expectedResult, actualResult,
       data.status ?? 'pending', tester, data.notes?.trim() || null],
    );
    return rows[0];
  }

  async updateQaCheck(workItemId: number, checkId: number, data: {
    testTitle?: string;
    expectedResult?: string;
    actualResult?: string;
    status?: string;
    tester?: string;
    notes?: string;
  }) {
    const item = await this.getWorkItem(workItemId);
    if (item.status === 'released') {
      throw new BadRequestException('Cannot modify QA checks on a released work item');
    }

    const fields: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (data.testTitle !== undefined) {
      const testTitle = data.testTitle.trim();
      if (!testTitle) throw new BadRequestException('Test title cannot be empty');
      fields.push(`test_title = $${idx++}`); params.push(testTitle);
    }
    if (data.expectedResult !== undefined) {
      const val = data.expectedResult.trim();
      if (!val) throw new BadRequestException('Expected result cannot be empty');
      fields.push(`expected_result = $${idx++}`); params.push(val);
    }
    if (data.actualResult !== undefined) {
      const val = data.actualResult.trim();
      if (!val) throw new BadRequestException('Actual result cannot be empty');
      fields.push(`actual_result = $${idx++}`); params.push(val);
    }
    if (data.status !== undefined) { fields.push(`status = $${idx++}`); params.push(data.status); }
    if (data.tester !== undefined) {
      const val = data.tester.trim();
      if (!val) throw new BadRequestException('Tester cannot be empty');
      fields.push(`tester = $${idx++}`); params.push(val);
    }
    if (data.notes !== undefined) { fields.push(`notes = $${idx++}`); params.push(data.notes.trim() || null); }

    if (fields.length === 0) throw new BadRequestException('No fields to update');

    fields.push(`updated_at = NOW()`);

    const { rows } = await this.db.query(
      `UPDATE qa_checks SET ${fields.join(', ')}
       WHERE id = $${idx} AND work_item_id = $${idx + 1}
       RETURNING id, work_item_id AS "workItemId", test_title AS "testTitle",
                 expected_result AS "expectedResult", actual_result AS "actualResult",
                 status, tester, notes,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [...params, checkId, workItemId],
    );
    if (rows.length === 0) throw new NotFoundException('QA check not found');
    return rows[0];
  }

  async deleteQaCheck(workItemId: number, checkId: number) {
    const item = await this.getWorkItem(workItemId);
    if (item.status === 'released') {
      throw new BadRequestException('Cannot delete QA checks on a released work item');
    }
    const { rowCount } = await this.db.query(
      `DELETE FROM qa_checks WHERE id = $1 AND work_item_id = $2`,
      [checkId, workItemId],
    );
    if (rowCount === 0) throw new NotFoundException('QA check not found');
    return { deleted: true };
  }

  // --- Releases ---

  async listReleases() {
    const { rows } = await this.db.query(
      `SELECT r.id, r.version, r.release_date AS "releaseDate", r.summary,
              r.deployment_status AS "deploymentStatus",
              r.created_at AS "createdAt", r.updated_at AS "updatedAt",
              COUNT(rw.work_item_id)::int AS "workItemCount"
       FROM releases r
       LEFT JOIN release_work_items rw ON rw.release_id = r.id
       GROUP BY r.id
       ORDER BY r.created_at DESC`,
    );
    return rows;
  }

  async createRelease(data: {
    version: string;
    releaseDate?: string;
    summary?: string;
  }) {
    const version = data.version.trim();
    if (!version) throw new BadRequestException('Version cannot be empty');
    if (data.releaseDate) validateDateNotInPast(data.releaseDate, 'Release date');

    try {
      const { rows } = await this.db.query(
        `INSERT INTO releases (version, release_date, summary)
         VALUES ($1, $2, $3)
         RETURNING id, version, release_date AS "releaseDate", summary,
                   deployment_status AS "deploymentStatus",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [version, data.releaseDate ?? null, data.summary?.trim() || null],
      );
      return rows[0];
    } catch (err: any) {
      if (err.code === '23505') {
        throw new ConflictException(`Release version "${version}" already exists`);
      }
      throw err;
    }
  }

  async getRelease(id: number) {
    const { rows: releaseRows } = await this.db.query(
      `SELECT id, version, release_date AS "releaseDate", summary,
              deployment_status AS "deploymentStatus",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM releases WHERE id = $1`,
      [id],
    );
    if (releaseRows.length === 0) throw new NotFoundException('Release not found');

    const { rows: itemRows } = await this.db.query(
      `SELECT w.id, w.title, w.status, w.priority, w.type, w.assignee
       FROM work_items w
       JOIN release_work_items rw ON rw.work_item_id = w.id
       WHERE rw.release_id = $1
       ORDER BY w.title`,
      [id],
    );

    return { ...releaseRows[0], workItems: itemRows };
  }

  async updateRelease(id: number, data: {
    version?: string;
    releaseDate?: string;
    summary?: string;
    deploymentStatus?: string;
  }) {
    const release = await this.getRelease(id);

    if (release.deploymentStatus === 'deployed') {
      throw new BadRequestException('Cannot modify a deployed release');
    }

    if (data.deploymentStatus === 'deployed') {
      return this.deployRelease(id);
    }

    const fields: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (data.version !== undefined) {
      const version = data.version.trim();
      if (!version) throw new BadRequestException('Version cannot be empty');
      fields.push(`version = $${idx++}`); params.push(version);
    }
    if (data.releaseDate !== undefined) {
      if (data.releaseDate) validateDateNotInPast(data.releaseDate, 'Release date');
      fields.push(`release_date = $${idx++}`); params.push(data.releaseDate || null);
    }
    if (data.summary !== undefined) { fields.push(`summary = $${idx++}`); params.push(data.summary.trim() || null); }
    if (data.deploymentStatus !== undefined) { fields.push(`deployment_status = $${idx++}`); params.push(data.deploymentStatus); }

    if (fields.length === 0) return release;

    fields.push(`updated_at = NOW()`);

    await this.db.query(
      `UPDATE releases SET ${fields.join(', ')} WHERE id = $${idx}`,
      [...params, id],
    );
    return this.getRelease(id);
  }

  async linkWorkItems(releaseId: number, workItemIds: number[]) {
    const release = await this.getRelease(releaseId);
    if (release.deploymentStatus === 'deployed') {
      throw new BadRequestException('Cannot modify a deployed release');
    }

    for (const itemId of workItemIds) {
      const item = await this.getWorkItem(itemId);
      if (item.status !== 'ready_for_release') {
        throw new BadRequestException(
          `Work item "${item.title}" (id: ${itemId}) is not ready_for_release (current: ${item.status})`,
        );
      }
      const { rows: existingLink } = await this.db.query(
        `SELECT r.version FROM release_work_items rw JOIN releases r ON r.id = rw.release_id
         WHERE rw.work_item_id = $1 AND rw.release_id != $2`,
        [itemId, releaseId],
      );
      if (existingLink.length > 0) {
        throw new BadRequestException(
          `Work item "${item.title}" is already linked to release ${existingLink[0].version}`,
        );
      }
    }

    for (const itemId of workItemIds) {
      await this.db.query(
        `INSERT INTO release_work_items (release_id, work_item_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [releaseId, itemId],
      );
    }

    return this.getRelease(releaseId);
  }

  async unlinkWorkItem(releaseId: number, workItemId: number) {
    const release = await this.getRelease(releaseId);
    if (release.deploymentStatus === 'deployed') {
      throw new BadRequestException('Cannot modify a deployed release');
    }

    const { rowCount } = await this.db.query(
      `DELETE FROM release_work_items WHERE release_id = $1 AND work_item_id = $2`,
      [releaseId, workItemId],
    );
    if (rowCount === 0) throw new NotFoundException('Work item not linked to this release');
    return this.getRelease(releaseId);
  }

  private async deployRelease(releaseId: number) {
    const { rows: linkedCheck } = await this.db.query(
      `SELECT COUNT(*)::int AS count FROM release_work_items WHERE release_id = $1`,
      [releaseId],
    );
    if (linkedCheck[0].count === 0) {
      throw new BadRequestException('Cannot deploy a release with no linked work items');
    }

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `UPDATE releases SET deployment_status = 'deployed', updated_at = NOW() WHERE id = $1`,
        [releaseId],
      );

      await client.query(
        `UPDATE work_items SET status = 'released', updated_at = NOW()
         WHERE id IN (SELECT work_item_id FROM release_work_items WHERE release_id = $1)`,
        [releaseId],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return this.getRelease(releaseId);
  }

  async deleteRelease(id: number) {
    const release = await this.getRelease(id);
    if (release.deploymentStatus === 'deployed') {
      throw new BadRequestException('Cannot delete a deployed release');
    }
    await this.db.query(`DELETE FROM releases WHERE id = $1`, [id]);
    return { deleted: true };
  }
}
