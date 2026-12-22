// Service worker de la Agenda instalable — cache-fallback para poder abrir la
// app y ver el último estado conocido con señal mala o sin señal en el campo.
// ponytail: network-first sin expiración de cache ni límite de tamaño; si hace
// falta invalidar todo, bump del nombre de CACHE.
// v2: la v1 guardaba también respuestas de otros dominios.
const CACHE = 'inglobal-shell-v2'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith('http')) return
  // Solo el propio sitio: los pedidos a otros dominios (miniaturas de YouTube, Google, Meta) los resuelve el
  // navegador. Reenviarlos desde acá rompía las miniaturas (respuestas opacas) y escondía los pedidos.
  if (new URL(request.url).origin !== self.location.origin) return

  event.respondWith(
    fetch(request)
      .then((response) => {
        // response.ok es true también para 206 (Partial Content) — lo que
        // devuelve cualquier <video> al pedir un rango de bytes — y
        // Cache.put() tira si se le pasa una respuesta 206.
        if (response.ok && response.status !== 206) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
      .catch(() => caches.match(request).then((cached) => cached ?? Response.error()))
  )
})
