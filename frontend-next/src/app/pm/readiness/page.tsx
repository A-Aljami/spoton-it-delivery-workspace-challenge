'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, WorkItem } from '@/lib/api';

type Action = {
  item: WorkItem;
  action: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
};

function getNextActions(items: WorkItem[]): Action[] {
  const actions: Action[] = [];

  for (const item of items) {
    if (item.status === 'released') continue;

    if (!item.assignee) {
      actions.push({
        item,
        action: 'Assign someone',
        reason: 'No one is responsible for this work item',
        priority: item.status === 'in_progress' ? 'high' : 'medium',
      });
    }

    if (item.status === 'backlog') {
      actions.push({
        item,
        action: 'Move to Planned',
        reason: 'Item is sitting in backlog — decide if it should be planned',
        priority: item.priority === 'urgent' ? 'high' : 'low',
      });
    }

    if (item.status === 'planned') {
      actions.push({
        item,
        action: 'Start development',
        reason: 'Item is planned but no one has started working on it',
        priority: item.priority === 'urgent' || item.priority === 'high' ? 'high' : 'medium',
      });
    }

    if (item.status === 'in_progress') {
      actions.push({
        item,
        action: 'Move to QA',
        reason: 'Development may be ready for testing',
        priority: 'medium',
      });
    }

    if (item.status === 'qa') {
      if (item.qaTotal === 0) {
        actions.push({
          item,
          action: 'Add QA checks',
          reason: 'Item is in QA but has no test checks defined',
          priority: 'high',
        });
      } else if (item.qaFailed > 0) {
        actions.push({
          item,
          action: 'Fix failed QA checks',
          reason: `${item.qaFailed} QA check(s) failed — needs attention`,
          priority: 'high',
        });
      } else if (item.qaPassed < item.qaTotal) {
        actions.push({
          item,
          action: 'Complete remaining QA checks',
          reason: `${item.qaPassed}/${item.qaTotal} checks passed — ${item.qaTotal - item.qaPassed} still pending`,
          priority: 'medium',
        });
      } else {
        actions.push({
          item,
          action: 'Move to Ready for Release',
          reason: 'All QA checks passed — ready to advance',
          priority: 'high',
        });
      }
    }

    if (item.status === 'ready_for_release') {
      actions.push({
        item,
        action: 'Include in a release',
        reason: 'Item is ready but not yet part of any release',
        priority: 'medium',
      });
    }

    if (item.dueDate) {
      const [y, m, d] = item.dueDate.split('T')[0].split('-').map(Number);
      const due = new Date(y, m - 1, d);
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const daysLeft = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (daysLeft < 0 && item.status !== 'released') {
        actions.push({
          item,
          action: 'Overdue — take action',
          reason: `Due date was ${Math.abs(daysLeft)} day(s) ago`,
          priority: 'high',
        });
      } else if (daysLeft <= 3 && daysLeft >= 0 && item.status !== 'released') {
        actions.push({
          item,
          action: 'Due soon — prioritize',
          reason: `Due in ${daysLeft} day(s)`,
          priority: 'high',
        });
      }
    }
  }

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  actions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  return actions;
}

const PRIORITY_COLORS: Record<string, string> = {
  high: '#b42318',
  medium: '#dc6803',
  low: '#667085',
};

export default function ReadinessPage() {
  const [items, setItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.workItems()
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, []);

  const actions = getNextActions(items);

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="eyebrow">Creative Feature</div>
          <h1>Smart Next Actions</h1>
          <p>Recommended actions based on current work item states.</p>
        </div>
      </div>

      {error && <div className="card error" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <div className="card">Loading...</div>
      ) : actions.length === 0 ? (
        <div className="card empty" style={{ padding: 32, textAlign: 'center' }}>
          <p style={{ margin: 0 }}>No actions needed. Everything looks good!</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {actions.map((a, i) => (
            <Link key={`${a.item.id}-${i}`} href={`/pm/it-workspace/${a.item.id}`} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ cursor: 'pointer', borderLeft: `4px solid ${PRIORITY_COLORS[a.priority]}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{a.action}</div>
                    <div style={{ fontSize: 14, color: 'var(--muted)', marginTop: 2 }}>{a.reason}</div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{a.item.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.item.status} · {a.item.type}</div>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
