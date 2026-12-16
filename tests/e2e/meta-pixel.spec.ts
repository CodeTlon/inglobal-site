import { test, expect, type Page } from '@playwright/test'

// Píxel de Meta + consentimiento. Solo corre si el build se hizo con NEXT_PUBLIC_META_PIXEL_ID
// (el CI construye sin ID). Contra el build de producción, que es el único con CSP:
//   NEXT_PUBLIC_META_PIXEL_ID=<id> npm run build && NEXT_PUBLIC_META_PIXEL_ID=<id> npx playwright test meta-pixel
// Los eventos (www.facebook.com/tr) se interceptan y responden acá: no llegan a Meta, así las pruebas
// no ensucian las estadísticas reales del píxel. fbevents.js y su config sí se bajan de verdad.
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID
test.skip(!PIXEL_ID, 'Requiere un build con NEXT_PUBLIC_META_PIXEL_ID')
test.use({
  // El service worker del sitio (RegisterSW) reenvía los pedidos y page.route no los ve: sin bloquearlo,
  // los eventos de prueba llegarían a Meta.
  serviceWorkers: 'block',
  // fbevents.js descarta los eventos con user agent "HeadlessChrome".
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
})

type Evento = { id: string | null; ev: string | null; dl: string | null }

async function espiar(page: Page) {
  const facebook: string[] = []
  const eventos: Evento[] = []
  const csp: string[] = []
  page.on('request', (req) => {
    if (/facebook\.(net|com)/.test(req.url())) facebook.push(req.url())
  })
  page.on('console', (msg) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(msg.text())) csp.push(msg.text())
  })
  await page.route(/^https:\/\/www\.facebook\.com\/tr\b/, async (route) => {
    const req = route.request()
    const params = new URLSearchParams(new URL(req.url()).search)
    const body = req.postData()
    if (body && !params.get('ev')) new URLSearchParams(body).forEach((v, k) => params.set(k, v))
    eventos.push({ id: params.get('id'), ev: params.get('ev'), dl: params.get('dl') })
    await route.fulfill({ status: 204, body: '' })
  })
  const pageViews = () => eventos.filter((e) => e.ev === 'PageView')
  return { facebook, eventos, csp, pageViews }
}

async function navegarA(page: Page, href: string) {
  await page.locator(`nav a[href="${href}"]:visible`).first().click()
  await expect(page).toHaveURL(href)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
})

test('sin decidir no hay ningún request a Facebook', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'Consentimiento de cookies' })).toBeVisible()
  await navegarA(page, '/servicios')
  await page.waitForTimeout(1500)
  expect(spy.facebook).toEqual([])
  expect(spy.csp).toEqual([])
})

test('rechazando no hay ningún request a Facebook', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Rechazar' }).click()
  await navegarA(page, '/servicios')
  await page.reload()
  await page.waitForTimeout(1500)
  expect(spy.facebook).toEqual([])
  expect(spy.csp).toEqual([])
})

test('al aceptar sale un PageView y uno más por cada navegación, nunca en el panel', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Aceptar' }).click()

  // Arranca sin recargar: un solo PageView con el ID correcto.
  await expect.poll(() => spy.pageViews().length).toBe(1)
  expect(spy.pageViews()[0].id).toBe(PIXEL_ID)

  await navegarA(page, '/servicios')
  await expect.poll(() => spy.pageViews().length).toBe(2)
  await navegarA(page, '/montajes')
  await expect.poll(() => spy.pageViews().length).toBe(3)
  await page.waitForTimeout(1500)
  expect(spy.pageViews().length).toBe(3) // sin duplicados demorados
  expect(spy.pageViews().map((e) => new URL(e.dl ?? '').pathname)).toEqual(['/', '/servicios', '/montajes'])

  // Navegación interna del sitio al panel (sin sesión termina en /dashboard/login): nada.
  await page.evaluate(() => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push('/dashboard'))
  await expect(page).toHaveURL(/\/dashboard\/login/)
  await page.waitForTimeout(1500)
  expect(spy.pageViews().length).toBe(3)

  // Volver al sitio sí vuelve a medir.
  await page.goBack()
  await expect(page).toHaveURL('/montajes')
  await expect.poll(() => spy.pageViews().length).toBe(4)

  expect(spy.eventos.every((e) => e.ev === 'PageView' && e.id === PIXEL_ID)).toBe(true)
  expect(spy.csp).toEqual([])
})

test('con consentimiento, entrar directo al panel no carga el píxel', async ({ page }) => {
  const spy = await espiar(page)
  await page.addInitScript(() => localStorage.setItem('igb_cookie_consent_v2', 'granted'))
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard\/login/)
  await page.goto('/agenda-tv')
  await page.waitForTimeout(1500)
  expect(spy.facebook).toEqual([])
  expect(spy.csp).toEqual([])
})

test('Configurar cookies del footer reabre el banner y rechazar descarga el píxel', async ({ page }) => {
  const spy = await espiar(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Aceptar' }).click()
  await expect.poll(() => spy.pageViews().length).toBe(1)

  await page.getByRole('button', { name: 'Configurar cookies' }).click()
  await page.getByRole('button', { name: 'Rechazar' }).click()
  await page.waitForLoadState('load')
  await expect.poll(() => page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
  const antes = spy.pageViews().length
  await navegarA(page, '/servicios')
  await page.waitForTimeout(1500)
  expect(spy.pageViews().length).toBe(antes)
})
