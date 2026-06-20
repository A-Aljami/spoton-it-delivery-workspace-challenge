'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Release } from '@/lib/api';

export default function ReleasesPage() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const load = () => {
    setLoading(true);
    api.releases()
      .then(setReleases)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="eyebrow">Release Management</div>
          <h1>Releases</h1>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ New Release</button>
      </div>

      {error && <div className="card error" style={{ marginBottom: 12 }}>{error}</div>}

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>Loading...</div>
      ) : releases.length === 0 ? (
        <div className="card empty" style={{ padding: 28, textAlign: 'center' }}>
          <p style={{ margin: 0 }}>No releases yet.</p>
        </div>
      ) : (
        <div className="grid">
          {releases.map((r) => (
            <Link key={r.id} href={`/pm/releases/${r.id}`} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ cursor: 'pointer', transition: 'border-color .15s' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{r.version}</h3>
                  <span className={`badge badge-${r.deploymentStatus}`}>{r.deploymentStatus}</span>
                </div>
                {r.summary && <p style={{ fontSize: 13, margin: '4px 0 0' }}>{r.summary}</p>}
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>
                  {r.workItemCount ?? 0} work items · {r.releaseDate ? new Date(r.releaseDate).toLocaleDateString() : 'No date'}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {showCreate && <CreateReleaseModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </section>
  );
}

function CreateReleaseModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const today = new Date().toISOString().split('T')[0];
  const [form, setForm] = useState({ version: '', releaseDate: '', summary: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.version.trim()) { setError('Version cannot be empty'); return; }
    setSaving(true);
    setError('');
    try {
      await api.createRelease({
        version: form.version.trim(),
        releaseDate: form.releaseDate || undefined,
        summary: form.summary.trim() || undefined,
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
      <form onSubmit={submit} className="modal" style={{ width: 400 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0, fontSize: 16 }}>New Release</h2>
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label>Version *</label>
          <input required placeholder="v1.0.0" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
        </div>
        <div className="field">
          <label>Release Date</label>
          <input type="date" min={today} value={form.releaseDate} onChange={(e) => setForm({ ...form, releaseDate: e.target.value })} />
        </div>
        <div className="field">
          <label>Summary</label>
          <textarea rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} style={{ resize: 'vertical' }} />
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create'}</button>
        </div>
      </form>
    </div>
  );
}
