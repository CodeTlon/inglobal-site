import { test, expect } from '@playwright/test'

// ─── HOME ─────────────────────────────────────────────────────────────────────

test('home carga correctamente', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Grúas Inglobal/)
})

test('hero section visible en desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const hero = page.locator('section').first()
  await expect(hero).toBeVisible()
})

test('navbar visible con links en desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await expect(page.locator('nav')).toBeVisible()
  const links = page.locator('nav a:visible')
  await expect(links.first()).toBeVisible()
})

// ─── NAVEGACIÓN ───────────────────────────────────────────────────────────────

test('página /servicios carga', async ({ page }) => {
  await page.goto('/servicios')
  await expect(page).toHaveURL('/servicios')
  await expect(page.locator('h1')).toBeVisible()
})

test('página /montajes carga', async ({ page }) => {
  await page.goto('/montajes')
  await expect(page).toHaveURL('/montajes')
  await expect(page.locator('h1')).toBeVisible()
})

test('página /galeria carga', async ({ page }) => {
  await page.goto('/galeria')
  await expect(page).toHaveURL('/galeria')
  await expect(page.locator('h1')).toBeVisible()
})

test('página /clientes carga', async ({ page }) => {
  await page.goto('/clientes')
  await expect(page).toHaveURL('/clientes')
  await expect(page.locator('h1')).toBeVisible()
})

test('página /contacto carga con formulario', async ({ page }) => {
  await page.goto('/contacto')
  await expect(page).toHaveURL('/contacto')
  const form = page.locator('form').first()
  await expect(form).toBeVisible()
})

test('página /aviso-legal carga', async ({ page }) => {
  await page.goto('/aviso-legal')
  await expect(page).toHaveURL('/aviso-legal')
  await expect(page.locator('h1')).toBeVisible()
})

// ─── FORMULARIO ───────────────────────────────────────────────────────────────

test('formulario tiene todos los campos obligatorios', async ({ page }) => {
  await page.goto('/contacto')
  // `.first()`: mientras Suspense resuelve, el formulario de respaldo y el real conviven un instante.
  await expect(page.locator('input[name="name"]').first()).toBeVisible()
  await expect(page.locator('input[name="email"]').first()).toBeVisible()
  await expect(page.locator('textarea[name="message"]').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /enviar/i })).toBeVisible()
})

test('formulario: un error del servidor no borra lo escrito', async ({ page }) => {
  // IP de prueba propia (TEST-NET-3) para no chocar con el rate limit del formulario.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 250) + 1}` })
  await page.goto('/contacto')
  // "persona@localhost" pasa la validación del navegador pero no la del servidor (zod pide dominio con punto).
  const valores = { '#name': 'Persona Prueba', '#empresa': 'Empresa Prueba', '#email': 'persona@localhost', '#phone': '3510001122', '#contacto-ubicacion': 'Córdoba', '#message': 'Mensaje de prueba E2E, no responder.' }
  for (const [sel, v] of Object.entries(valores)) await page.fill(sel, v)
  await page.waitForTimeout(3300) // timer anti-spam
  await page.getByRole('button', { name: 'Enviar Consulta' }).click()
  await expect(page.getByText('Email inválido')).toBeVisible()
  for (const [sel, v] of Object.entries(valores)) await expect(page.locator(sel)).toHaveValue(v)
})

// ─── RESPONSIVE — MOBILE (375px) ─────────────────────────────────────────────

test('responsive mobile (375px) — home carga', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.locator('header')).toBeVisible()
  const section = page.locator('section').first()
  await section.scrollIntoViewIfNeeded()
  await expect(section.locator(':visible').first()).toBeVisible()
})

test('responsive mobile (375px) — botón hamburguesa visible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const menuBtn = page.locator('[aria-label="Abrir menú"]')
  await expect(menuBtn).toBeVisible()
})

test('responsive mobile (375px) — formulario de contacto visible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/contacto')
  const form = page.locator('form').first()
  // El form real reemplaza al fallback de Suspense (useSearchParams) apenas hidrata:
  // reintentar la resolución del locator evita una carrera contra ese swap inicial.
  await expect(async () => {
    await form.scrollIntoViewIfNeeded()
  }).toPass()
  await expect(form).toBeVisible()
})

test('responsive mobile (375px) — galeria carga', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/galeria')
  const img = page.locator('img:visible').first()
  await img.scrollIntoViewIfNeeded()
  await expect(img).toBeVisible()
})

// ─── RESPONSIVE — TABLET (768px) ─────────────────────────────────────────────

test('responsive tablet (768px) — home carga', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/')
  await expect(page.locator('header')).toBeVisible()
  const section = page.locator('section').first()
  await expect(section).toBeVisible()
})

test('responsive tablet (768px) — servicios muestra cards', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/servicios')
  const heading = page.locator('h1')
  await heading.scrollIntoViewIfNeeded()
  await expect(heading).toBeVisible()
})

