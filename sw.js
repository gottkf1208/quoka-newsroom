/* 우리 반 뉴스룸 서비스 워커: 한 번 열면 와이파이가 약해도 돌아가게
   - 앱 껍데기·효과 엔진·사람 분리 모델은 설치 때 미리 담아 둠
   - 같은 주소의 나머지(장면 그림 등)는 쓰는 대로 담아 두고, 새 판이 있으면 뒤에서 바꿔 둠
   - 효과 엔진의 MediaPipe(jsDelivr)와 글꼴은 주소에 판 번호가 박혀 있어 담아 둔 것을 먼저 씀
   새 판을 내보낼 때 V만 올리면 됨. */
const V = 'qnews-2026-12-09e';
const SHELL = ['./', 'index.html', 'app.js', 'teacher.js', 'curriculum.js', 'manifest.webmanifest', 'engine/ov.js', 'assets/hero.jpg',
  'engine/models/selfie_segmenter.tflite', 'engine/models/blaze_face_short_range.tflite',
  'icons/favicon.svg', 'icons/icon-192.png', 'scenes/seoulnight-v.webp', 'scenes/seoulnight-h.webp'];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range')) return;
  const u = new URL(r.url);
  if (u.origin === location.origin && u.pathname.includes('/api/')) return;   // 갤러리·평가는 늘 서버에서
  if (u.origin === location.origin) {
    // 담아 둔 것을 바로 쓰고, 뒤에서 새 판으로 바꿔 둠
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(r, { ignoreSearch: r.mode === 'navigate' }) || (r.mode === 'navigate' ? await c.match('index.html') : null);
      const net = fetch(r).then(res => { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('', { status: 504 });
    }));
  } else if (CDN.includes(u.hostname)) {
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(r); if (hit) return hit;
      const res = await fetch(r);
      if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone());
      return res;
    }));
  }
});
