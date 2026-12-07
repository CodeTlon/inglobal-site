/**
 * Filtros anti-spam del formulario de contacto (lib/spam.ts). Sin base:  npx tsx --test tests/unit/spam.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { esGmailConPuntos, esTextoBasura, motivoSpamDatos, motivoSpamForm, HONEYPOT_FIELD, TIMER_FIELD } from '../../lib/spam'

// Nombres y empresas tal cual llegaron en los mails del bot (log de Resend, dic-2026).
const DEL_BOT = [
  'GzWXwAXJApbAxrOujdyzz', 'mBMFUSldAWEToHdMga', 'hWKAhDShTSGkcZicjZncZ', 'UDfDapGeFoKilLLTgrU',
  'BmOuuSVHDREchYyDimEZE', 'LagFRHjEvPsdFiFvMeOwBP', 'yzhKGVSNhOBhmPyjWvF', 'SLxNpxQEFPdnDPXwrLKHvn',
  'HZlmsCdSWautogeoAgK', 'eAGxlyJRnOQxpfqcPibf', 'wtttsElnnAPIeLEh', 'msyPfbfacAIoSpozTKDOkI',
  'aSmLkqFuWuocGZExq', 'TfvMYyLSGyZwDLdUr', 'qtMzJtiQLoLkSrSs', 'FfGfXItgzxTfpkajv',
  'PcaZNsxkhAqERQTswBzjSovh', 'IMnhcaltpgtryCdXDgvMHj', 'rtgPiKbHMMrgBgMPvHr', 'JNOHIwfMMuNBJwfbfCYNzrM',
  'JmtDgzaSvuHpkbRExdQC', 'UaCSEIaJIqHPiLcol', 'utgTukKIUYffIMbhzKBcVKty', 'IVYTZdqWltkxwDPLNV',
  'JkBtCPFYPiNPznVdTncX', 'cuvUStgeoQDpRMrt', 'iWVXyISEudELVuifs', 'REqhKmscAnSlSuul',
  'JGmdxejIeLTvyPuplVdU', 'MLIrQFDQyOQyPZQWdg', 'OXDYftVQrVlGfaBsChMzS', 'BGUIUybGdhCEperrTVImOEe',
  'ejdAwTbcCpOTGHmmapCB', 'eMVjpxqcSQJYHIbqQwtMP',
]

const REALES = [
  'Juan Pérez', 'María José', 'YPF S.A.', 'McDonalds', 'Constructora', 'Necesito una grúa de 50 t para el jueves',
  'Hola, quería cotizar un traslado', 'Córdoba', 'MacKenzie', 'INGENIERIA', 'Transportes del Sur SRL', '',
]

test('detecta todo el texto que mandó el bot', () => {
  for (const s of DEL_BOT) assert.equal(esTextoBasura(s), true, s)
})

test('no marca nombres, empresas ni mensajes reales', () => {
  for (const s of REALES) assert.equal(esTextoBasura(s), false, s)
  assert.equal(esTextoBasura(undefined), false)
})

test('motivoSpamDatos: mensaje al azar, o nombre + empresa/ubicación al azar', () => {
  assert.ok(motivoSpamDatos({ name: 'Juan Pérez', message: 'OXDYftVQrVlGfaBsChMzS' }))
  assert.ok(motivoSpamDatos({ name: 'JmtDgzaSvuHpkbRExdQC', empresa: 'UaCSEIaJIqHPiLcol', message: 'Hola, necesito una grúa' }))
  assert.equal(motivoSpamDatos({ name: 'JmtDgzaSvuHpkbRExdQC', empresa: '', ubicacion: '', message: 'Hola, necesito una grúa' }), null)
  assert.equal(motivoSpamDatos({ name: 'Juan Pérez', empresa: 'YPF', ubicacion: 'Córdoba', message: 'Necesito una grúa de 50 t' }), null)
})

function form(campos: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return fd
}

test('motivoSpamForm: honeypot lleno o timer sin cumplir', () => {
  assert.equal(motivoSpamForm(form({ [TIMER_FIELD]: '1', [HONEYPOT_FIELD]: '' })), null)
  assert.ok(motivoSpamForm(form({ [TIMER_FIELD]: '1', [HONEYPOT_FIELD]: 'http://spam' })))
  assert.ok(motivoSpamForm(form({ [TIMER_FIELD]: '0' })))
  assert.ok(motivoSpamForm(form({})))
})

test('gmail con puntos desparramados', () => {
  assert.equal(esGmailConPuntos('c.a.s.con.st.ru.cti.onllc.3@gmail.com'), true)
  assert.ok(motivoSpamDatos({ name: 'Juan Pérez', email: 'c.a.s.con.st.ru.cti.onllc.3@gmail.com', message: 'Necesito una grúa de 50 t' }))
  for (const ok of ['juan.perez@gmail.com', 'juan.carlos.perez@gmail.com', 'slinhoff@live.com', 'a.b.c.d@empresa.com.ar', 'cotizacionesinglobalsrl@gmail.com'])
    assert.equal(esGmailConPuntos(ok), false, ok)
})

test('bot que repite un link en todos los campos', () => {
  const t = 'New message :https://www.gruasinglobal.com/contacto:'
  assert.ok(motivoSpamDatos({ name: t, empresa: t, ubicacion: t, email: 'aliceagito04@gmail.com', message: t }))
  assert.ok(motivoSpamDatos({ name: 'www.algo.com', message: 'Necesito una grúa de 50 t' }))
  // Una persona que pega un link en el mensaje (no en el nombre) pasa.
  assert.equal(motivoSpamDatos({ name: 'Juan Pérez', message: 'Miren la obra: https://maps.app.goo.gl/xyz' }), null)
  // Nombre repetido solo en la empresa (persona que trabaja por su cuenta) pasa.
  assert.equal(motivoSpamDatos({ name: 'Juan Pérez', empresa: 'Juan Pérez', message: 'Necesito una grúa de 50 t' }), null)
})
