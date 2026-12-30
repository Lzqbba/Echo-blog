// Service Worker for PWA offline support
const CACHE_NAME = 'astro-doge-v3'
const RUNTIME_CACHE = 'astro-doge-runtime-v3'

// 需要预缓存的核心资源
const PRECACHE_URLS = ['/', '/offline', '/manifest.json', '/favicon.ico']

// 安装事件 - 预缓存核心资源
self.addEventListener('install', (event) => {
  console.log('[SW] Installing Service Worker...')

  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Precaching core resources')
        return cache.addAll(
          PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })),
        )
      })
      .then(() => self.skipWaiting())
      .catch((error) => {
        console.error('[SW] Precache failed:', error)
      }),
  )
})

// 激活事件 - 清理旧缓存
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating Service Worker...')

  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((cacheName) => {
              return cacheName !== CACHE_NAME && cacheName !== RUNTIME_CACHE
            })
            .map((cacheName) => {
              console.log('[SW] Deleting old cache:', cacheName)
              return caches.delete(cacheName)
            }),
        )
      })
      .then(() => self.clients.claim()),
  )
})

// Fetch 事件 - 网络优先策略，失败时使用缓存
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // 跳过非 GET 请求
  if (request.method !== 'GET') {
    return
  }

  // 跳过 chrome 扩展和其他协议
  if (!url.protocol.startsWith('http')) {
    return
  }

  // API 数据应始终走网络，避免离线缓存返回旧评论、点赞等动态内容
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request))
    return
  }

  // 跳过外部 API 和第三方资源
  if (url.origin !== self.location.origin) {
    // 对于外部资源，直接网络请求，不缓存
    event.respondWith(fetch(request))
    return
  }

  // 页面导航始终绕过 HTTP 缓存，确保部署后立刻拿到最新 HTML 与资源引用
  const networkPromise =
    request.mode === 'navigate'
      ? fetch(request, { cache: 'no-store' })
      : fetch(request)

  // 网络优先策略（Network First）
  event.respondWith(
    networkPromise
      .then((response) => {
        // 页面导航和明确 no-store 的响应不进入离线缓存
        const cacheControl = response.headers.get('cache-control') || ''
        if (
          response &&
          response.status === 200 &&
          request.mode !== 'navigate' &&
          !cacheControl.includes('no-store')
        ) {
          const responseToCache = response.clone()

          caches.open(RUNTIME_CACHE).then((cache) => {
            cache.put(request, responseToCache)
          })
        }

        return response
      })
      .catch(() => {
        // 网络请求失败，尝试从缓存中获取
        return caches.match(request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse
          }

          // 如果是导航请求且没有缓存，返回离线页面
          if (request.mode === 'navigate') {
            return caches.match('/offline') || caches.match('/')
          }

          // 其他请求返回 404
          return new Response('Network error happened', {
            status: 408,
            headers: { 'Content-Type': 'text/plain' },
          })
        })
      }),
  )
})

// 监听消息事件（可用于手动触发缓存更新等）
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }

  if (event.data && event.data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => caches.delete(cacheName)),
        )
      }),
    )
  }
})
