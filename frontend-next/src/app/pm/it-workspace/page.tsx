'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, WorkItem } from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog', planned: 'Planned', in_progress: 'In Progress',
  qa: 'QA', ready_for_release: 'Ready', released: 'Released',
};

export default function ItWorkspacePage() {
  const [items, setItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});

  const load = () => {
    setLoading(true);
    api.workItems(filters)
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [filters]);

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="eyebrow">IT Delivery Workspace</div>
          <h1>Work Items</h1>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ New Item</button>
      </div>

      <Filters filters={filters} onChange={setFilters} />

      {error && <div className="card error" style={{ marginBottom: 12 }}>{error}</div>}

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>Loading...</div>
      ) : items.length === 0 ? (
        <div className="card empty" style={{ padding: 28, textAlign: 'center' }}>
          <p style={{ margin: 0 }}>No work items found. Create one to get started.</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Type</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>QA</th>
                <th>Due</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link href={`/pm/it-workspace/${item.id}`} style={{ fontWeight: 600, color: 'var(--navy)' }}>
                      {item.title}
                    </Link>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{item.type}</td>
                  <td><span className={`badge badge-${item.status}`}>{STATUS_LABELS[item.status] ?? item.status}</span></td>
                  <td style={{ textTransform: 'capitalize' }}>
                    <span className={`badge badge-${item.priority === 'urgent' ? 'failed' : item.priority === 'high' ? 'in_progress' : item.priority === 'medium' ? 'planned' : 'backlog'}`}>
                      {item.priority}
                    </span>
                  </td>
                  <td style={{ color: item.assignee ? 'inherit' : 'var(--muted)' }}>{item.assignee ?? 'Unassigned'}</td>
                  <td>
                    {item.qaTotal > 0
                      ? <span style={{ fontWeight: 600, color: item.qaPassed === item.qaTotal ? 'var(--success)' : 'var(--warning)' }}>
                          {item.qaPassed}/{item.qaTotal}
                        </span>
                      : <span style={{ color: 'var(--muted)' }}>—</span>}
                  </td>
                  <td style={{ color: item.dueDate ? 'inherit' : 'var(--muted)' }}>
                    {item.dueDate ? new Date(item.dueDate).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <CreateModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </section>
  );
}

function Filters({ filters, onChange }: { filters: Record<string, string>; onChange: (f: Record<string, string>) => void }) {
  const set = (key: string, value: string) => onChange({ ...filters, [key]: value });

  return (
    <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      <input
        placeholder="Search..."
        value={filters.search ?? ''}
        onChange={(e) => set('search', e.target.value)}
        className="field"
        style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px', minWidth: 180, fontSize: 13 }}
      />
      <select value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)}
        style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px', fontSize: 13 }}>
        <option value="">All Statuses</option>
        {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <select value={filters.priority ?? ''} onChange={(e) => set('priority', e.target.value)}
        style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px', fontSize: 13 }}>
        <option value="">All Priorities</option>
        <option value="urgent">Urgent</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
        <input type="checkbox" checked={filters.myWork === 'true'} onChange={(e) => set('myWork', e.target.checked ? 'true' : '')} />
        My Work
      </label>
    </div>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const today = new Date().toISOString().split('T')[0];
  const [form, setForm] = useState({ title: '', description: '', type: 'feature', priority: 'medium', assignee: '', dueDate: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { setError('Title cannot be empty'); return; }
    setSaving(true);
    setError('');
    try {
      await api.createWorkItem({
        ...form,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        assignee: form.assignee.trim() || undefined,
        dueDate: form.dueDate || undefined,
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
        <h2 style={{ margin: 0 }}>New Work Item</h2>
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
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create'}</button>
        </div>
      </form>
    </div>
  );
}
