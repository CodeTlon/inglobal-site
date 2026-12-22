import { db } from '@/lib/db'
import { estadoMigraciones } from '@/lib/estado-migraciones'

export const dynamic = 'force-dynamic'

/** Healthcheck para Coolify y monitoreo: responde 200 solo si la base contesta y las migraciones están al día. */
export async function GET() {
  const migraciones = estadoMigraciones().estado
  if (migraciones !== 'ok') {
    return Response.json({ ok: false, status: migraciones === 'pendiente' ? 'migracion_pendiente' : 'migracion_fallida' }, { status: 503 })
  }
  try {
    await db.pool().query('select 1')
    // `started_at` (arranque del proceso) permite a CI saber que ya corre el contenedor del deploy que acaba de pedir.
    // `ok` se mantiene por compatibilidad con lo que ya lo consultaba.
    return Response.json({
      ok: true,
      status: 'ok',
      started_at: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    })
  } catch {
    return Response.json({ ok: false, status: 'db_error' }, { status: 503 })
  }
}
