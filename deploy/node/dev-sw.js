// Served only by the local development gateway at the former PWA worker URL.
// No fetch handler or cache writes. The next navigation loads Vite's fresh shell.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim().then(() => self.registration.unregister()));
});
