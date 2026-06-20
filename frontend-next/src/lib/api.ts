const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001';

export type LoginResponse = {
  accessToken: string;
  user: { id: string; name: string; email: string; role: string };
};

export type ScoreSummary = {
  total: number;
  events: Array<{ id: number; action: string; entityId: string; points: number; createdAt: string }>;
};

export type WorkspaceSummary = {
  counts: { workItems: number; qaChecks: number; releases: number };
};

export type WorkItem = {
  id: number;
  title: string;
  description: string | null;
  type: string;
  status: string;
  priority: string;
  assignee: string | null;
  dueDate: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  qaTotal: number;
  qaPassed: number;
  qaFailed: number;
};

export type QaCheck = {
  id: number;
  workItemId: number;
  testTitle: string;
  expectedResult: string | null;
  actualResult: string | null;
  status: string;
  tester: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Release = {
  id: number;
  version: string;
  releaseDate: string | null;
  summary: string | null;
  deploymentStatus: string;
  createdAt: string;
  updatedAt: string;
  workItemCount?: number;
  workItems?: Array<{ id: number; title: string; status: string; priority: string; type: string; assignee: string | null }>;
};

export function getToken() {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('spoton_challenge_token');
}

export function saveToken(token: string) {
  window.localStorage.setItem('spoton_challenge_token', token);
}

export function clearToken() {
  window.localStorage.removeItem('spoton_challenge_token');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data?.message ?? 'Request failed');
  }

  return data as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<LoginResponse['user']>('/auth/me'),

  // Score
  score: () => request<ScoreSummary>('/score/me'),

  // Workspace
  workspaceSummary: () => request<WorkspaceSummary>('/it-workspace/summary'),

  // Work Items
  workItems: (filters?: Record<string, string>) => {
    const params = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    }
    const qs = params.toString();
    return request<WorkItem[]>(`/it-workspace/work-items${qs ? `?${qs}` : ''}`);
  },
  workItem: (id: number) => request<WorkItem>(`/it-workspace/work-items/${id}`),
  createWorkItem: (data: Partial<WorkItem>) =>
    request<WorkItem>('/it-workspace/work-items', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateWorkItem: (id: number, data: Partial<WorkItem>) =>
    request<WorkItem>(`/it-workspace/work-items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  transitionWorkItem: (id: number, status: string) =>
    request<WorkItem>(`/it-workspace/work-items/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteWorkItem: (id: number) =>
    request<{ deleted: boolean }>(`/it-workspace/work-items/${id}`, { method: 'DELETE' }),

  // QA Checks
  qaChecks: (workItemId: number) =>
    request<QaCheck[]>(`/it-workspace/work-items/${workItemId}/qa-checks`),
  createQaCheck: (workItemId: number, data: Partial<QaCheck>) =>
    request<QaCheck>(`/it-workspace/work-items/${workItemId}/qa-checks`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateQaCheck: (workItemId: number, checkId: number, data: Partial<QaCheck>) =>
    request<QaCheck>(`/it-workspace/work-items/${workItemId}/qa-checks/${checkId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteQaCheck: (workItemId: number, checkId: number) =>
    request<{ deleted: boolean }>(`/it-workspace/work-items/${workItemId}/qa-checks/${checkId}`, {
      method: 'DELETE',
    }),

  // Releases
  releases: () => request<Release[]>('/it-workspace/releases'),
  release: (id: number) => request<Release>(`/it-workspace/releases/${id}`),
  createRelease: (data: Partial<Release>) =>
    request<Release>('/it-workspace/releases', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateRelease: (id: number, data: Partial<Release>) =>
    request<Release>(`/it-workspace/releases/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  linkWorkItems: (releaseId: number, workItemIds: number[]) =>
    request<Release>(`/it-workspace/releases/${releaseId}/link`, {
      method: 'POST',
      body: JSON.stringify({ workItemIds }),
    }),
  unlinkWorkItem: (releaseId: number, workItemId: number) =>
    request<Release>(`/it-workspace/releases/${releaseId}/work-items/${workItemId}`, {
      method: 'DELETE',
    }),
  deleteRelease: (id: number) =>
    request<{ deleted: boolean }>(`/it-workspace/releases/${id}`, { method: 'DELETE' }),
};
