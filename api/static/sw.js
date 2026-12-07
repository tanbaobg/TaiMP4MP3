const CACHE_NAME = 'taimp4mp3-v4.1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('🧹 Xóa cache cũ:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Lắng nghe lệnh SKIP_WAITING từ trang web khi phát hiện bản mới
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  // Bỏ qua các API, tải file và kiểm tra version để luôn nạp trực tiếp mới nhất
  if (
    url.includes('/api/') || 
    url.includes('/trim') || 
    url.includes('.apk') || 
    url.includes('download') || 
    url.includes('version.json')
  ) {
    return;
  }

  // Chiến lược Network First: Luôn nạp mới nhất từ mạng, nếu mất mạng mới dùng cache
  event.respondWith(
    fetch(event.request).then((networkResponse) => {
      if (networkResponse && networkResponse.status === 200 && event.request.method === 'GET') {
        const responseClone = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone);
        }).catch(() => {});
      }
      return networkResponse;
    }).catch(() => {
      return caches.match(event.request).then((cached) => {
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
      });
    })
  );
});
