import { isIP } from 'node:net'
import { clientIp } from '@/lib/client-ip'

/**
 * API de conversiones de Meta (servidor). Manda Lead, Contact y ViewContent con el mismo `event_id` que el
 * píxel del navegador, así Meta los deduplica. Sin `META_CAPI_TOKEN` no hace nada (y no falla).
 * Solo identificadores técnicos en `user_data` (IP, navegador, cookies _fbp/_fbc): NUNCA datos del formulario,
 * ni siquiera hasheados. Doc: developers.facebook.com/documentation/ads-commerce/conversions-api/using-the-api
 * (versión vigente al 2026-12-22: v27.0).
 *
 * Variables de ejecución (no NEXT_PUBLIC_, no build arg):
 * - META_CAPI_TOKEN: token de acceso del conjunto de datos. Lo carga Mateo en Coolify.
 * - META_CAPI_TEST_CODE: opcional, código de "Probar eventos". Borrarlo después de probar.
 * - META_CAPI_GRAPH_URL: solo para los tests (apunta a un servidor simulado). Nunca en producción.
 */
const GRAPH_VERSION = 'v27.0'
const TIMEOUT_MS = 3000

export type EventoCapi = 'Lead' | 'Contact' | 'ViewContent'

export type DatosEventoCapi = {
  evento: EventoCapi
  eventId: string
  url: string
  ip: string | null
  userAgent: string | null
  fbp: string | null
  fbc: string | null
  customData?: Record<string, string>
}

/** Lee de los headers del pedido lo que va en `user_data`. */
export function datosCliente(h: Headers): Pick<DatosEventoCapi, 'ip' | 'userAgent' | 'fbp' | 'fbc'> {
  const ip = clientIp(h)
  const cookies = new Map(
    (h.get('cookie') ?? '').split(';').map((c) => {
      const i = c.indexOf('=')
      return [c.slice(0, i).trim(), c.slice(i + 1).trim()] as const
    }),
  )
  // Formato fb.<n>.<timestamp>.<valor>: lo que no tenga esa forma no se reenvía.
  const fb = (v: string | undefined) => (v && /^fb\.\d\.\d+\.[\w-]{1,255}$/.test(v) ? v : null)
  return {
    ip: isIP(ip) ? ip : null,
    userAgent: h.get('user-agent')?.slice(0, 500) || null,
    fbp: fb(cookies.get('_fbp')),
    fbc: fb(cookies.get('_fbc')),
  }
}

export function capiActiva(): boolean {
  return Boolean(process.env.META_CAPI_TOKEN && process.env.NEXT_PUBLIC_META_PIXEL_ID)
}

/** Arma el cuerpo del pedido a Meta. Exportado para los tests (sin token). */
export function cuerpoCapi(d: DatosEventoCapi, ahora = Date.now()) {
  const userData: Record<string, string> = {}
  if (d.ip) userData.client_ip_address = d.ip
  if (d.userAgent) userData.client_user_agent = d.userAgent
  if (d.fbp) userData.fbp = d.fbp
  if (d.fbc) userData.fbc = d.fbc
  const testCode = process.env.META_CAPI_TEST_CODE
  return {
    data: [
      {
        event_name: d.evento,
        event_time: Math.floor(ahora / 1000),
        event_id: d.eventId,
        action_source: 'website',
        event_source_url: d.url,
        user_data: userData,
        ...(d.customData && Object.keys(d.customData).length ? { custom_data: d.customData } : {}),
      },
    ],
    ...(testCode ? { test_event_code: testCode } : {}),
  }
}

/**
 * Manda un evento. Nunca lanza: si Meta falla o tarda más de 3 s, deja en el log solo el código de error.
 * Llamarlo dentro de `after()` para no demorar la respuesta a la persona.
 */
export async function enviarEventoCapi(d: DatosEventoCapi): Promise<void> {
  const token = process.env.META_CAPI_TOKEN
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID
  if (!token || !pixelId) return
  const base = process.env.META_CAPI_GRAPH_URL || 'https://graph.facebook.com'
  try {
    // El token va en el cuerpo y no en la URL, para que no quede en ningún log de pedidos.
    const res = await fetch(`${base}/${GRAPH_VERSION}/${pixelId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...cuerpoCapi(d), access_token: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: { code?: number; error_subcode?: number } } | null
      console.error(`[meta-capi] ${d.evento} rechazado: HTTP ${res.status} código ${j?.error?.code ?? '-'}/${j?.error?.error_subcode ?? '-'}`)
    }
  } catch (e) {
    console.error(`[meta-capi] ${d.evento} no se pudo enviar: ${e instanceof Error ? e.name : 'error'}`)
  }
}
