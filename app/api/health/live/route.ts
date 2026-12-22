import { estadoMigraciones } from '@/lib/estado-migraciones'

export const dynamic = 'force-dynamic'

/**
 * Liveness: responde 200 si el proceso de Node atiende requests, sin tocar la base.
 * Es el HEALTHCHECK del contenedor (Dockerfile y compose). Si usara la base, una caída o
 * demora de Postgres dejaría al contenedor "unhealthy" y Traefik devolvería 503
 * ("no available server") incluso a páginas que sí degradan bien a datos de fallback.
 * La salud de la base se consulta en /api/health (monitoreo y CI).
 * Excepción: si una migración falló con la base respondiendo (lib/estado-migraciones.ts), 503 para que el
 * deploy no quede en verde con el esquema a medias.
 */
export function GET() {
  if (estadoMigraciones().estado === 'error_sql') return Response.json({ ok: false, status: 'migracion_fallida' }, { status: 503 })
  return Response.json({ ok: true, status: 'live' })
}
