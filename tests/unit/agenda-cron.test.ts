/**
 * Cron de transición de estados (lib/agenda-cron.ts): incluye servicios de varios días que arrancaron hace más
 * de 2 días. El segundo test usa la base LOCAL (se saltea sin DATABASE_URL a localhost):
 *   DATABASE_URL=postgres://inglobal:inglobal@127.0.0.1:41510/inglobal npx tsx --test tests/unit/agenda-cron.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { transicionarEstadosPendientes } from '../../lib/agenda-cron'
import type { Db } from '../../lib/db'

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const dias = (n: number) => new Date(Date.now() + n * 86_400_000)

test('la consulta suma los servicios con fecha_hasta dentro de la ventana y los transiciona', async () => {
  const filtros: string[] = []
  const updates: { estado: string; id?: string }[] = []
  const fila = { id: 'ev-1', estado: 'programado', fecha: ymd(dias(-4)), fecha_hasta: ymd(dias(-1)), hora_inicio: '08:00:00', hora_fin: '18:00:00' }
  const select: Record<string, unknown> = {}
  for (const m of ['select', 'in', 'lte', 'gte']) select[m] = (...a: unknown[]) => { filtros.push(`${m}:${a.join('|')}`); return select }
  select.or = (expr: string) => { filtros.push(`or:${expr}`); return select }
  select.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [fila], error: null }).then(ok)
  const db = {
    from: () => ({
      ...select,
      update: (v: { estado: string }) => ({ eq: (_c: string, id: string) => { updates.push({ ...v, id }); return Promise.resolve({ error: null }) } }),
    }),
  } as unknown as Db
  const r = await transicionarEstadosPendientes(db)
  assert.ok(filtros.some((f) => /^or:fecha\.gte\.\d{4}-\d{2}-\d{2},fecha_hasta\.gte\.\d{4}-\d{2}-\d{2}$/.test(f)), filtros.join(' '))
  assert.deepEqual(updates, [{ estado: 'finalizado', id: 'ev-1' }])
  assert.deepEqual(r, { revisados: 1, actualizados: 1 })
})

const local = /@(127\.0\.0\.1|localhost)(:\d+)?\//.test(process.env.DATABASE_URL ?? '')
test('base local: un servicio de 4 días que terminó ayer queda finalizado', { skip: !local && 'Requiere DATABASE_URL local' }, async () => {
  const { db } = await import('../../lib/db')
  const id = crypto.randomUUID()
  // Grúa inactiva del seed (sin otros servicios) y empresa del seed.
  const { error } = await db.from('eventos_agenda').insert({
    id, fecha: ymd(dias(-4)), fecha_hasta: ymd(dias(-1)), hora_inicio: '08:00', hora_fin: '18:00', estado: 'programado',
    grua_id: '00000000-0000-4000-8000-000000000009', empresa_id: '00000000-0000-4000-8001-000000000001', ubicacion: 'ZZ-PRUEBA cron',
  })
  assert.equal(error, null)
  try {
    await transicionarEstadosPendientes(db)
    const { data } = await db.from('eventos_agenda').select('estado').eq('id', id).single()
    assert.equal(data?.estado, 'finalizado')
  } finally {
    await db.from('eventos_agenda').delete().eq('id', id)
    await db.pool().end()
  }
})
