/**
 * lib/agenda.ts — Capa de acceso a datos de la Agenda de Grúas.
 *
 * A diferencia de lib/content.ts (contenido público, cliente anon + fallback estático),
 * estas tablas son 100% privadas (RLS solo `authenticated`, sin policy pública) — se leen
 * SIEMPRE con un cliente autenticado, nunca con el cliente anon, y sin fallback: si no hay
 * sesión, Supabase devuelve vacío/error por RLS.
 *
 * Cada getter acepta un `db` opcional al final — por defecto usa el cliente
 * cookie-based (Server Components/Actions del dashboard web); los Route Handlers de
 * app/api/agenda/** le pasan el cliente Bearer-based (lib/supabase-api.ts) para que la
 * app mobile lea exactamente los mismos datos con el mismo RLS, sin duplicar queries.
 */

import type { Db } from '@/lib/db'
import { getServerDb } from '@/lib/session'
import { estadoTransicionado } from '@/lib/agenda-business'
import { addDays, finDiaEfectivoEvento, toDateInput } from '@/lib/agenda-view'

async function resolveClient(db?: Db) {
  return db ?? (await getServerDb())
}

export interface Grua {
  id: string
  nombre: string
  patente: string | null
  capacidad_toneladas: number | null
  tipo: string
  foto_url: string | null
  activo: boolean
  created_at: string
}

export interface EmpresaAgenda {
  id: string
  nombre: string
  contacto: string | null
  telefono: string | null
  notas: string | null
  logo_url: string | null
  tipo: 'frecuente' | 'particular'
  activo: boolean
  created_at: string
}

export interface Operario {
  id: string
  nombre: string
  telefono: string | null
  roles: string[]
  eliminado_at: string | null
  foto_url: string | null
  activo: boolean
  created_at: string
}

export interface EventoAgenda {
  id: string
  fecha: string
  fecha_hasta: string | null
  hora_inicio: string
  hora_fin: string | null
  grua_id: string | null
  empresa_id: string | null
  ubicacion: string | null
  notas: string | null
  estado: string
  created_at: string
  updated_at: string
  grua: { nombre: string } | null
  /** Todas las grúas del servicio (la primera es la principal = grua_id). Nunca vacío si hay grua_id. */
  gruas: { id: string; nombre: string }[]
  empresa: { nombre: string } | null
  operarios: { id: string; nombre: string; roles: string[]; eliminado_at: string | null }[]
}

export async function getGruas({ includeInactive = false } = {}, db?: Db): Promise<Grua[]> {
  const client = await resolveClient(db)
  let query = client.from('gruas').select('*')
  if (!includeInactive) query = query.eq('activo', true)
  const { data, error } = await query.order('nombre', { ascending: true })
  if (error || !data) return []
  return data as Grua[]
}

export async function getEmpresasAgenda({ includeInactive = false } = {}, db?: Db): Promise<EmpresaAgenda[]> {
  const client = await resolveClient(db)
  let query = client.from('empresas_agenda').select('*')
  if (!includeInactive) query = query.eq('activo', true)
  const { data, error } = await query.order('nombre', { ascending: true })
  if (error || !data) return []
  return data as EmpresaAgenda[]
}

export async function getOperarios({ includeInactive = false, eliminados = false } = {}, db?: Db): Promise<Operario[]> {
  const client = await resolveClient(db)
  let query = client.from('operarios').select('*')
  query = eliminados ? query.not('eliminado_at', 'is', null) : query.is('eliminado_at', null)
  if (!includeInactive && !eliminados) query = query.eq('activo', true)
  const { data, error } = await query.order('nombre', { ascending: true })
  if (error || !data) return []
  return data as Operario[]
}

const EVENTO_SELECT =
  '*, grua:gruas(nombre), empresa:empresas_agenda(nombre), eventos_gruas(orden, grua:gruas(id, nombre)), eventos_operarios(operario:operarios(id, nombre, roles, eliminado_at))'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEvento(row: any): EventoAgenda {
  const gruas: EventoAgenda['gruas'] = [...(row.eventos_gruas ?? [])]
    .sort((a: { orden: number }, b: { orden: number }) => a.orden - b.orden)
    .map((eg: { grua: { id: string; nombre: string } | null }) => eg.grua)
    .filter((g: { id: string; nombre: string } | null): g is { id: string; nombre: string } => Boolean(g))
  // Eventos sin filas en eventos_gruas (no deberían existir tras la migración 0004): se muestra la grúa principal.
  if (gruas.length === 0 && row.grua_id && row.grua) gruas.push({ id: row.grua_id, nombre: row.grua.nombre })
  return {
    ...row,
    gruas,
    operarios: (row.eventos_operarios ?? []).map((eo: { operario: EventoAgenda['operarios'][number] }) => eo.operario).filter(Boolean),
  }
}

