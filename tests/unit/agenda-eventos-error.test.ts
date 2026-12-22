/**
 * GET /api/agenda/eventos usa throwOnError: si la base falla, error (500) y no una lista vacía.
 *   npx tsx --test tests/unit/agenda-eventos-error.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventosAgenda } from '../../lib/agenda'
import type { Db } from '../../lib/db'

/** Base falsa: cualquier consulta (encadenada como en lib/db.ts) responde un error. */
function baseCaida(): Db {
  const resultado = { data: null, error: { message: 'connection timeout' } }
  const query: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'lte', 'gte', 'or', 'in', 'order']) query[m] = () => query
  query.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok)
  return { from: () => query } as unknown as Db
}

test('con throwOnError, una base caída lanza (la ruta responde 500)', async () => {
  await assert.rejects(getEventosAgenda({ desde: '2026-12-01', hasta: '2026-12-31', throwOnError: true }, baseCaida()))
  await assert.rejects(getEventosAgenda({ gruaId: crypto.randomUUID(), throwOnError: true }, baseCaida()))
  await assert.rejects(getEventosAgenda({ operarioId: crypto.randomUUID(), throwOnError: true }, baseCaida()))
})

test('sin throwOnError (vistas del panel) sigue devolviendo lista vacía', async () => {
  assert.deepEqual(await getEventosAgenda({ desde: '2026-12-01', hasta: '2026-12-31' }, baseCaida()), [])
})
