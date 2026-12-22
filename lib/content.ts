/**
 * lib/content.ts — Capa de acceso a datos para el sitio de Inglobal.
 *
 * Contrato de tipos e interfaces consumido por el frontend y el dashboard.
 * Siempre con fallback a datos estáticos si la base falla o no está configurada.
 */

import { cache } from 'react'
import { db } from '@/lib/db'
import {
  FALLBACK_SITE_SETTINGS,
  FALLBACK_MONTAJES,
  FALLBACK_CLIENTES,
  FALLBACK_SERVICIOS,
  FALLBACK_GALERIA,
} from '@/lib/constants'

// ─────────────────────────────────────────────────────────────
// Tipos exportados — usados en constants.ts y por el frontend
// ─────────────────────────────────────────────────────────────

export interface Montaje {
  id:            string
  slug:          string
  title:         string
  excerpt:       string | null
  content:       string | null
  cover_image:   string | null
  cover_image_focal?: string | null
  cover_image_focal_mobile?: string | null
  banner_image?: string | null
  banner_image_focal?: string | null
  banner_image_focal_mobile?: string | null
  tags:          string[]
  display_order: number
  published:     boolean
  created_at:    string
  updated_at:    string
}

export interface Cliente {
  id:          string
  slug:        string
  name:        string
  logo:        string
  logo_focal?: string | null
  logo_focal_mobile?: string | null
  bio:         string | null
  content:     string | null
  tiene_blog:  boolean
  featured:    boolean
  work_rank:   number
  published:   boolean
  created_at:  string
  updated_at:  string
}

export interface Servicio {
  id:            string
  slug:          string
  title:         string
  desc:          string
  excerpt:       string
  specs:         string[]
  img:           string
  icon:          string
  display_order: number
  published:     boolean
  created_at:    string
  updated_at:    string
}

export interface Galeria {
  id:               string
  imagen:           string
  alt:              string
  col_span_mobile:  number
  row_span_mobile:  number
  col_span_desktop: number
  row_span_desktop: number
  display_order:    number
  published:        boolean
  created_at:       string
  updated_at:       string
}

/** Un "trabajo" (proyecto/artículo) hecho para un cliente puntual. */
export interface Trabajo {
  id:            string
  cliente_id:    string
  slug:          string
  title:         string
  excerpt:       string | null
  content:       string
  cover_image:   string | null
  youtube_url:   string | null
  fecha:         string | null
  attachment_url: string | null
  cover_image_focal?: string | null
  cover_image_focal_mobile?: string | null
  banner_image?: string | null
  banner_image_focal?: string | null
  banner_image_focal_mobile?: string | null
  banner_overlay_opacity?: number | null
  banner_overlay_opacity_mobile?: number | null
  display_order: number
  published:     boolean
  created_at:    string
  updated_at:    string
}

// ─────────────────────────────────────────────────────────────
// Helper: detectar si la base está configurada
// ─────────────────────────────────────────────────────────────
function isPlaceholder(): boolean {
  return (
    !process.env.DATABASE_URL
  )
}

// ─────────────────────────────────────────────────────────────
// site_settings
// ─────────────────────────────────────────────────────────────

type SiteSettingsKey =
  | 'hero'
  | 'quienes_somos'
  | 'que_hacemos'
  | 'stats'
  | 'cta_banner'
  | 'clientes_destacados'
  | 'ubicacion'
  | 'footer'
  | 'contacto'
  | 'dashboard_quicklinks'
  | 'servicios_header'
  | 'montajes_header'
  | 'galeria_header'
  | 'clientes_cta'
  | 'contacto_header'
  | 'navbar'
  | 'footer_extra'
  | 'home_gallery'

/**
 * Devuelve el valor de una clave de site_settings, siempre como objeto
 * (un array crudo en DB, ej. seed viejo de `stats`, se normaliza a `{ items: [...] }`).
 * Fallback al valor hardcodeado si la base no responde.
 * Con `cache()` de React: una sola consulta por clave y por pedido (el layout, el footer y la página piden
 * varias veces las mismas, p. ej. `contacto_header`). No mutar el objeto devuelto: es compartido.
 */
