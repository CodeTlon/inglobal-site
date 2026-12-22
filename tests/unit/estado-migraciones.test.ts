/**
 * Migraciones del arranque: qué error marca el contenedor como unhealthy (lib/estado-migraciones.ts).
 *   npx tsx --test tests/unit/estado-migraciones.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { esErrorDeConexion, estadoMigraciones, marcarMigraciones } from '../../lib/estado-migraciones'
import { GET as live } from '../../app/api/health/live/route'

const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

test('la base no responde: error de conexión (se reintenta, el contenedor sigue vivo)', () => {
  assert.equal(esErrorDeConexion(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })), true)
  assert.equal(esErrorDeConexion(new Error('timeout exceeded when trying to connect')), true)
  assert.equal(esErrorDeConexion(pgError('08006')), true)
  assert.equal(esErrorDeConexion(pgError('57P01')), true)
  assert.equal(esErrorDeConexion(pgError('53300')), true)
})

test('la base respondió y la migración falló: error de SQL', () => {
  assert.equal(esErrorDeConexion(pgError('42P07')), false)
  assert.equal(esErrorDeConexion(pgError('23505')), false)
  // drizzle envuelve el error de pg
  assert.equal(esErrorDeConexion(Object.assign(new Error('Failed query'), { cause: pgError('42601') })), false)
})

test('/api/health/live: 503 solo si falló una migración con la base respondiendo', async () => {
  marcarMigraciones({ estado: 'ok' })
  assert.equal(live().status, 200)
  marcarMigraciones({ estado: 'error_base', detalle: 'ECONNREFUSED' })
  assert.equal(live().status, 200)
  marcarMigraciones({ estado: 'error_sql', detalle: '42P07' })
  const r = live()
  assert.equal(r.status, 503)
  assert.equal((await r.json()).status, 'migracion_fallida')
  marcarMigraciones({ estado: 'ok' })
  assert.equal(estadoMigraciones().estado, 'ok')
})