/**
 * Si el evento debería tener otro estado a esta hora (ver estadoTransicionado),
 * lo persiste (lazy, on-read — no hace falta cron) y lo refleja en el objeto que
 * se devuelve. Best-effort: si el update falla, igual se muestra el estado
 * correcto en esta respuesta, no se bloquea la lectura por eso.
 */
async function aplicarTransicionEstado(evento: EventoAgenda, client: Db): Promise<void> {
  const nuevo = estadoTransicionado(evento)
  if (!nuevo) return
  const { error } = await client.from('eventos_agenda').update({ estado: nuevo }).eq('id', evento.id)
  if (!error) evento.estado = nuevo
}

/**
 * Eventos ordenados por fecha/hora ascendente. `desde`/`hasta` filtran por fecha
 * (YYYY-MM-DD), inclusive — un evento de varios días (fecha_hasta) matchea si su
 * rango se solapa con la ventana pedida, no sólo si empieza adentro (si no, un
 * evento que arrancó antes de `desde` pero sigue vigente desaparecía de la vista).
 */
export async function getEventosAgenda(
  {
    desde,
    hasta,
    gruaId,
    empresaId,
    operarioId,
    throwOnError,
  }: { desde?: string; hasta?: string; gruaId?: string; empresaId?: string; operarioId?: string; throwOnError?: boolean } = {},
  db?: Db,
): Promise<EventoAgenda[]> {
  const client = await resolveClient(db)
  let query = client.from('eventos_agenda').select(EVENTO_SELECT)
  if (hasta) query = query.lte('fecha', hasta)
  // Un turno nocturno sin `fecha_hasta` (22:00->02:00) sigue vigente el día
  // siguiente a `fecha`, así que además de `fecha.gte.desde` hay que traer
  // los eventos sin fecha_hasta que arrancaron el día anterior a `desde` —
  // si no cruzan medianoche, el filtro post-fetch de abajo (finDiaEfectivo)
  // los descarta igual. Sin este día extra, la vista Día/Semana/Mes de
  // `desde` no traía de la base ese evento en absoluto.
  if (desde) {
    const desdePrev = toDateInput(addDays(new Date(`${desde}T00:00:00`), -1))
    query = query.or(`fecha_hasta.gte.${desde},and(fecha_hasta.is.null,fecha.gte.${desdePrev})`)
  }
  if (gruaId) {
    // M2M vía eventos_gruas: una grúa secundaria también cuenta en su historial/ocupación.
    const { data: relsGrua, error: errGrua } = await client.from('eventos_gruas').select('evento_id').eq('grua_id', gruaId)
    if (errGrua && throwOnError) throw new Error(errGrua.message)
    const eventoIdsGrua = (relsGrua ?? []).map((r) => r.evento_id)
    if (eventoIdsGrua.length === 0) return []
    query = query.in('id', eventoIdsGrua)
  }
  if (empresaId) query = query.eq('empresa_id', empresaId)
  if (operarioId) {
    // M2M vía eventos_operarios, no una columna de eventos_agenda — hay que
    // resolver primero qué eventos tienen a este operario.
    const { data: rels, error: errOperario } = await client.from('eventos_operarios').select('evento_id').eq('operario_id', operarioId)
    if (errOperario && throwOnError) throw new Error(errOperario.message)
    const eventoIds = (rels ?? []).map((r) => r.evento_id)
    if (eventoIds.length === 0) return []
    query = query.in('id', eventoIds)
  }
  const { data, error } = await query
    .order('fecha', { ascending: true })
    .order('hora_inicio', { ascending: true })
  if (error || !data) {
    if (throwOnError) throw new Error(error?.message ?? 'No se pudieron cargar los eventos')
    return []
  }
  let eventos = data.map(mapEvento)
  if (desde) {
    eventos = eventos.filter((ev) => finDiaEfectivoEvento(ev) >= desde)
  }
  await Promise.all(eventos.map((ev) => aplicarTransicionEstado(ev, client)))
  return eventos
}

export async function getEventoAgendaById(id: string, db?: Db): Promise<EventoAgenda | null> {
  const client = await resolveClient(db)
  const { data, error } = await client
    .from('eventos_agenda')
    .select(EVENTO_SELECT)
    .eq('id', id)
    .single()
  if (error || !data) return null
  const evento = mapEvento(data)
  await aplicarTransicionEstado(evento, client)
  return evento
}
