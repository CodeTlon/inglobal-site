'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { readConsent, subscribeConsent } from '@/lib/consent'

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: Fbq
  loaded: boolean
  version: string
  disablePushState?: boolean
  allowDuplicatePageViews?: boolean
}

declare global {
  interface Window {
    fbq?: Fbq
    _fbq?: Fbq
  }
}

const EXCLUIDAS = ['/dashboard', '/agenda-tv']

// Mismo stub que el snippet oficial de Meta, sin el <noscript> (mediría sin consentimiento).
function cargarPixel(pixelId: string) {
  if (window.fbq) return
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  } as Fbq
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  // Next navega con history.pushState: sin esto fbevents.js mandaría su propio PageView en cada
  // navegación además del nuestro. Tiene que estar antes de que cargue el script.
  fbq.disablePushState = true
  // Y sin esto descartaría nuestros PageView de las navegaciones internas (misma carga de página).
  // No hay duplicados: el único que manda PageView es el efecto de abajo, una vez por ruta.
  fbq.allowDuplicatePageViews = true
  window.fbq = fbq
  window._fbq = fbq
  // Sin eventos automáticos (clics en botones, metadatos): solo los PageView que mandamos nosotros.
  fbq('set', 'autoConfig', false, pixelId)
  fbq('init', pixelId)
  const s = document.createElement('script')
  s.async = true
  s.src = 'https://connect.facebook.net/en_US/fbevents.js'
  document.head.appendChild(s)
}

/**
 * Píxel de Meta. No carga nada hasta que se aceptan las cookies (CookieConsent) y arranca en el momento,
 * sin recargar. Un PageView por página (carga + cada navegación interna). Nunca en /dashboard ni /agenda-tv.
 */
export default function MetaPixel({ pixelId }: { pixelId: string }) {
  const granted = useSyncExternalStore(subscribeConsent, () => readConsent() === 'granted', () => false)
  const pathname = usePathname()
  const ultimaRef = useRef<string | null>(null)

  useEffect(() => {
    if (!granted || !pathname) return
    // La ruta se recuerda aunque esté excluida: volver del panel al sitio cuenta como página nueva.
    if (ultimaRef.current === pathname) return
    ultimaRef.current = pathname
    if (EXCLUIDAS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return
    cargarPixel(pixelId)
    window.fbq?.('track', 'PageView')
  }, [granted, pathname, pixelId])

  return null
}
