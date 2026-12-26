// Saved calculations live in this browser. Each is a name and the address that reopens it.
const KEY = 'saved';

export function savedList() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.filter((s) => s && typeof s.url === 'string' && s.url.startsWith('/calculators/')) : [];
  } catch { return []; }
}

export function saveList(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200))); return true; } catch { return false; }
}
