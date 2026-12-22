'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/session'
import { hashPassword, verifyPassword } from '@/lib/password'
import { createRateLimiter } from '@/lib/rate-limit'
import { friendlyError } from '@/lib/friendly-error'

export type AuthState = { error?: string } | undefined

/**
 * Único mensaje de login fallido. Es deliberadamente el mismo tanto si el email
 * no existe como si la contraseña está mal: si el texto variara, cualquiera
 * podría enumerar qué cuentas existen probando emails contra el login.
 */
const LOGIN_ERROR = 'Credenciales incorrectas. Verificá tu email y contraseña.'

/** Evita open redirect: solo rutas internas del panel o de la TV. */
function safeNext(next: string): string {
  return /^\/(dashboard|agenda-tv)(\/|$|\?)/.test(next) && !next.startsWith('//') ? next : '/dashboard'
}

/**
 * Iniciar sesión con email y contraseña.
 * En caso de éxito redirige al dashboard (no retorna).
 */
export async function signIn(prevState: unknown, formData: FormData): Promise<AuthState> {
  const email    = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const next     = safeNext(String(formData.get('next') ?? '/dashboard'))

  if (!email || !password) {
    return { error: 'Completá todos los campos.' }
  }

  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() })
  } catch (e) {
    console.error('signIn error:', e instanceof Error ? e.message : e)
    // Mismo mensaje y mismo comportamiento exista o no la cuenta: el form siempre conserva el email.
    // (Limpiarlo solo cuando la cuenta no existe permitía averiguar qué emails tienen cuenta.)
    return { error: LOGIN_ERROR }
  }

  redirect(next)
}

/**
 * Cerrar sesión y redirigir al login.
 */
export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() }).catch(() => {})
  redirect('/dashboard/login')
}

const PASSWORD_MIN = 10

// Pedir la contraseña actual sirve de poco si se puede probar sin límite desde una sesión robada.
const cambioLimitado = createRateLimiter('cambio-password', 15 * 60_000, 5)

/**
 * Cambia la contraseña del usuario logueado (mismo form sirve para el gate obligatorio del primer login y
 * para el cambio voluntario desde el panel).
 * - Voluntario: pide la contraseña actual. Obligatorio (`must_change_password`): no, porque recién entró
 *   con la temporal que le dio un administrador.
 * - Mínimo PASSWORD_MIN caracteres.
 * - Cierra todas las demás sesiones (otros navegadores, la app móvil); la actual sigue.
 * Limpia `must_change_password` si estaba en true.
 */
export async function changePassword(prevState: unknown, formData: FormData): Promise<AuthState> {
  const actual = String(formData.get('currentPassword') ?? '')
  const password = String(formData.get('password') ?? '')
  const confirmPassword = String(formData.get('confirmPassword') ?? '')

  if (!password || !confirmPassword) return { error: 'Completá todos los campos.' }
  if (password.length < PASSWORD_MIN) return { error: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.` }
  if (password !== confirmPassword) return { error: 'Las contraseñas no coinciden.' }

  const h = await headers()
  const sesion = await auth.api.getSession({ headers: h }).catch(() => null)
  const user = await getSessionUser()
  if (!user || !sesion) return { error: friendlyError(new Error('not authenticated')) }

  const { data: cuenta, error: errCuenta } = await db
    .from('account')
    .select('password')
    .eq('user_id', user.id)
    .eq('provider_id', 'credential')
    .maybeSingle()
  if (errCuenta || !cuenta?.password) return { error: friendlyError(errCuenta ?? new Error('sin cuenta'), 'No se pudo cambiar la contraseña. Intentá de nuevo.') }

  if (!user.mustChangePassword) {
    if (!actual) return { error: 'Ingresá tu contraseña actual.' }
    if (await cambioLimitado(user.id)) return { error: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.' }
    if (!(await verifyPassword(actual, cuenta.password))) return { error: 'La contraseña actual no es correcta.' }
  }
  if (await verifyPassword(password, cuenta.password)) return { error: 'La contraseña nueva tiene que ser distinta de la actual.' }

  const ahora = new Date().toISOString()
  const { error } = await db
    .from('account')
    .update({ password: await hashPassword(password), updated_at: ahora })
    .eq('user_id', user.id)
    .eq('provider_id', 'credential')
  if (error) return { error: friendlyError(error, 'No se pudo cambiar la contraseña. Intentá de nuevo.') }

  await db.from('user').update({ must_change_password: false, updated_at: ahora }).eq('id', user.id)
  // Las demás sesiones (otro navegador, la app) quedan cerradas: si alguien más tenía la contraseña vieja, sale.
  const { error: errSesiones } = await db.from('session').delete().eq('user_id', user.id).neq('id', sesion.session.id)
  if (errSesiones) console.error('[auth] no se pudieron cerrar las otras sesiones:', errSesiones.message)

  redirect('/dashboard')
}
