import { test, expect, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'

// Medición de Meta: píxel (activo salvo rechazo) + API de conversiones. Solo corre si el build se hizo con
// NEXT_PUBLIC_META_PIXEL_ID (el CI construye sin ID). Contra el build de producción, el único con CSP:
//   NEXT_PUBLIC_META_PIXEL_ID=<id> npm run build && NEXT_PUBLIC_META_PIXEL_ID=<id> npx playwright test meta-pixel
// Nada llega a Meta:
// - fbevents.js se reemplaza por FBEVENTS_SIMULADO: el píxel real tiene restringido el tráfico por dominio y
//   desde localhost no manda nada ("unavailable on this website due to it's traffic permission settings").
//   El simulado traduce cada fbq('track'|'trackCustom', ...) a un pedido a www.facebook.com/tr con los mismos
//   parámetros que la librería real (id, ev, eid, dl, cd[...]), y esos pedidos se interceptan acá. Lo que se
//   prueba es lo que nuestro código le pasa a fbq; la librería real se comprueba en producción.
// - la API de conversiones apunta a un Graph simulado (puerto 3399, ver playwright.config.ts) con token falso.
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID
test.skip(!PIXEL_ID, 'Requiere un build con NEXT_PUBLIC_META_PIXEL_ID')
// Un solo worker para este archivo: comparte el Graph simulado.
test.describe.configure({ mode: 'serial' })
test.use({
  // El service worker del sitio (RegisterSW) reenvía los pedidos y page.route no los ve: sin bloquearlo,
  // los eventos de prueba llegarían a Meta.
  serviceWorkers: 'block',
  // fbevents.js descarta los eventos con user agent "HeadlessChrome".
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
})

// ---- Graph simulado (lo que el servidor manda a la API de conversiones) ----
type EventoGraph = { event_name: string; event_id: string; event_source_url: string; user_data: Record<string, string>; custom_data?: Record<string, string> }
const graph: { url: string; crudo: string; eventos: EventoGraph[] }[] = []
let servidorGraph: Server
test.beforeAll(async () => {
  servidorGraph = createServer((req, res) => {
    let crudo = ''
    req.on('data', (c) => (crudo += c))
    req.on('end', () => {
      const body = JSON.parse(crudo || '{}') as { data?: EventoGraph[] }
      graph.push({ url: req.url ?? '', crudo, eventos: body.data ?? [] })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('{"events_received":1}')
    })
  })
  await new Promise<void>((r) => servidorGraph.listen(3399, '127.0.0.1', r))
})
test.afterAll(async () => {
  await new Promise((r) => servidorGraph?.close(r))
})
const eventosGraph = () => graph.flatMap((g) => g.eventos)

const FBEVENTS_SIMULADO = `(function(){var f=window.fbq;if(!f||f.callMethod)return;var id='';
function send(ev,p,o){var q=new URLSearchParams();q.set('id',id);q.set('ev',ev);q.set('dl',location.href);
if(o&&o.eventID)q.set('eid',o.eventID);p=p||{};for(var k in p)q.set('cd['+k+']',p[k]);new Image().src='https://www.facebook.com/tr/?'+q;}
f.callMethod=function(){var a=[].slice.call(arguments);if(a[0]==='init')id=a[1];else if(a[0]==='track'||a[0]==='trackCustom')send(a[1],a[2],a[3]);};
var q=f.queue.slice();f.queue.length=0;q.forEach(function(a){f.callMethod.apply(null,a);});})();`

// ---- Espía del navegador ----
type Evento = { id: string | null; ev: string | null; eid: string | null; dl: string | null; cd: Record<string, string> }

async function espiar(page: Page) {
  const facebook: string[] = []
  const eventos: Evento[] = []
  const ruta: { evento: string; event_id: string; url: string; params: Record<string, string> }[] = []
  const csp: string[] = []
  page.on('request', (req) => {
    if (/facebook\.(net|com)/.test(req.url())) facebook.push(req.url())
  })
  page.on('console', (msg) => {
    const t = msg.text()
    // La "pasarela de conversiones" configurada en el píxel (hosts on.aws / cloud.run, /events?cee=no) queda
    // bloqueada por la CSP a propósito: esos avisos se ignoran.
    if (/Content Security Policy|Content-Security-Policy/i.test(t) && !/\/events\?cee=no/.test(t)) csp.push(t)
  })
  await page.route(/^https:\/\/www\.facebook\.com\//, async (route) => {
    const req = route.request()
    const params = new URLSearchParams(new URL(req.url()).search)
    const body = req.postData()
    if (body && !params.get('ev')) new URLSearchParams(body).forEach((v, k) => params.set(k, v))
    if (/\/tr\b/.test(req.url())) {
      const cd: Record<string, string> = {}
      params.forEach((v, k) => {
        const m = /^cd\[(.+)\]$/.exec(k)
        if (m) cd[m[1]] = v
      })
      eventos.push({ id: params.get('id'), ev: params.get('ev'), eid: params.get('eid'), dl: params.get('dl'), cd })
    }
    await route.fulfill({ status: 204, body: '' })
  })
  await page.route('https://connect.facebook.net/en_US/fbevents.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: FBEVENTS_SIMULADO }),
  )
  await page.route(/on\.aws|cloud\.run|run\.app/, (route) => route.abort())
  await page.route('**/api/meta/evento', async (route) => {
    ruta.push(JSON.parse(route.request().postData() ?? '{}'))
    await route.continue()
  })
  const de = (ev: string) => eventos.filter((e) => e.ev === ev)
  return { facebook, eventos, ruta, csp, de }
}

