import { after } from 'next/server'
import { z } from 'zod'
import { clientIp } from '@/lib/client-ip'
import { createRateLimiter } from '@/lib/rate-limit'
import { capiActiva, datosCliente, enviarEventoCapi } from '@/lib/meta-capi'
import { EVENT_ID_RE, EVENTOS_RUTA, rutaSinMedicion } from '@/lib/meta-eventos'

/**
 * Reenvía a la API de conversiones de Meta los eventos Contact y ViewContent del navegador (lib/meta-eventos.ts),
 * con el mismo event_id que el píxel. El navegador solo llama si la persona no rechazó la medición.
 * Público (sin sesión): mismo origen, lista cerrada de eventos, largos máximos y rate limit.
 * Responde 204 siempre que el pedido sea válido; el envío a Meta corre después de responder (`after`).
 */
const isRateLimited = createRateLimiter('meta-evento', 60_000, 30)

const texto = (max: number) => z.string().trim().min(1).max(max)

const schema = z.object({
  evento: z.enum(EVENTOS_RUTA),
  event_id: z.string().regex(EVENT_ID_RE),
  url: z.string().max(2000),
  params: z
    .object({
      content_name: texto(200).optional(),
      content_category: texto(100).optional(),
      medio: z.enum(['whatsapp', 'telefono']).optional(),
    })
    .strict()
    .default({}),
})

function hostDelPedido(h: Headers): string | null {
  return h.get('x-forwarded-host')?.split(',')[0]?.trim() || h.get('host')
}

export async function POST(request: Request) {
  const h = request.headers
  const host = hostDelPedido(h)
  const origin = h.get('origin')
  let origenOk = false
  try {
    origenOk = !!origin && !!host && new URL(origin).host === host
  } catch {
    origenOk = false
  }
  if (!origenOk) return new Response(null, { status: 403 })

  if (await isRateLimited(clientIp(h))) return new Response(null, { status: 429 })

  const body = await request.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) return new Response(null, { status: 400 })

  const { evento, event_id, params } = parsed.data
  let url: URL
  try {
    url = new URL(parsed.data.url)
  } catch {
    return new Response(null, { status: 400 })
  }
  // Solo páginas del propio sitio, y nunca del panel ni de la TV.
  if (url.host !== host || rutaSinMedicion(url.pathname)) return new Response(null, { status: 400 })

  if (capiActiva()) {
    const cliente = datosCliente(h)
    const customData: Record<string, string> = {}
    if (evento === 'Contact' && params.medio) customData.medio = params.medio
    if (evento === 'ViewContent') {
      if (params.content_name) customData.content_name = params.content_name
      if (params.content_category) customData.content_category = params.content_category
    }
    after(() => enviarEventoCapi({ evento, eventId: event_id, url: url.toString(), ...cliente, customData }))
  }
  return new Response(null, { status: 204 })
}
