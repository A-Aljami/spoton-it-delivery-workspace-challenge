'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clearToken, getToken } from '@/lib/api';

export default function PmLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    } else {
      setReady(true);
    }
  }, [router]);

  if (!ready) return null;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">SpotOn Project Engine</div>
        <nav className="nav">
          <Link href="/pm/it-workspace">Work Items</Link>
          <Link href="/pm/releases">Releases</Link>
          <Link href="/pm/readiness">Smart Actions</Link>
          <Link href="/pm/score">Score</Link>
          <button
            onClick={() => {
              clearToken();
              router.push('/login');
            }}
          >
            Logout
          </button>
        </nav>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
