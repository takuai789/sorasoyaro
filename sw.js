// そらそやろ Service Worker
// 自動アップデート対応版。
// - HTML/JS本体（index.html）もキャッシュ優先で、開いた瞬間に表示する（電波待ちのタイムラグをなくす）
//   新しい版は「新SWのインストール時」に取りに行き、更新バナー→タップで切りかわる
// - アイコン等の静的アセットはキャッシュ優先（速さ重視）
// CACHE の数字を上げるたびに「新しいバージョン」として検知される。
// リリース時は index.html の APP_VERSION と必ずセットで上げること。
const CACHE = 'sorasoyaro-v1-0-2';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
];

// 公開の直後は、sw.js だけ新しくて index.html がまだ古いことがある。
// そのまま保存すると、更新のお知らせが出ないまま古い画面に固定されるので、版がそろうまで入れない（次に開いたときにやり直す）
const VERSION = CACHE.replace('sorasoyaro-v', '').replace(/-/g, '.');
self.addEventListener('install', (e) => {
  // skipWaiting はしない。新SWは待機し、ユーザーが「更新」を押したら有効化する。
  e.waitUntil((async () => {
    const res = await fetch(new Request('./index.html', { cache: 'reload' }));
    if (!res.ok || !(await res.clone().text()).includes(`APP_VERSION = '${VERSION}'`)) throw new Error('index.html がまだ新しくない');
    const c = await caches.open(CACHE);
    await c.addAll(ASSETS.filter((u) => u !== './' && u !== './index.html').map((u) => new Request(u, { cache: 'reload' })));
    await c.put('./index.html', res);
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('sorasoyaro-') && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ページから「すぐ有効化して」と言われたら待機を解除
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 別オリジン（Google Fonts等）: ネットワーク優先・失敗時キャッシュ
  if (url.origin !== location.origin) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // HTMLナビゲーション（index.html / ルート）: キャッシュ優先ですぐ出す。無ければ取りに行く
  const isHTML = req.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('index.html');
  if (isHTML) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE), cached = await c.match('./index.html');
      if (cached) return cached;
      const res = await fetch(new Request('./index.html', { cache: 'no-cache' }));   // 端末に残った古い画面を拾わない
      if (res.ok) await c.put('./index.html', res.clone());
      return res;
    })());
    return;
  }

  // その他の同一オリジン（アイコン等）: キャッシュ優先・無ければ取得
  e.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }))
  );
});
