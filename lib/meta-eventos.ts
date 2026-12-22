import { pixelPermitido } from '@/lib/consent'

/**
 * Único punto de envío de eventos al píxel de Meta (navegador) y, para los eventos que corresponde, a la API
 * de conversiones (servidor, vía POST /api/meta/evento). Cada acción lleva un `event_id` propio que va igual
 * al píxel (`eventID`) y al servidor: Meta usa `event_name` + `event_id` para no contarla dos veces.
 *
 * | Evento        | Navegador | Servidor                          |
 * |---------------|-----------|-----------------------------------|
 * | PageView      | sí        | no                                |
 * | ViewCategory  | sí (trackCustom) | no                         |
 * | ViewContent   | sí        | sí, /api/meta/evento              |
 * | Contact       | sí        | sí, /api/meta/evento              |
 * | Lead          | sí        | sí, desde `sendContact` (app/actions/contact.ts) |
 *
 * Nada sale si la persona rechazó (`pixelPermitido()`), ni en /dashboard ni /agenda-tv.
 */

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

export const RUTAS_SIN_MEDICION = ['/dashboard', '/agenda-tv'] as const

export function rutaSinMedicion(pathname: string): boolean {
  return RUTAS_SIN_MEDICION.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

export type EventoMeta = 'PageView' | 'ViewContent' | 'ViewCategory' | 'Contact' | 'Lead'
/** Los que el navegador reenvía al servidor por /api/meta/evento. `Lead` sale del server action. */
export const EVENTOS_RUTA = ['Contact', 'ViewContent'] as const
export type EventoRuta = (typeof EVENTOS_RUTA)[number]

export type ParamsMeta = {
  content_name?: string
  content_category?: string
  medio?: 'whatsapp' | 'telefono'
}

/** Campos ocultos que ContactForm agrega al enviar: el servidor no puede leer localStorage. */
export const META_EVENT_ID_FIELD = 'meta_event_id'
export const META_OK_FIELD = 'meta_ok'

/** Formato del `event_id`: lo valida el servidor antes de reenviarlo a Meta. */
export const EVENT_ID_RE = /^[A-Za-z0-9-]{8,64}$/

export function nuevoEventId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    /* contexto no seguro (http): sigue abajo */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`
}

/** `tel:` → teléfono; wa.me / *.whatsapp.com → WhatsApp; cualquier otro enlace → null. */
export function medioDeContacto(href: string): ParamsMeta['medio'] | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (url.protocol === 'tel:') return 'telefono'
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase()
  if (host === 'wa.me' || host === 'whatsapp.com' || host.endsWith('.whatsapp.com')) return 'whatsapp'
  return null
}

/**
 * Stub oficial de Meta, sin el <noscript> (no puede respetar el rechazo). Respaldo del script del <head>
 * (lib/meta-pixel-script.ts): solo hace falta si se entró por el panel, donde ese script no arranca, y se
 * pasó al sitio sin recargar. Si `fbq` ya existe no inicializa de nuevo.
 */
export function cargarPixel(pixelId: string) {
  if (window.fbq) return
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  } as Fbq
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  // Next navega con history.pushState: sin esto fbevents.js mandaría su propio PageView en cada navegación.
  fbq.disablePushState = true
  // Y sin esto descartaría nuestros PageView de las navegaciones internas (misma carga de página).
  fbq.allowDuplicatePageViews = true
  window.fbq = fbq
  window._fbq = fbq
  // Sin eventos automáticos (clics en botones, metadatos): solo los que mandamos nosotros.
  fbq('set', 'autoConfig', false, pixelId)
  fbq('init', pixelId)
  const s = document.createElement('script')
  s.async = true
  s.src = 'https://connect.facebook.net/en_US/fbevents.js'
  document.head.appendChild(s)
}

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID

/**
 * Manda `evento` al píxel y, si es Contact o ViewContent, también al servidor con el mismo `event_id`.
 * Devuelve el `event_id` usado, o null si no se mandó (sin píxel, rechazado o ruta excluida).
 */
export function enviarEventoMeta(evento: EventoMeta, params?: ParamsMeta, eventId: string = nuevoEventId()): string | null {
  if (!PIXEL_ID || typeof window === 'undefined') return null
  if (!pixelPermitido() || rutaSinMedicion(window.location.pathname)) return null
  cargarPixel(PIXEL_ID)
  const metodo = evento === 'ViewCategory' ? 'trackCustom' : 'track'
  window.fbq?.(metodo, evento, params ?? {}, { eventID: eventId })
  if ((EVENTOS_RUTA as readonly string[]).includes(evento)) {
    // keepalive: un clic en WhatsApp o tel: suele sacar a la persona de la página antes de que termine.
    void fetch('/api/meta/evento', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evento, event_id: eventId, url: window.location.href, params: params ?? {} }),
    }).catch(() => {})
  }
  return eventId
}
