const KEYS = ['theme', 'units', 'decimals', 'report', 'saved', 'section', 'projects', 'recent', 'starred', 'lang', 'drawings', 'active'];
const button = document.getElementById('forget');
const done = document.getElementById('forget-done');

button.addEventListener('click', () => {
  if (!confirm('Delete your projects, saved calculations, report details and settings from this browser? This cannot be undone.')) return;
  try {
    KEYS.forEach((k) => localStorage.removeItem(k));
    delete document.documentElement.dataset.theme;
    done.textContent = 'Deleted. Nothing from this app is stored in this browser now.';
  } catch {
    done.textContent = 'This browser is blocking storage, so there was nothing this page could delete.';
  }
});
