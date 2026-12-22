import { test, expect, type Browser } from '@playwright/test'

// Cambio de contraseña voluntario: pide la actual, mínimo 10 y cierra las demás sesiones.
// Solo contra la base LOCAL con el seed (E2E_LOCAL_ADMIN=1). Usa la cuenta operador-local y al final le
// devuelve su contraseña de prueba.
test.skip(!process.env.E2E_LOCAL_ADMIN, 'Requiere la base local con seed (E2E_LOCAL_ADMIN=1)')

const EMAIL = 'operador-local@inglobal.test'
const ORIGINAL = 'Local-Test-1234'
const NUEVA = 'Nueva-Clave-E2E-2026'

async function sesion(browser: Browser, password: string) {
  // IP propia por sesión: el login tiene rate limit por IP.
  const ctx = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 250) + 1}` } })
  const page = await ctx.newPage()
  await page.goto('/dashboard/login')
  await page.fill('input[type=email]', EMAIL)
  await page.fill('input[type=password]', password)
  await page.click('button[type=submit]')
  await page.waitForURL('**/dashboard')
  return { ctx, page }
}

test('pide la actual, valida y cierra las otras sesiones', async ({ browser }) => {
  const a = await sesion(browser, ORIGINAL)
  const b = await sesion(browser, ORIGINAL)

  await a.page.goto('/dashboard/cambiar-password')
  await expect(a.page.locator('#currentPassword')).toBeVisible()
  await expect(a.page.locator('#password')).toHaveAttribute('minlength', '10')

  await a.page.fill('#currentPassword', 'no-es-la-actual')
  await a.page.fill('#password', NUEVA)
  await a.page.fill('#confirmPassword', NUEVA)
  await a.page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(a.page.getByText('La contraseña actual no es correcta.')).toBeVisible()

  await a.page.fill('#currentPassword', ORIGINAL)
  await a.page.fill('#password', NUEVA)
  await a.page.fill('#confirmPassword', NUEVA)
  await a.page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await a.page.waitForURL('**/dashboard')

  // La otra sesión quedó cerrada; la actual sigue.
  await b.page.goto('/dashboard')
  await expect(b.page).toHaveURL(/\/dashboard\/login/)
  await a.page.goto('/dashboard/agenda')
  await expect(a.page).toHaveURL(/\/dashboard\/agenda/)

  // Devolver la contraseña de prueba.
  await a.page.goto('/dashboard/cambiar-password')
  await a.page.fill('#currentPassword', NUEVA)
  await a.page.fill('#password', ORIGINAL)
  await a.page.fill('#confirmPassword', ORIGINAL)
  await a.page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await a.page.waitForURL('**/dashboard')
  await a.ctx.close()
  await b.ctx.close()
})
