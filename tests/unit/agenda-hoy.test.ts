/**
 * "Hoy" al crear un servicio de agenda: hora de Córdoba, no la del servidor (UTC en el contenedor).
 *   npx tsx --test tests/unit/agenda-hoy.test.ts
 */
process.env.TZ = 'UTC' // como el contenedor de producción
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { crearEventoSchema } from '../../lib/validations/agenda'

const evento = (fecha: string) => ({ fecha, hora_inicio: '23:00', hora_fin: '23:45', grua_id: crypto.randomUUID(), empresa_id: crypto.randomUUID() })

test('a las 22:30 de Córdoba (01:30 UTC del día siguiente) se puede crear un servicio para hoy', () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T01:30:00Z') })
  try {
    assert.equal(crearEventoSchema.safeParse(evento('2026-12-22')).success, true)
    assert.equal(crearEventoSchema.safeParse(evento('2026-12-21')).success, false)
  } finally {
    mock.timers.reset()
  }
})

test('a las 00:30 de Córdoba ya no se acepta el día anterior', () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T03:30:00Z') })
  try {
    assert.equal(crearEventoSchema.safeParse(evento('2026-12-22')).success, false)
    assert.equal(crearEventoSchema.safeParse(evento('2026-12-23')).success, true)
  } finally {
    mock.timers.reset()
  }
})