async function navegarA(page: Page, href: string) {
  await page.locator(`nav a[href="${href}"]:visible`).first().click()
  await expect(page).toHaveURL(href)
}

/** Evita que los enlaces de WhatsApp/teléfono saquen al test de la página (el píxel escucha en captura, antes). */
async function frenarEnlacesDeContacto(page: Page) {
  await page.evaluate(() =>
    document.addEventListener('click', (e) => {
      const a = (e.target as Element).closest('a')
      if (a && /^(tel:|https:\/\/(wa\.me|[a-z.]*whatsapp\.com))/.test(a.href)) e.preventDefault()
    }),
  )
}

/** IP de prueba propia (TEST-NET-3) para no chocar con el rate limit del formulario (3 por minuto por IP). */
async function ipDePrueba(page: Page) {
  const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': ip })
  return ip
}

const fbqTipo = (page: Page) => page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
})

test('el HTML inicial trae el píxel; en el panel el script no arranca', async ({ page, request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain(PIXEL_ID!)
  expect(html).toContain('connect.facebook.net/en_US/fbevents.js')
  expect(html).not.toContain('<noscript><img') // sin el <noscript> de Meta

  const spy = await espiar(page)
  await page.goto('/dashboard/login')
  await page.waitForTimeout(1500)
  expect(await fbqTipo(page)).toBe('undefined')
  await page.goto('/agenda-tv')
  await page.waitForTimeout(1500)
  expect(await fbqTipo(page)).toBe('undefined')
  expect(spy.facebook).toEqual([])
  expect(spy.csp).toEqual([])
})

test('sin tocar el banner: un PageView por página, ViewContent y ViewCategory una vez; aceptar no duplica', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'Consentimiento de cookies' })).toBeVisible()
  await expect.poll(() => spy.de('PageView').length).toBe(1)
  expect(await fbqTipo(page)).toBe('function')
  expect(spy.de('PageView')[0].id).toBe(PIXEL_ID)
  // Lo que necesita la librería real para no mandar PageView propios ni descartar los nuestros.
  expect(await page.evaluate(() => {
    const f = (window as unknown as { fbq: { disablePushState?: boolean; allowDuplicatePageViews?: boolean } }).fbq
    return [f.disablePushState, f.allowDuplicatePageViews]
  })).toEqual([true, true])

  await navegarA(page, '/servicios')
  await expect.poll(() => spy.de('PageView').length).toBe(2)
  await expect.poll(() => spy.de('ViewContent').length).toBe(1)
  expect(spy.de('ViewContent')[0].cd).toEqual({ content_name: 'Servicios', content_category: 'servicios' })

  await navegarA(page, '/montajes')
  await expect.poll(() => spy.de('PageView').length).toBe(3)
  await expect.poll(() => spy.de('ViewCategory').length).toBe(1)
  expect(spy.de('ViewCategory')[0].cd).toEqual({ content_category: 'montajes' })

  // Detalle de montaje (sale de la base o, vacía, de los datos de respaldo).
  const montaje = page.locator('main a[href^="/montajes/"]').first()
  const titulo = (await montaje.getAttribute('href'))!
  await montaje.click()
  await expect(page).toHaveURL(titulo)
  await expect.poll(() => spy.de('ViewContent').length).toBe(2)
  expect(spy.de('ViewContent')[1].cd.content_category).toBe('montajes')
  expect(spy.de('ViewContent')[1].cd.content_name).toBeTruthy()

  await navegarA(page, '/clientes')
  await expect.poll(() => spy.de('ViewCategory').length).toBe(2)
  expect(spy.de('ViewCategory')[1].cd).toEqual({ content_category: 'clientes' })

  // Aceptar (GA) no repite el PageView ni nada.
  const antes = spy.eventos.length
  await page.getByRole('button', { name: 'Aceptar' }).click()
  await page.waitForTimeout(1500)
  expect(spy.eventos.length).toBe(antes)
  expect(spy.de('PageView').map((e) => new URL(e.dl ?? '').pathname)).toEqual(['/', '/servicios', '/montajes', titulo, '/clientes'])

  // Del sitio al panel sin recargar (sin sesión termina en /dashboard/login): nada. Volver sí mide.
  await page.evaluate(() => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push('/dashboard'))
  await expect(page).toHaveURL(/\/dashboard\/login/)
  await page.waitForTimeout(1500)
  expect(spy.de('PageView').length).toBe(5)
  await page.goBack()
  await expect(page).toHaveURL('/clientes')
  await expect.poll(() => spy.de('PageView').length).toBe(6)

  // Los ViewContent también salieron por el servidor, con el mismo event_id.
  const ids = spy.de('ViewContent').map((e) => e.eid)
  expect(ids.every(Boolean)).toBe(true)
  expect(spy.ruta.filter((r) => r.evento === 'ViewContent').map((r) => r.event_id)).toEqual(ids)
  await expect.poll(() => eventosGraph().filter((e) => e.event_name === 'ViewContent' && ids.includes(e.event_id)).length).toBe(2)
  // PageView y ViewCategory quedan solo en el navegador.
  expect(spy.ruta.every((r) => r.evento === 'ViewContent')).toBe(true)
  expect(spy.csp).toEqual([])
})

