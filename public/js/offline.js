// Keeps a copy of the app for use without a connection. See lib/offline.js for what is kept.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { /* works as an ordinary website */ }));
