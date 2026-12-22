/**
 * Estado de las migraciones del arranque (instrumentation.ts), compartido con /api/health y /api/health/live
 * vía globalThis: instrumentation y las rutas son bundles distintos dentro del mismo proceso.
 * - 'ok': al día (o RUN_MIGRATIONS=false / sin base: no hay nada que esperar).
 * - 'error_base': la base no respondió. El contenedor sigue vivo (el sitio degrada a datos de respaldo, ver
 *   v2.3.2) y se reintenta solo.
 * - 'error_sql': la base respondió y la migración falló. El contenedor se marca unhealthy: el deploy no puede
 *   quedar en verde con el esquema a medias.
 */
export type EstadoMigraciones = { estado: 'pendiente' | 'ok' | 'error_base' | 'error_sql'; detalle?: string }

const g = globalThis as typeof globalThis & { __igbMigraciones?: EstadoMigraciones }

export function estadoMigraciones(): EstadoMigraciones {
  return g.__igbMigraciones ?? { estado: 'ok' }
}

export function marcarMigraciones(e: EstadoMigraciones) {
  g.__igbMigraciones = e
}

/**
 * Error de conexión (la base no está) vs. error de la propia migración. Postgres responde los errores de SQL
 * con un SQLSTATE de 5 caracteres (`42P07`, `23505`…); los de red traen códigos de Node (`ECONNREFUSED`,
 * `ETIMEDOUT`…) o ninguno. Los SQLSTATE de conexión (clase 08), falta de recursos (53) y base reiniciándose
 * (57P01-03) cuentan como "la base no está". drizzle puede envolver el error original en `cause`.
 */
export function esErrorDeConexion(e: unknown): boolean {
  for (let x: unknown = e, i = 0; x && i < 5; x = (x as { cause?: unknown }).cause, i++) {
    const code = (x as { code?: unknown }).code
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return /^(08|53)|^57P0[1-3]$/.test(code)
  }
  return true
}
