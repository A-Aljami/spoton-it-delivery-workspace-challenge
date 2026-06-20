'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, Release, WorkItem } from '@/lib/api';

export default function ReleaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const numId = Number(id);
  const [release, setRelease] = useState<Release | null>(null);
  const [readyItems, setReadyItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLink, setShowLink] = useState(false);

  const load = async () => {
    try {
      const r = await api.release(numId);
      setRelease(r);
      const items = await api.workItems({ status: 'ready_for_release' });
      const linkedIds = new Set((r.workItems ?? []).map((w) => w.id));
      setReadyItems(items.filter((i) => !linkedIds.has(i.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const deploy = async () => {
    if (!confirm('Deploy this release? All linked work items will be marked as released.')) return;
    setError('');
    try {
      await api.updateRelease(numId, { deploymentStatus: 'deployed' } as any);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deploy failed');
    }
  };

  const unlink = async (workItemId: number) => {
    setError('');
    try {
      await api.unlinkWorkItem(numId, workItemId);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlink failed');
    }
  };

  const handleDelete = async () => {
    if (!confirm('Delete this release?')) return;
    try {
      await api.deleteRelease(numId);
      router.push('/pm/releases');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  if (loading) return <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>Loading...</div>;
  if (!release) return <div className="card error">{error || 'Not found'}</div>;

  const isDeployed = release.deploymentStatus === 'deployed';

  return (
    <section>
      <button onClick={() => router.push('/pm/releases')}
        style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 0, marginBottom: 14, fontSize: 13 }}>
        ← Back to releases
      </button>

      {error && <div className="card error" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div>
            <div className="eyebrow">Release</div>
            <h1 style={{ margin: '4px 0 6px', fontSize: 20 }}>{release.version}</h1>
            {release.summary && <p style={{ margin: 0, fontSize: 13 }}>{release.summary}</p>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {!isDeployed && (
              <>
                <button className="btn btn-primary btn-sm" onClick={deploy}>Deploy</button>
                <button className="btn btn-danger btn-sm" onClick={handleDelete}>Delete</button>
              </>
            )}
          </div>
        </div>
        <div className="detail-grid">
          <div>
            <div className="detail-label">Status</div>
            <span className={`badge badge-${release.deploymentStatus}`}>{release.deploymentStatus}</span>
          </div>
          <div>
            <div className="detail-label">Release Date</div>
            <span style={{ color: release.releaseDate ? 'inherit' : 'var(--muted)' }}>
              {release.releaseDate ? new Date(release.releaseDate).toLocaleDateString() : '—'}
            </span>
          </div>
          <div>
            <div className="detail-label">Work Items</div>
            {release.workItems?.length ?? 0}
          </div>
        </div>

        {isDeployed && (
          <div style={{ marginTop: 16, padding: '8px 12px', background: '#f0fdf4', borderRadius: 6, fontSize: 13, color: '#15803d', fontWeight: 600 }}>
            This release has been deployed and is now locked.
          </div>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Linked Work Items</h2>
          {!isDeployed && <button className="btn btn-primary btn-sm" onClick={() => setShowLink(true)}>+ Link Items</button>}
        </div>

        {(release.workItems ?? []).length === 0 ? (
          <div className="empty" style={{ padding: 20, textAlign: 'center', borderRadius: 6 }}>
            <p style={{ margin: 0 }}>No work items linked yet.</p>
          </div>
        ) : (
          <div style={{ overflow: 'hidden', borderRadius: 6 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Priority</th>
                  <th>Status</th>
                  {!isDeployed && <th style={{ width: 80 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {(release.workItems ?? []).map((w) => (
                  <tr key={w.id}>
                    <td style={{ fontWeight: 600 }}>{w.title}</td>
                    <td style={{ textTransform: 'capitalize' }}>{w.type}</td>
                    <td style={{ textTransform: 'capitalize' }}>{w.priority}</td>
                    <td><span className={`badge badge-${w.status}`}>{w.status}</span></td>
                    {!isDeployed && (
                      <td>
                        <button className="btn btn-outline btn-xs" onClick={() => unlink(w.id)}>Unlink</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showLink && (
        <LinkModal releaseId={numId} readyItems={readyItems} onClose={() => setShowLink(false)} onLinked={() => { setShowLink(false); load(); }} />
      )}
    </section>
  );
}

function LinkModal({ releaseId, readyItems, onClose, onLinked }: {
  releaseId: number; readyItems: WorkItem[]; onClose: () => void; onLinked: () => void;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const submit = async () => {
    if (selected.size === 0) return;
    setSaving(true);
    setError('');
    try {
      await api.linkWorkItems(releaseId, Array.from(selected));
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Link failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Link Work Items</h2>
        {error && <div className="error">{error}</div>}

        {readyItems.length === 0 ? (
          <p style={{ margin: 0 }}>No ready-for-release items available.</p>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {readyItems.map((item) => (
              <label key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '7px 10px', border: '1px solid var(--line)', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
                <div>
                  <div style={{ fontWeight: 600 }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{item.type} · {item.priority}</div>
                </div>
              </label>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || selected.size === 0} onClick={submit}>
            {saving ? 'Linking...' : `Link ${selected.size} item${selected.size !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
