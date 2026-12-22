/**
 * Validación del formulario de contacto: largos máximos (lib/validations/contact.ts).
 *   npx tsx --test tests/unit/contact-schema.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONTACT_MAX, contactSchema } from '../../lib/validations/contact'

const ok = { name: 'Persona', empresa: 'Empresa', email: 'persona@example.com', phone: '351 000', servicio: 'hidrogruas', ubicacion: 'Córdoba', message: 'Necesito una grúa para el lunes.' }

test('una consulta normal pasa', () => {
  assert.equal(contactSchema.safeParse(ok).success, true)
})

test('cada campo en su máximo pasa y uno más no', () => {
  for (const [campo, max] of Object.entries(CONTACT_MAX)) {
    const relleno = campo === 'email' ? `${'a'.repeat(max - '@example.com'.length)}@example.com` : 'a'.repeat(max)
    assert.equal(contactSchema.safeParse({ ...ok, [campo]: relleno }).success, true, `${campo} en ${max}`)
    const largo = campo === 'email' ? `a${relleno}` : `${relleno}a`
    assert.equal(contactSchema.safeParse({ ...ok, [campo]: largo }).success, false, `${campo} en ${max + 1}`)
  }
})
