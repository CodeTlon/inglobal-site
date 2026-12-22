/**
 * Medición de Meta: script del <head>, helpers de eventos y API de conversiones. Sin red ni base:
 *   npx tsx --test tests/unit/meta.test.ts
 * fetch se reemplaza por un doble: ningún test manda nada a graph.facebook.com.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { medioDeContacto, rutaSinMedicion, nuevoEventId, EVENT_ID_RE } from '../../lib/meta-eventos'
import { metaPixelInlineScript } from '../../lib/meta-pixel-script'
import { cuerpoCapi, datosCliente, enviarEventoCapi, type DatosEventoCapi } from '../../lib/meta-capi'

const ID = '1826037625117704'

test('medioDeContacto: tel, wa.me y whatsapp.com; el resto no', () => {
  assert.equal(medioDeContacto('tel:+5493513454244'), 'telefono')
  assert.equal(medioDeContacto('https://wa.me/5493513454244'), 'whatsapp')
  assert.equal(medioDeContacto('https://api.whatsapp.com/send?phone=549351'), 'whatsapp')
  assert.equal(medioDeContacto('https://whatsapp.com/'), 'whatsapp')
  assert.equal(medioDeContacto('https://www.gruasinglobal.com/contacto'), null)
  assert.equal(medioDeContacto('https://notwhatsapp.com/'), null)
  assert.equal(medioDeContacto('mailto:x@y.com'), null)
  assert.equal(medioDeContacto('no es url'), null)
})

test('rutaSinMedicion: panel y TV, con y sin subrutas', () => {
  for (const p of ['/dashboard', '/dashboard/login', '/agenda-tv', '/agenda-tv/pair']) assert.equal(rutaSinMedicion(p), true, p)
  for (const p of ['/', '/servicios', '/dashboards', '/agenda-tvx']) assert.equal(rutaSinMedicion(p), false, p)
})

test('nuevoEventId: único y con el formato que acepta el servidor', () => {
  const a = nuevoEventId()
  const b = nuevoEventId()
  assert.notEqual(a, b)
  assert.match(a, EVENT_ID_RE)
})

// ---- Script del <head> ejecutado en un contexto simulado ----

type Llamada = unknown[]
function correrScript(opts: { path?: string; storage?: Record<string, string>; storageFalla?: boolean } = {}) {
  const insertados: string[] = []
  const store = opts.storage ?? {}
  const sandbox: Record<string, unknown> = {
    location: { pathname: opts.path ?? '/' },
    localStorage: {
      getItem(k: string) {
        if (opts.storageFalla) throw new Error('SecurityError')
        return k in store ? store[k] : null
      },
    },
    document: {
      createElement: () => ({}) as { src?: string },
      getElementsByTagName: () => [{ parentNode: { insertBefore: (t: { src: string }) => insertados.push(t.src) } }],
    },
  }
  sandbox.window = sandbox
  vm.runInNewContext(metaPixelInlineScript(ID), sandbox)
  const fbq = sandbox.fbq as undefined | { queue: Llamada[]; disablePushState: boolean; allowDuplicatePageViews: boolean }
  return { fbq, insertados }
}

test('script del head: crea fbq, init sin PageView y carga fbevents.js', () => {
  const { fbq, insertados } = correrScript()
  assert.ok(fbq)
  assert.deepEqual(insertados, ['https://connect.facebook.net/en_US/fbevents.js'])
  assert.equal(fbq.disablePushState, true)
  assert.equal(fbq.allowDuplicatePageViews, true)
  const llamadas = JSON.parse(JSON.stringify(fbq.queue.map((a) => Array.from(a)))) as unknown[][]
  assert.deepEqual(llamadas, [
    ['set', 'autoConfig', false, ID],
    ['init', ID],
  ])
  assert.ok(!llamadas.some((a) => a.includes('PageView')))
})

test('script del head: nada en el panel, la TV ni con rechazo (clave nueva o vieja)', () => {
  assert.equal(correrScript({ path: '/dashboard/login' }).fbq, undefined)
  assert.equal(correrScript({ path: '/agenda-tv' }).fbq, undefined)
  assert.equal(correrScript({ storage: { igb_cookie_consent_v2: 'denied' } }).fbq, undefined)
  assert.equal(correrScript({ storage: { igb_cookie_consent: 'denied' } }).fbq, undefined)
  // La clave nueva manda sobre la vieja.
  assert.ok(correrScript({ storage: { igb_cookie_consent_v2: 'granted', igb_cookie_consent: 'denied' } }).fbq)
  assert.ok(correrScript({ storage: { igb_cookie_consent: 'granted' } }).fbq)
})

test('script del head: si localStorage falla se comporta como sin decisión', () => {
  assert.ok(correrScript({ storageFalla: true }).fbq)
})

test('script del head: un ID que no es numérico no genera script', () => {
  assert.equal(metaPixelInlineScript("123');alert(1);//"), '')
  assert.ok(metaPixelInlineScript(ID).includes(`fbq('init','${ID}')`))
})

// ---- API de conversiones ----

const base: DatosEventoCapi = {
  evento: 'Lead',
  eventId: 'abc12345-evento',
  url: 'https://www.gruasinglobal.com/contacto',
  ip: '181.1.2.3',
  userAgent: 'Mozilla/5.0',
  fbp: 'fb.1.1596403881668.1116446470',
  fbc: null,
}

test('cuerpoCapi: campos requeridos, mismo event_id y solo identificadores técnicos', () => {
  delete process.env.META_CAPI_TEST_CODE
  const c = cuerpoCapi(base, 1_766_400_000_000)
  assert.equal(c.data.length, 1)
  const ev = c.data[0]
  assert.equal(ev.event_name, 'Lead')
  assert.equal(ev.event_id, base.eventId)
  assert.equal(ev.event_time, 1_766_400_000)
  assert.equal(ev.action_source, 'website')
  assert.equal(ev.event_source_url, base.url)
  assert.deepEqual(ev.user_data, { client_ip_address: '181.1.2.3', client_user_agent: 'Mozilla/5.0', fbp: base.fbp })
  assert.ok(!('custom_data' in ev))
  assert.ok(!('test_event_code' in c))
  for (const k of ['em', 'ph', 'fn', 'ln', 'external_id']) assert.ok(!(k in ev.user_data), k)
})

test('cuerpoCapi: test_event_code solo si está la variable', () => {
  process.env.META_CAPI_TEST_CODE = 'TEST123'
  assert.equal((cuerpoCapi(base) as { test_event_code?: string }).test_event_code, 'TEST123')
  delete process.env.META_CAPI_TEST_CODE
})

test('datosCliente: IP del proxy, user agent y cookies de Meta válidas', () => {
  const h = new Headers({
    'x-forwarded-for': '1.1.1.1, 181.1.2.3',
    'user-agent': 'UA de prueba',
    cookie: 'otra=1; _fbp=fb.1.1596403881668.1116446470; _fbc=fb.1.1554763741205.AbCd-123; igb=x',
  })
  assert.deepEqual(datosCliente(h), { ip: '181.1.2.3', userAgent: 'UA de prueba', fbp: 'fb.1.1596403881668.1116446470', fbc: 'fb.1.1554763741205.AbCd-123' })
  const mala = datosCliente(new Headers({ cookie: '_fbp=<script>' }))
  assert.equal(mala.fbp, null)
  assert.equal(mala.ip, null)
})

function conFetchFalso(fn: (llamadas: { url: string; body: string }[]) => Promise<void>, respuesta?: () => Promise<Response>) {
  return async () => {
    const original = globalThis.fetch
    const llamadas: { url: string; body: string }[] = []
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      llamadas.push({ url: String(url), body: String(init.body) })
      return respuesta ? respuesta() : new Response('{"events_received":1}', { status: 200 })
    }) as typeof fetch
    try {
      await fn(llamadas)
    } finally {
      globalThis.fetch = original
      delete process.env.META_CAPI_TOKEN
      delete process.env.NEXT_PUBLIC_META_PIXEL_ID
    }
  }
}

test('enviarEventoCapi: sin token no hace nada', conFetchFalso(async (llamadas) => {
  delete process.env.META_CAPI_TOKEN
  process.env.NEXT_PUBLIC_META_PIXEL_ID = ID
  await enviarEventoCapi(base)
  assert.equal(llamadas.length, 0)
}))

test('enviarEventoCapi: v27.0, token en el cuerpo y nunca en la URL', conFetchFalso(async (llamadas) => {
  process.env.META_CAPI_TOKEN = 'token-secreto-de-prueba'
  process.env.NEXT_PUBLIC_META_PIXEL_ID = ID
  await enviarEventoCapi(base)
  assert.equal(llamadas.length, 1)
  assert.equal(llamadas[0].url, `https://graph.facebook.com/v27.0/${ID}/events`)
  assert.ok(!llamadas[0].url.includes('token'))
  const body = JSON.parse(llamadas[0].body)
  assert.equal(body.access_token, 'token-secreto-de-prueba')
  assert.equal(body.data[0].event_id, base.eventId)
}))

test('enviarEventoCapi: si Meta falla no lanza y el log no tiene el token', conFetchFalso(async () => {
  process.env.META_CAPI_TOKEN = 'token-secreto-de-prueba'
  process.env.NEXT_PUBLIC_META_PIXEL_ID = ID
  const logs: string[] = []
  const errorOriginal = console.error
  console.error = (...a: unknown[]) => logs.push(a.join(' '))
  try {
    await enviarEventoCapi(base)
  } finally {
    console.error = errorOriginal
  }
  assert.equal(logs.length, 1)
  assert.match(logs[0], /HTTP 400 código 190/)
  assert.ok(!logs[0].includes('token-secreto'))
  assert.ok(!logs[0].includes('181.1.2.3'))
}, async () => new Response('{"error":{"code":190,"message":"Invalid OAuth access token - token-secreto-de-prueba"}}', { status: 400 })))

test('enviarEventoCapi: un error de red tampoco lanza', conFetchFalso(async () => {
  process.env.META_CAPI_TOKEN = 'x'
  process.env.NEXT_PUBLIC_META_PIXEL_ID = ID
  const errorOriginal = console.error
  console.error = () => {}
  try {
    await enviarEventoCapi(base)
  } finally {
    console.error = errorOriginal
  }
}, async () => { throw new TypeError('fetch failed') }))
