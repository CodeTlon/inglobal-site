/**
 * Borrado de archivos reemplazados al guardar (lib/storage.ts → mediaReemplazada). Sin disco ni base:
 *   npx tsx --test tests/unit/media-reemplazada.test.ts
 */
process.env.STORAGE_PUBLIC_URL = 'https://www.gruasinglobal.com/media'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mediaReemplazada } from '../../lib/storage'

const M = 'https://www.gruasinglobal.com/media'

test('foto reemplazada: se borra la vieja, no la nueva', () => {
  assert.deepEqual(mediaReemplazada({ cover_image: `${M}/montajes/a.webp` }, { cover_image: `${M}/montajes/b.webp` }), [`${M}/montajes/a.webp`])
})

test('"Quitar" y guardar: se borra la que estaba', () => {
  assert.deepEqual(mediaReemplazada({ logo: `${M}/clientes/a.webp` }, { logo: '' }), [`${M}/clientes/a.webp`])
})

test('sin cambios, o un campo que el formulario no mandó: no se borra nada', () => {
  assert.deepEqual(mediaReemplazada({ img: `${M}/s/a.webp` }, { img: `${M}/s/a.webp` }), [])
  assert.deepEqual(mediaReemplazada({ foto_url: `${M}/gruas/a.webp`, nombre: 'G1' }, { nombre: 'G2' }), [])
  assert.deepEqual(mediaReemplazada(null, { img: `${M}/s/a.webp` }), [])
})

test('si la misma foto pasa a otro campo, no se borra', () => {
  assert.deepEqual(mediaReemplazada({ cover_image: `${M}/x.webp`, banner_image: '' }, { cover_image: '', banner_image: `${M}/x.webp` }), [])
})

test('imágenes dentro del HTML del editor y del JSON de site_settings', () => {
  const antes = { content: `<p>hola</p><img src="${M}/trabajos/a.webp"><img src="${M}/trabajos/b.webp">` }
  const despues = { content: `<p>hola</p><img src="${M}/trabajos/b.webp">` }
  assert.deepEqual(mediaReemplazada(antes, despues), [`${M}/trabajos/a.webp`])
  assert.deepEqual(
    mediaReemplazada({ item1_src: `${M}/home/1.webp`, item2_src: `${M}/home/2.webp?v=3` }, { item1_src: `${M}/home/1.webp`, item2_src: '' }),
    [`${M}/home/2.webp`],
  )
})

test('URLs que no son del almacenamiento propio no se tocan', () => {
  assert.deepEqual(mediaReemplazada({ img: '/images/igb-1.webp', video: 'https://www.youtube.com/watch?v=x' }, { img: '', video: '' }), [])
})
