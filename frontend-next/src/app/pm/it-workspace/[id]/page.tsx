'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, WorkItem, QaCheck } from '@/lib/api';

const TRANSITIONS: Record<string, string[]> = {
  backlog: ['planned'],
  planned: ['in_progress'],
  in_progress: ['qa'],
  qa: ['ready_for_release', 'in_progress'],
  ready_for_release: ['qa'],
  released: [],
};

const STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog', planned: 'Planned', in_progress: 'In Progress',
  qa: 'QA', ready_for_release: 'Ready for Release', released: 'Released',
};

export default function WorkItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<WorkItem | null>(null);
  const [checks, setChecks] = useState<QaCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [showQaForm, setShowQaForm] = useState(false);

  const numId = Number(id);

  const load = async () => {
    try {
      const [i, c] = await Promise.all([api.workItem(numId), api.qaChecks(numId)]);
      setItem(i);
      setChecks(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const transition = async (status: string) => {
    setError('');
    try {
      const updated = await api.transitionWorkItem(numId, status);
      setItem(updated);
      const refreshedChecks = await api.qaChecks(numId);
      setChecks(refreshedChecks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition failed');
    }
  };

  const handleDelete = async () => {
    if (!confirm('Delete this work item?')) return;
    try {
      await api.deleteWorkItem(numId);
      router.push('/pm/it-workspace');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  if (loading) return <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>Loading...</div>;
  if (!item) return <div className="card error">{error || 'Not found'}</div>;

  const allowed = TRANSITIONS[item.status] ?? [];
  const isReleased = item.status === 'released';

  return (
    <section>
      <button onClick={() => router.push('/pm/it-workspace')}
        style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 0, marginBottom: 14, fontSize: 13 }}>
        ← Back to list
      </button>

      {error && <div className="card error" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <div className="eyebrow" style={{ textTransform: 'capitalize' }}>{item.type} · {item.priority} priority</div>
            <h1 style={{ margin: '4px 0 6px', fontSize: 20 }}>{item.title}</h1>
            <p style={{ margin: 0, fontSize: 13 }}>{item.description || 'No description provided.'}</p>
          </div>
          {!isReleased && (
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>Edit</button>
              <button className="btn btn-danger btn-sm" onClick={handleDelete}>Delete</button>
            </div>
          )}
        </div>

        <div className="detail-grid">
          <div>
            <div className="detail-label">Status</div>
            <span className={`badge badge-${item.status}`}>{STATUS_LABELS[item.status]}</span>
          </div>
          <div>
            <div className="detail-label">Assignee</div>
            <span style={{ color: item.assignee ? 'inherit' : 'var(--muted)' }}>{item.assignee ?? 'Unassigned'}</span>
          </div>
          <div>
            <div className="detail-label">Due Date</div>
            <span style={{ color: item.dueDate ? 'inherit' : 'var(--muted)' }}>{item.dueDate ? new Date(item.dueDate).toLocaleDateString() : '—'}</span>
          </div>
          <div>
            <div className="detail-label">Created By</div>
            {item.createdBy}
          </div>
          <div>
            <div className="detail-label">QA Progress</div>
            {item.qaTotal > 0
              ? <span style={{ fontWeight: 600, color: item.qaPassed === item.qaTotal ? 'var(--success)' : 'var(--warning)' }}>
                  {item.qaPassed}/{item.qaTotal} passed
                </span>
              : <span style={{ color: 'var(--muted)' }}>No checks</span>}
          </div>
        </div>

        {allowed.length > 0 && (
          <div style={{ marginTop: 16, display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--muted)' }}>Move to:</span>
            {allowed.map((s) => (
              <button key={s} className="btn btn-secondary btn-sm" onClick={() => transition(s)}>
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        )}

        {isReleased && (
          <div style={{ marginTop: 16, padding: '8px 12px', background: '#f0fdf4', borderRadius: 6, fontSize: 13, color: '#15803d', fontWeight: 600 }}>
            This item has been released and is now locked.
          </div>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>QA Checks</h2>
          {!isReleased && <button className="btn btn-primary btn-sm" onClick={() => setShowQaForm(true)}>+ Add Check</button>}
        </div>

        {checks.length === 0 ? (
          <div className="empty" style={{ padding: 20, textAlign: 'center', borderRadius: 6 }}>
            <p style={{ margin: 0 }}>No QA checks yet.</p>
          </div>
        ) : (
          <div style={{ overflow: 'hidden', borderRadius: 6 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Status</th>
                  <th>Tester</th>
                  {!isReleased && <th style={{ width: 120 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {checks.map((check) => (
                  <QaCheckRow key={check.id} check={check} workItemId={numId} isReleased={isReleased} onUpdated={load} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showQaForm && (
        <QaCheckModal workItemId={numId} onClose={() => setShowQaForm(false)} onCreated={() => { setShowQaForm(false); load(); }} />
      )}

      {editing && (
        <EditModal item={item} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
      )}
    </section>
  );
}

function QaCheckRow({ check, workItemId, isReleased, onUpdated }: { check: QaCheck; workItemId: number; isReleased: boolean; onUpdated: () => void }) {
  const [error, setError] = useState('');

  const updateStatus = async (status: string) => {
    setError('');
    try {
      await api.updateQaCheck(workItemId, check.id, { status } as any);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async () => {
    if (!confirm('Delete this QA check?')) return;
    try {
      await api.deleteQaCheck(workItemId, check.id);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <tr>
      <td>
        <div style={{ fontWeight: 600 }}>{check.testTitle}</div>
        {check.expectedResult && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Expected: {check.expectedResult}</div>}
        {check.actualResult && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Actual: {check.actualResult}</div>}
        {check.notes && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Notes: {check.notes}</div>}
      </td>
      <td><span className={`badge badge-${check.status}`}>{check.status}</span></td>
      <td style={{ color: check.tester ? 'inherit' : 'var(--muted)' }}>{check.tester ?? '—'}</td>
      {!isReleased && (
        <td>
          <div style={{ display: 'flex', gap: 4 }}>
            {check.status !== 'passed' && (
              <button className="btn btn-success btn-xs" onClick={() => updateStatus('passed')}>Pass</button>
            )}
            {check.status !== 'failed' && (
              <button className="btn btn-danger btn-xs" onClick={() => updateStatus('failed')}>Fail</button>
            )}
            <button className="btn btn-outline btn-xs" onClick={handleDelete}>Delete</button>
          </div>
          {error && <div className="error" style={{ fontSize: 11, marginTop: 3 }}>{error}</div>}
        </td>
      )}
    </tr>
  );
}

function QaCheckModal({ workItemId, onClose, onCreated }: { workItemId: number; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ testTitle: '', expectedResult: '', actualResult: '', tester: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.testTitle.trim()) { setError('Test title cannot be empty'); return; }
    if (!form.expectedResult.trim()) { setError('Expected result cannot be empty'); return; }
    if (!form.actualResult.trim()) { setError('Actual result cannot be empty'); return; }
    if (!form.tester.trim()) { setError('Tester cannot be empty'); return; }
    setSaving(true);
    setError('');
    try {
      await api.createQaCheck(workItemId, {
        testTitle: form.testTitle.trim(),
        expectedResult: form.expectedResult.trim(),
        actualResult: form.actualResult.trim(),
        tester: form.tester.trim(),
        notes: form.notes.trim() || undefined,
      } as any);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form onSubmit={submit} className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0, fontSize: 16 }}>New QA Check</h2>
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label>Test Title *</label>
          <input required value={form.testTitle} onChange={(e) => setForm({ ...form, testTitle: e.target.value })} />
        </div>
        <div className="field">
          <label>Expected Result *</label>
          <input required value={form.expectedResult} onChange={(e) => setForm({ ...form, expectedResult: e.target.value })} />
        </div>
        <div className="field">
          <label>Actual Result *</label>
          <input required value={form.actualResult} onChange={(e) => setForm({ ...form, actualResult: e.target.value })} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Tester *</label>
            <input required value={form.tester} onChange={(e) => setForm({ ...form, tester: e.target.value })} />
          </div>
          <div className="field">
            <label>Notes</label>
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add Check'}</button>
        </div>
      </form>
    </div>
  );
}

function EditModal({ item, onClose, onSaved }: { item: WorkItem; onClose: () => void; onSaved: () => void }) {
  const today = new Date().toISOString().split('T')[0];
  const [form, setForm] = useState({
    title: item.title,
    description: item.description ?? '',
    type: item.type,
    priority: item.priority,
    assignee: item.assignee ?? '',
    dueDate: item.dueDate ? item.dueDate.split('T')[0] : '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { setError('Title cannot be empty'); return; }
    setSaving(true);
    setError('');
    try {
      await api.updateWorkItem(item.id, {
        ...form,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        assignee: form.assignee.trim() || undefined,
        dueDate: form.dueDate || undefined,
      } as any);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form onSubmit={submit} className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Edit Work Item</h2>
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label>Title *</label>
          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </div>
        <div className="field">
          <label>Description</label>
          <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={{ resize: 'vertical' }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Type</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="feature">Feature</option>
              <option value="bug">Bug</option>
              <option value="improvement">Improvement</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
          <div className="field">
            <label>Priority</label>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Assignee</label>
            <input value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })} />
          </div>
          <div className="field">
            <label>Due Date</label>
            <input type="date" min={today} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}