test('detalle de trabajo: ViewContent con su nombre, por navegador y servidor', async ({ page }) => {
  const spy = await espiar(page)
  // Trabajo publicado del seed local (db/seed-local.sql).
  await page.goto('/clientes/zz-prueba-habika/zz-prueba-montaje-galpon')
  await expect.poll(() => spy.de('ViewContent').length).toBe(1)
  expect(spy.de('ViewContent')[0].cd).toEqual({ content_name: 'ZZ-PRUEBA Montaje de galpón', content_category: 'trabajos' })
  const eid = spy.de('ViewContent')[0].eid!
  await expect.poll(() => eventosGraph().filter((e) => e.event_id === eid).length).toBe(1)
  expect(eventosGraph().find((e) => e.event_id === eid)!.custom_data).toEqual({ content_name: 'ZZ-PRUEBA Montaje de galpón', content_category: 'trabajos' })
})

test('Contact: WhatsApp y teléfono, mismo event_id en navegador y servidor', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/contacto')
  await expect.poll(() => spy.de('PageView').length).toBe(1)
  await frenarEnlacesDeContacto(page)

  await page.locator('footer a[href*="wa.me"], footer a[href*="whatsapp.com"]').first().click()
  await expect.poll(() => spy.de('Contact').length).toBe(1)
  await page.locator('footer a[href^="tel:"]').first().click()
  await expect.poll(() => spy.de('Contact').length).toBe(2)
  expect(spy.de('Contact').map((e) => e.cd.medio)).toEqual(['whatsapp', 'telefono'])

  const ids = spy.de('Contact').map((e) => e.eid!)
  expect(spy.ruta.filter((r) => r.evento === 'Contact').map((r) => r.event_id)).toEqual(ids)
  await expect.poll(() => eventosGraph().filter((e) => e.event_name === 'Contact' && ids.includes(e.event_id)).length).toBe(2)
  const enGraph = eventosGraph().find((e) => e.event_id === ids[0])!
  expect(enGraph.custom_data).toEqual({ medio: 'whatsapp' })
  expect(enGraph.user_data.client_user_agent).toContain('Chrome/140')
  expect(new URL(enGraph.event_source_url).pathname).toBe('/contacto')
  // El token viaja en el cuerpo, nunca en la URL.
  expect(graph.every((g) => !g.url.includes('token'))).toBe(true)
  expect(spy.csp).toEqual([])
})

