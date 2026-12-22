/**
 * Se ejecuta una vez al arrancar el servidor (no en el build). Aplica las migraciones
 * de drizzle/ antes de atender requests, así un deploy nuevo en Coolify deja la base
 * al día sin un paso manual. Desactivable con RUN_MIGRATIONS=false.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  await prepararBucket()
  if (process.env.RUN_MIGRATIONS === 'false' || !process.env.DATABASE_URL) return

  const path = await import('node:path')
  const { migrate } = await import('drizzle-orm/node-postgres/migrator')
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const { db } = await import('@/lib/db')
  const { esErrorDeConexion, marcarMigraciones } = await import('@/lib/estado-migraciones')

  // Si la BASE no responde NO se frena el servidor: el sitio degrada a datos de respaldo y la migración se
  // reintenta cada 30 s (antes, un fallo dejaba al contenedor sin escuchar). Si la base responde y la
  // MIGRACIÓN falla, /api/health/live da 503: el contenedor queda unhealthy y el deploy en rojo.
  const aplicar = async (): Promise<void> => {
    marcarMigraciones({ estado: 'pendiente' })
    try {
      await migrate(drizzle({ client: db.pool() }), { migrationsFolder: path.join(process.cwd(), 'drizzle') })
      marcarMigraciones({ estado: 'ok' })
      console.log('[migrate] migraciones al día')
    } catch (e) {
      const detalle = e instanceof Error ? e.message : String(e)
      if (esErrorDeConexion(e)) {
        marcarMigraciones({ estado: 'error_base', detalle })
        console.error('[migrate] la base no responde, reintento en 30 s:', detalle)
        setTimeout(() => void aplicar(), 30_000).unref()
      } else {
        marcarMigraciones({ estado: 'error_sql', detalle })
        console.error('[migrate] FALLÓ una migración (el contenedor queda unhealthy):', detalle)
      }
    }
  }
  await aplicar()
}

async function prepararBucket() {
  if (process.env.S3_AUTO_BUCKET === 'false' || (!process.env.STORAGE_DIR && !process.env.S3_ENDPOINT)) return
  const { ensureBucket } = await import('@/lib/storage')
  try {
    await ensureBucket()
    console.log('[storage] almacenamiento listo')
  } catch (e) {
    // No frena el arranque: el sitio funciona sin archivos y se reintenta en el próximo deploy.
    console.error('[storage] no se pudo preparar el bucket:', e instanceof Error ? e.message : e)
  }
}
