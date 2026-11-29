// MORNING FACE：ネットが無くても開けるようにする仕組み（サービスワーカー）
// - ページ本体と同じサイトのファイル：ネットがあれば最新を取りに行き、無い・遅いときは前回の控えを出す
// - 顔の目印をとる仕組み（MediaPipe・jsDelivr）と目印のモデル（Google）：版の決まったURLなので、一度取れたら控えを使う
// 記録（localStorage）には触らない。
const CACHE = 'mf-v2';
const PAGE = './';
const WAIT_MS = 3000;
const PINNED_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll([PAGE, './manifest.webmanifest', './icons/icon-192.png', './icons/favicon-32.png'].map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromNetwork(req, key) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), WAIT_MS);
    fetch(req, { cache: 'no-cache' }).then((res) => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      resolve(res);
    }, (err) => { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    const key = req.mode === 'navigate' ? PAGE : url.pathname;
    e.respondWith(
      fromNetwork(req, key).catch(() =>
        caches.match(key).then((hit) => hit || caches.match(req, { ignoreSearch: true }))
          .then((hit) => hit || (req.mode === 'navigate'
            ? new Response('<meta charset="utf-8"><p style="font:16px sans-serif;padding:24px">一度ネットにつないで開いてください。</p>',
                { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
            : Response.error()))
      )
    );
    return;
  }

  if (PINNED_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.open(CACHE).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') c.put(req, res.clone());
          return res;
        }))
      )
    );
  }
});
