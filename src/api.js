const API_BASE = 'https://test-project-server-qbs4.onrender.com';

export async function fetchItems({ offset = 0, limit = 20, q = '' }) {
  const url = new URL('/items', API_BASE);
  url.searchParams.set('offset', offset);
  url.searchParams.set('limit', limit);
  if (q) url.searchParams.set('q', q);
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error('Failed to fetch items');
  return res.json();
}

export async function setSelected(ids, selected) {
  const res = await fetch(`${API_BASE}/select`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, selected })
  });
  if (!res.ok) throw new Error('Failed to update selection');
  return res.json();
}

export async function reorder(activeId, beforeId = null, afterId = null) {
  const res = await fetch(`${API_BASE}/reorder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activeId, beforeId, afterId })
  });
  if (!res.ok) throw new Error('Failed to reorder');
  return res.json();
}

export async function resetServer() {
  const res = await fetch(`${API_BASE}/reset`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to reset');
  return res.json();
}
