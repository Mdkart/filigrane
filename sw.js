// Service worker : garde l'app et pdf.js en cache pour qu'elle marche hors connexion.
// Aucun document ne passe par ici : les fichiers choisis ne quittent jamais la page.
const VERSION = 'filigrane-7';  // à changer à chaque mise à jour : les iPhone reprennent alors la nouvelle version
const APP = ['./', 'index.html', 'style.css', 'app.js', 'etat.js', 'lots.js', 'planche.js', 'zoom.js', 'moteur.js', 'calcul.js',
  'worker.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png', 'icone-512.png'];
// pdf.js (1,7 Mo, version figée) : cache à part, gardé d'une mise à jour de la page à l'autre
const PDFJS = 'pdfjs-4.4.168';
const FICHIERS_PDFJS = [`${PDFJS}/pdf.min.mjs`, `${PDFJS}/pdf.worker.min.mjs`];

async function garderPdfjs() {
  const cache = await caches.open(PDFJS);
  for (const f of FICHIERS_PDFJS) if (!await cache.match(f)) await cache.add(f);
}

self.addEventListener('install', e => {
  // cache: 'reload' : sinon addAll peut reprendre l'ancienne version gardée par le navigateur (GitHub Pages : 10 min)
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP.map(u => new Request(u, { cache: 'reload' }))))
    .then(garderPdfjs)
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(c => c !== VERSION && c !== PDFJS).map(c => caches.delete(c))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return;
  // pdf.js : le cache d'abord
  if (url.pathname.includes(`/${PDFJS}/`)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
    return;
  }
  // l'app : le réseau d'abord, en revalidant (no-cache) pour ne pas resservir une ancienne version ; le cache
  // hors connexion
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(rep => {
    const copie = rep.clone();
    caches.open(VERSION).then(c => c.put(e.request, copie));
    return rep;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