export const getSiteSettings = cache(leerSiteSettings)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function leerSiteSettings(key: SiteSettingsKey): Promise<any> {
  if (isPlaceholder()) return FALLBACK_SITE_SETTINGS[key] ?? {}

  try {
    const { data, error } = await db
      .from('site_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle()

    if (error || !data) {
      if (error) console.error(`site_settings[${key}] fetch error:`, error.message)
      return FALLBACK_SITE_SETTINGS[key] ?? {}
    }

    // Todas las keys se consumen como objeto — si la DB tiene un array crudo
    // (seed viejo de `stats`), se normaliza a `{ items: [...] }` antes del merge.
    const dbVal = data.value
    const normalizedDbVal = Array.isArray(dbVal) ? { items: dbVal } : dbVal
    const fallback = FALLBACK_SITE_SETTINGS[key] ?? {}
    return { ...fallback, ...normalizedDbVal }
  } catch (e) {
    console.error(`site_settings[${key}] unexpected error:`, e)
    return FALLBACK_SITE_SETTINGS[key] ?? {}
  }
}

// ─────────────────────────────────────────────────────────────
// montajes
// ─────────────────────────────────────────────────────────────

/** Todos los montajes, ordenados por display_order ASC. `includeUnpublished`: uso exclusivo del dashboard. */
export async function getMontajes({ includeUnpublished = false } = {}): Promise<Montaje[]> {
  if (isPlaceholder()) return FALLBACK_MONTAJES

  try {
    let query = db.from('montajes').select('*')
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.order('display_order', { ascending: true })

    // El respaldo solo si falla la base: una lista vacía (todo despublicado) es una lista vacía.
    if (error || !data) {
      console.error('montajes fetch error:', error?.message)
      return FALLBACK_MONTAJES
    }
    return data as Montaje[]
  } catch (e) {
    console.error('montajes unexpected error:', e)
    return FALLBACK_MONTAJES
  }
}

/** Un montaje por slug. Null si no existe. `includeUnpublished`: uso exclusivo del dashboard. */
export async function getMontaje(slug: string, { includeUnpublished = false } = {}): Promise<Montaje | null> {
  if (isPlaceholder()) return FALLBACK_MONTAJES.find((m) => m.slug === slug) ?? null

  try {
    let query = db.from('montajes').select('*').eq('slug', slug)
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.maybeSingle()

    // Sin fila = no existe o está despublicado: 404. El respaldo de constants.ts solo si falla la base
    // (antes un montaje despublicado con ficha de respaldo seguía visible).
    if (error) {
      console.error(`montaje[${slug}] fetch error:`, error.message)
      return FALLBACK_MONTAJES.find((m) => m.slug === slug) ?? null
    }
    return (data as Montaje | null) ?? null
  } catch (e) {
    console.error(`montaje[${slug}] unexpected error:`, e)
    return FALLBACK_MONTAJES.find((m) => m.slug === slug) ?? null
  }
}

// ─────────────────────────────────────────────────────────────
// clientes
// ─────────────────────────────────────────────────────────────

/** Todos los clientes, ordenados por work_rank DESC. `includeUnpublished`: uso exclusivo del dashboard. `onlyFeatured`: solo destacados (carrusel del home). */
export async function getClientes({
  includeUnpublished = false,
  onlyFeatured = false,
}: { includeUnpublished?: boolean; onlyFeatured?: boolean } = {}): Promise<Cliente[]> {
  if (isPlaceholder()) return onlyFeatured ? FALLBACK_CLIENTES.filter((c) => c.featured) : FALLBACK_CLIENTES

  try {
    let query = db.from('clientes').select('*')
    if (!includeUnpublished) query = query.eq('published', true)
    if (onlyFeatured) query = query.eq('featured', true)
    const { data, error } = await query.order('work_rank', { ascending: false })

    // El respaldo solo si falla la base: una lista vacía (todo despublicado) es una lista vacía.
    if (error || !data) {
      console.error('clientes fetch error:', error?.message)
      return onlyFeatured ? FALLBACK_CLIENTES.filter((c) => c.featured) : FALLBACK_CLIENTES
    }
    return data as Cliente[]
  } catch (e) {
    console.error('clientes unexpected error:', e)
    return FALLBACK_CLIENTES
  }
}

/** Un cliente por slug. Null si no existe. `includeUnpublished`: uso exclusivo del dashboard. */
export async function getCliente(slug: string, { includeUnpublished = false } = {}): Promise<Cliente | null> {
  if (isPlaceholder()) return FALLBACK_CLIENTES.find((c) => c.slug === slug) ?? null

  try {
    let query = db.from('clientes').select('*').eq('slug', slug)
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.maybeSingle()

    // Sin fila = no existe o está despublicado: 404. El respaldo solo si falla la base.
    if (error) {
      console.error(`cliente[${slug}] fetch error:`, error.message)
      return FALLBACK_CLIENTES.find((c) => c.slug === slug) ?? null
    }
    return (data as Cliente | null) ?? null
  } catch (e) {
    console.error(`cliente[${slug}] unexpected error:`, e)
    return FALLBACK_CLIENTES.find((c) => c.slug === slug) ?? null
  }
}

// ─────────────────────────────────────────────────────────────
// servicios
// ─────────────────────────────────────────────────────────────

/** Todos los servicios, ordenados por display_order ASC. `includeUnpublished`: uso exclusivo del dashboard. */
export async function getServicios({ includeUnpublished = false } = {}): Promise<Servicio[]> {
  if (isPlaceholder()) return FALLBACK_SERVICIOS

  try {
    let query = db.from('servicios').select('*')
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.order('display_order', { ascending: true })

    if (error || !data || data.length === 0) {
      if (error) console.error('servicios fetch error:', error.message)
      return FALLBACK_SERVICIOS
    }
    return data as Servicio[]
  } catch (e) {
    console.error('servicios unexpected error:', e)
    return FALLBACK_SERVICIOS
  }
}

// ─────────────────────────────────────────────────────────────
// trabajos (artículos internos de un cliente — "cada cliente es su mini-blog")
// ─────────────────────────────────────────────────────────────
// Sin fallback estático: es contenido puramente CMS, no hay datos previos que preservar.

/** Todos los trabajos publicados de un cliente, ordenados por display_order ASC. */
export async function getTrabajos(clienteId: string, { includeUnpublished = false } = {}): Promise<Trabajo[]> {
  if (isPlaceholder()) return []

  try {
    let query = db.from('trabajos').select('*').eq('cliente_id', clienteId)
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.order('display_order', { ascending: true })

    if (error || !data) {
      if (error) console.error('trabajos fetch error:', error.message)
      return []
    }
    return data as Trabajo[]
  } catch (e) {
    console.error('trabajos unexpected error:', e)
    return []
  }
}

/** Un trabajo publicado por cliente + slug. Null si no existe. */
export async function getTrabajo(clienteId: string, slug: string): Promise<Trabajo | null> {
  if (isPlaceholder()) return null

  try {
    const { data, error } = await db
      .from('trabajos')
      .select('*')
      .eq('cliente_id', clienteId)
      .eq('slug', slug)
      .eq('published', true)
      .single()

    if (error || !data) {
      if (error) console.error(`trabajo[${slug}] fetch error:`, error.message)
      return null
    }
    return data as Trabajo
  } catch (e) {
    console.error(`trabajo[${slug}] unexpected error:`, e)
    return null
  }
}

/** Un trabajo por ID (sin filtrar published — uso interno del dashboard). */
export async function getTrabajoById(id: string): Promise<Trabajo | null> {
  if (isPlaceholder()) return null

  try {
    const { data, error } = await db
      .from('trabajos')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) return null
    return data as Trabajo
  } catch (e) {
    console.error(`trabajo[${id}] unexpected error:`, e)
    return null
  }
}