test('responsive tablet (768px) — clientes muestra logos', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  // El marquee de logos anima sin parar y Playwright espera que el elemento esté estable: con reduced-motion se frena.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/clientes')
  const logos = page.locator('img[alt*="Logo"]')
  await logos.first().scrollIntoViewIfNeeded()
  await expect(logos.first()).toBeVisible()
})

// ─── RESPONSIVE — DESKTOP (1280px) ───────────────────────────────────────────

test('responsive desktop (1280px) — nav links visibles', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const links = page.locator('nav a:visible')
  await expect(links.first()).toBeVisible()
})

test('responsive desktop (1280px) — hero stats visibles', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await expect(page.getByText(/(\+40|40\+)/).first()).toBeVisible()
})

test('responsive desktop (1280px) — galeria bento grid', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const gallery = page.locator('#galeria-preview')
  await gallery.scrollIntoViewIfNeeded()
  await expect(gallery.locator('img:visible').first()).toBeVisible()
})

// ─── SEO ──────────────────────────────────────────────────────────────────────

test('home tiene meta description', async ({ page }) => {
  await page.goto('/')
  const description = page.locator('meta[name="description"]')
  const content = await description.getAttribute('content')
  expect(content).toBeTruthy()
  expect(content!.length).toBeGreaterThan(50)
})

test('schema.org LocalBusiness presente', async ({ page }) => {
  await page.goto('/')
  const schema = page.locator('script[type="application/ld+json"]')
  await expect(schema).toBeAttached()
  const content = await schema.textContent()
  expect(content).toContain('LocalBusiness')
  expect(content).toContain('Inglobal')
})

test('footer tiene CodeTlon badge', async ({ page }) => {
  await page.goto('/')
  const footer = page.locator('footer')
  await footer.scrollIntoViewIfNeeded()
  await expect(footer.getByText(/CodeTlon/i)).toBeVisible()
})

// ─── REDIRECTS ────────────────────────────────────────────────────────────────

test('redirect /contacto.php → /contacto', async ({ page }) => {
  const response = await page.goto('/contacto.php')
  expect(page.url()).toContain('/contacto')
  expect(response?.status()).toBeLessThan(400)
})

test('sitemap: cada ficha listada existe (sin clientes sin página)', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text()
  expect(xml).toContain('/servicios</loc>')
  const fichas = [...xml.matchAll(/<loc>[^<]*?(\/(?:montajes|clientes)\/[^<]+)<\/loc>/g)].map((m) => m[1])
  expect(fichas.length).toBeGreaterThan(0)
  for (const ruta of fichas) expect((await request.get(ruta)).status(), ruta).toBe(200)
})

test('un montaje despublicado da 404 aunque tenga ficha de respaldo', async ({ request }) => {
  // db/seed-local.sql: 'traslado-vagon-historico' está despublicado y también existe en lib/constants.ts.
  expect((await request.get('/montajes/traslado-vagon-historico')).status()).toBe(404)
  expect((await request.get('/montajes/zz-prueba-izaje-tanque')).status()).toBe(200)
})

test('service worker: solo atiende pedidos del propio sitio', async ({ page, context }) => {
  // Imagen de otro dominio respondida acá (sin red); lo que importa es si pasó por el service worker.
  await context.route('https://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') }))
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  const respuestas: { url: string; sw: boolean }[] = []
  page.on('response', (r) => respuestas.push({ url: r.url(), sw: r.fromServiceWorker() }))
  await page.evaluate(() => new Promise<void>((ok) => {
    const img = new Image()
    img.onload = img.onerror = () => ok()
    img.src = 'https://i.ytimg.com/vi/prueba/hqdefault.jpg'
  }))
  await page.evaluate(() => fetch('/robots.txt').then((r) => r.text()))
  await expect.poll(() => respuestas.filter((r) => r.url.endsWith('/robots.txt')).length).toBeGreaterThan(0)
  expect(respuestas.find((r) => r.url.includes('i.ytimg.com'))?.sw).toBe(false)
  expect(respuestas.find((r) => r.url.endsWith('/robots.txt'))?.sw).toBe(true)
})

test('cada página tiene un solo <main> (sin anidar)', async ({ page }) => {
  for (const ruta of ['/', '/servicios', '/montajes', '/clientes', '/galeria', '/quienes-somos', '/contacto', '/dashboard/login']) {
    await page.goto(ruta)
    await expect(page.locator('main'), ruta).toHaveCount(1)
  }
})

test('contacto: sin ids repetidos (cada label apunta a su campo)', async ({ page }) => {
  await page.goto('/contacto')
  const repetidos = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    return ids.filter((id, i) => ids.indexOf(id) !== i)
  })
  expect(repetidos).toEqual([])
})
