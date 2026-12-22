'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getSessionUser, getServerDb } from '@/lib/session'
import { friendlyError } from '@/lib/friendly-error'
import { galeriaSchema } from '@/lib/validations/galeria'
import { borrarMediaReemplazada, removeMediaUrls } from '@/lib/storage'
import { nextFreeOrder } from '@/lib/ordering'

export type GaleriaState = { success?: boolean; error?: string } | undefined
const LIST_PATH = '/dashboard/galeria'

async function requireUser() {
  const db = await getServerDb()
  const user = await getSessionUser()
  if (!user) throw new Error('No autenticado.')
  return db
}

function revalidateGaleria() {
  revalidatePath('/galeria')
  revalidatePath('/dashboard/galeria')
}

function parse(formData: FormData) {
  return galeriaSchema.safeParse({
    imagen:           formData.get('imagen'),
    alt:              formData.get('alt'),
    col_span_mobile:  formData.get('col_span_mobile'),
    row_span_mobile:  formData.get('row_span_mobile'),
    col_span_desktop: formData.get('col_span_desktop'),
    row_span_desktop: formData.get('row_span_desktop'),
    display_order:    formData.get('display_order'),
    published:        formData.get('published'),
  })
}

export async function createGaleriaItem(
  prevState: unknown,
  formData: FormData,
): Promise<GaleriaState> {
  try {
    const db = await requireUser()

    const parsed = parse(formData)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
    }

    const display_order = await nextFreeOrder(db, 'galeria', 'display_order', parsed.data.display_order)

    const { error } = await db.from('galeria').insert({
      ...parsed.data,
      display_order,
      updated_at: new Date().toISOString(),
    })

    if (error) return { error: friendlyError(error) }

    revalidateGaleria()
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`${LIST_PATH}?saved=created`)
}

export async function updateGaleriaItem(
  prevState: unknown,
  formData: FormData,
): Promise<GaleriaState> {
  try {
    const db = await requireUser()

    const id = String(formData.get('id') ?? '').trim()
    if (!id) return { error: 'ID de imagen requerido.' }

    const parsed = parse(formData)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
    }

    const display_order = await nextFreeOrder(db, 'galeria', 'display_order', parsed.data.display_order, { excludeId: id })

    const { data: antes } = await db.from('galeria').select('*').eq('id', id).maybeSingle()
    const cambios = { ...parsed.data, display_order, updated_at: new Date().toISOString() }
    const { error } = await db.from('galeria').update(cambios).eq('id', id)

    if (error) return { error: friendlyError(error) }
    await borrarMediaReemplazada(antes, cambios)

    revalidateGaleria()
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`${LIST_PATH}?saved=updated`)
}

export async function deleteGaleriaItem(
  prevState: unknown,
  formData: FormData,
): Promise<GaleriaState> {
  try {
    const db = await requireUser()

    const id = String(formData.get('id') ?? '').trim()
    if (!id) return { error: 'ID de imagen requerido.' }

    const { data: existing } = await db.from('galeria').select('imagen').eq('id', id).single()

    const { error } = await db.from('galeria').delete().eq('id', id)

    if (error) return { error: friendlyError(error) }

    if (existing) await removeMediaUrls([existing.imagen])

    revalidateGaleria()
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`${LIST_PATH}?saved=deleted`)
}