test('Lead: solo con consulta real, mismo event_id y sin datos del formulario', async ({ page }) => {
  const spy = await espiar(page)
  const ip = await ipDePrueba(page)
  await page.goto('/contacto')
  await expect.poll(() => spy.de('PageView').length).toBe(1)
  const datos = { name: 'Persona Prueba Meta', email: 'persona.prueba.meta@example.com', phone: '3519998877', message: 'Consulta de prueba E2E de medición, no responder.' }
  await page.fill('#name', datos.name)
  await page.fill('#email', datos.email)
  await page.fill('#phone', datos.phone)
  await page.fill('#message', datos.message)
  await page.waitForTimeout(3300) // timer anti-spam del form
  await page.getByRole('button', { name: 'Enviar Consulta' }).click()
  await expect(page.getByTestId('success-message')).toBeVisible()
  await expect.poll(() => spy.de('Lead').length).toBe(1)
  const eid = spy.de('Lead')[0].eid!
  await expect.poll(() => eventosGraph().filter((e) => e.event_name === 'Lead' && e.event_id === eid).length).toBe(1)
  await page.waitForTimeout(1000)
  expect(spy.de('Lead').length).toBe(1)
  // Nada de lo escrito llega a Meta, por ningún lado.
  const todoGraph = graph.map((g) => g.crudo).join('\n')
  const todoPixel = JSON.stringify(spy.eventos)
  for (const v of Object.values(datos)) {
    expect(todoGraph).not.toContain(v)
    expect(todoPixel).not.toContain(v)
  }
  const lead = eventosGraph().find((e) => e.event_id === eid)!
  expect(lead.user_data.client_ip_address).toBe(ip)
  for (const k of ['em', 'ph', 'fn', 'ln']) expect(lead.user_data[k]).toBeUndefined()
  expect(spy.csp).toEqual([])
})

