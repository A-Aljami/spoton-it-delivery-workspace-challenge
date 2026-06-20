import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type { RequestUser } from '../common/request-user';

@Injectable()
export class ScoreService {
  constructor(@Inject(DATABASE_POOL) private readonly db: Pool) {}

  async summaryFor(user: RequestUser) {
    const [totalsResult, eventsResult] = await Promise.all([
      this.db.query(
        `SELECT COALESCE(SUM(points), 0) AS total FROM score_events WHERE user_id = $1`,
        [user.id],
      ),
      this.db.query(
        `SELECT id, action, entity_id AS "entityId", points, created_at AS "createdAt"
         FROM score_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [user.id],
      ),
    ]);
    return {
      total: Number(totalsResult.rows[0].total),
      events: eventsResult.rows,
    };
  }

  async award(user: RequestUser, action: string, entityId: string, points: number) {
    const trimmedAction = action.trim();
    const trimmedEntityId = entityId.trim();
    if (!trimmedAction || !trimmedEntityId) {
      return { awarded: false, event: null };
    }
    const { rows } = await this.db.query(
      `INSERT INTO score_events (user_id, action, entity_id, points)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, action, entity_id) DO NOTHING
       RETURNING id, action, entity_id AS "entityId", points, created_at AS "createdAt"`,
      [user.id, trimmedAction, trimmedEntityId, points],
    );
    return {
      awarded: rows.length > 0,
      event: rows[0] ?? null,
    };
  }
}