// ─────────────────────────────────────────────────────────────
// galeria
// ─────────────────────────────────────────────────────────────

/** Todas las imágenes de galería, ordenadas por display_order ASC. `includeUnpublished`: uso exclusivo del dashboard. */
export async function getGaleria({ includeUnpublished = false } = {}): Promise<Galeria[]> {
  if (isPlaceholder()) return FALLBACK_GALERIA

  try {
    let query = db.from('galeria').select('*')
    if (!includeUnpublished) query = query.eq('published', true)
    const { data, error } = await query.order('display_order', { ascending: true })

    if (error || !data || data.length === 0) {
      if (error) console.error('galeria fetch error:', error.message)
      return FALLBACK_GALERIA
    }
    return data as Galeria[]
  } catch (e) {
    console.error('galeria unexpected error:', e)
    return FALLBACK_GALERIA
  }
}

/** Una imagen de galería por ID (sin filtrar published — uso interno del dashboard). */
export async function getGaleriaItem(id: string): Promise<Galeria | null> {
  if (isPlaceholder()) return FALLBACK_GALERIA.find((g) => g.id === id) ?? null

  try {
    const { data, error } = await db.from('galeria').select('*').eq('id', id).single()

    if (error || !data) return null
    return data as Galeria
  } catch (e) {
    console.error(`galeria[${id}] unexpected error:`, e)
    return null
  }
}
