'use client';

import { useEffect, useState } from 'react';
import { api, ScoreSummary } from '@/lib/api';

export default function ScorePage() {
  const [score, setScore] = useState<ScoreSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.score().then(setScore).catch((err) => setError(err instanceof Error ? err.message : 'Failed to load score'));
  }, []);

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="eyebrow">Score System</div>
          <h1>Engineering Score</h1>
          <p>Points earned from workflow actions: creating items, moving to QA, completing checks, and deploying releases.</p>
        </div>
      </div>
      {error ? <div className="card error">{error}</div> : null}
      <div className="card">
        <h2>Total Points</h2>
        <p style={{ fontSize: 42, color: 'var(--navy)', fontWeight: 900, margin: 0 }}>{score?.total ?? 0}</p>
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h2>Recent Events</h2>
        {score?.events.length ? score.events.map((event) => (
          <p key={event.id}>{event.action}: +{event.points}</p>
        )) : <p>No score events yet.</p>}
      </div>
    </section>
  );
}
