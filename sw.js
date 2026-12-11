/* Service Worker - CBT Panesa SMP Negeri 1 Pabedilan
   - Halaman utama: network-first (selalu ambil versi terbaru, cadangan dari cache saat offline)
   - File statis & library CDN: disimpan di cache agar aplikasi cepat dan bisa dibuka offline
   - Permintaan ke Supabase & selain GET: TIDAK PERNAH di-cache (data ujian selalu langsung ke server)
   Ubah nilai CACHE_VERSION setiap kali Anda memperbarui index.html agar cache lama dibersihkan. */

const CACHE_VERSION = 'v41';
const CACHE_NAME = 'cbt-panesa-' + CACHE_VERSION;

const CORE_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './apple-touch-icon.png',
  './Panesa-removebg-preview.png'
];

const CDN_FILES = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const tugas = CORE_FILES.map((url) =>
        cache.add(url).catch(() => { /* file belum ada: lewati, jangan gagalkan instalasi */ })
      );
      CDN_FILES.forEach((url) => {
        tugas.push(
          fetch(url, { mode: 'no-cors' })
            .then((res) => cache.put(url, res))
            .catch(() => {})
        );
      });
      return Promise.all(tugas);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((n) => n.startsWith('cbt-panesa-') && n !== CACHE_NAME)
          .map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Hanya tangani GET http(s). Simpan/hapus data ke server tidak disentuh.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Jangan pernah cache Supabase (data soal, jawaban, hasil, status ujian).
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;

  // Halaman utama: network-first.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const salinan = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', salinan));
          return res;
        })
        .catch(() =>
          caches.match(req).then((r) => r || caches.match('./index.html') || caches.match('./'))
        )
    );
    return;
  }

  // File statis satu domain: tampilkan cache dulu, perbarui di latar belakang.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const dariJaringan = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const salinan = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, salinan));
            }
            return res;
          })
          .catch(() => cached);
        return cached || dariJaringan;
      })
    );
    return;
  }

  // Library CDN (Tailwind, Font Awesome, xlsx, font): cache-first.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const salinan = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, salinan));
        }
        return res;
      });
    })
  );
});