test('Lead: el spam descartado no cuenta ni en el navegador ni en el servidor', async ({ page }) => {
  const spy = await espiar(page)
  await ipDePrueba(page)
  await page.goto('/contacto')
  const leadsAntes = eventosGraph().filter((e) => e.event_name === 'Lead').length
  await page.fill('#name', 'Bot de Prueba')
  await page.fill('#email', 'bot.prueba@example.com')
  await page.fill('#message', 'Mensaje de bot de prueba E2E.')
  await page.evaluate(() => ((document.getElementById('ref_interna') as HTMLInputElement).value = 'soy un bot'))
  await page.waitForTimeout(3300)
  await page.getByRole('button', { name: 'Enviar Consulta' }).click()
  await expect(page.getByTestId('success-message')).toBeVisible()
  await page.waitForTimeout(2000)
  expect(spy.de('Lead')).toEqual([])
  expect(eventosGraph().filter((e) => e.event_name === 'Lead').length).toBe(leadsAntes)
})

for (const [clave, nombre] of [
  ['igb_cookie_consent_v2', 'clave nueva'],
  ['igb_cookie_consent', 'clave vieja'],
] as const) {
  test(`con rechazo guardado (${nombre}) no sale nada, ni del navegador ni al servidor`, async ({ page }) => {
    const spy = await espiar(page)
    await page.addInitScript((k) => localStorage.setItem(k, 'denied'), clave)
    await page.goto('/')
    await navegarA(page, '/servicios')
    await frenarEnlacesDeContacto(page)
    await page.locator('footer a[href*="wa.me"], footer a[href*="whatsapp.com"]').first().click()
    await page.waitForTimeout(1500)
    expect(await fbqTipo(page)).toBe('undefined')
    expect(spy.facebook).toEqual([])
    expect(spy.ruta).toEqual([])
    expect(spy.csp).toEqual([])
  })
}

test('Rechazar en el banner, sin haber aceptado nunca, recarga y apaga el píxel', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await expect.poll(() => spy.de('PageView').length).toBe(1)
  await page.getByRole('button', { name: 'Rechazar' }).click()
  await page.waitForLoadState('load')
  await expect.poll(() => fbqTipo(page)).toBe('undefined')
  const antes = spy.eventos.length
  await navegarA(page, '/servicios')
  await frenarEnlacesDeContacto(page)
  await page.locator('footer a[href^="tel:"]').first().click()
  await page.waitForTimeout(1500)
  expect(spy.eventos.length).toBe(antes)
  expect(spy.ruta).toEqual([])
})

test('Configurar cookies del footer reabre el banner y rechazar apaga el píxel', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Aceptar' }).click()
  await expect.poll(() => spy.de('PageView').length).toBe(1)

  await page.getByRole('button', { name: 'Configurar cookies' }).click()
  await page.getByRole('button', { name: 'Rechazar' }).click()
  await page.waitForLoadState('load')
  await expect.poll(() => fbqTipo(page)).toBe('undefined')
  const antes = spy.de('PageView').length
  await navegarA(page, '/servicios')
  await page.waitForTimeout(1500)
  expect(spy.de('PageView').length).toBe(antes)
})

test('la ruta del servidor rechaza otro origen, eventos fuera de la lista y URLs ajenas', async ({ request, baseURL }) => {
  const ok = { evento: 'Contact', event_id: 'abcdef12-3456', url: `${baseURL}/contacto`, params: { medio: 'whatsapp' } }
  const origen = { Origin: baseURL! }
  expect((await request.post('/api/meta/evento', { data: ok, headers: { Origin: 'https://otro.example' } })).status()).toBe(403)
  expect((await request.post('/api/meta/evento', { data: { ...ok, evento: 'Purchase' }, headers: origen })).status()).toBe(400)
  expect((await request.post('/api/meta/evento', { data: { ...ok, url: 'https://otro.example/x' }, headers: origen })).status()).toBe(400)
  expect((await request.post('/api/meta/evento', { data: { ...ok, url: `${baseURL}/dashboard/consultas` }, headers: origen })).status()).toBe(400)
  expect((await request.post('/api/meta/evento', { data: { ...ok, params: { email: 'x@y.com' } }, headers: origen })).status()).toBe(400)
  expect((await request.post('/api/meta/evento', { data: ok, headers: origen })).status()).toBe(204)
})
