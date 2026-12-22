import type { Db } from '@/lib/db'
import { estadoTransicionado } from '@/lib/agenda-business'
import { toDateInput, addDays } from '@/lib/agenda-view'

/**
 * Transiciones de estado persistidas por el cron (app/api/agenda/cron/transicionar-estados): cancela reservas
 * vencidas y cierra o inicia servicios según su ventana horaria. Mira los servicios activos que arrancan entre
 * hace 2 días y dentro de 2, MÁS los que arrancaron antes pero tienen `fecha_hasta` dentro de esa ventana
 * (servicios de varios días): antes esos quedaban afuera y no pasaban a "en curso" ni a "finalizado".
 */
export async function transicionarEstadosPendientes(client: Db, now = new Date()): Promise<{ revisados: number; actualizados: number }> {
  const desde = toDateInput(addDays(now, -2))
  const hasta = toDateInput(addDays(now, 2))

  const { data: eventos, error } = await client
    .from('eventos_agenda')
    .select('id, estado, fecha, fecha_hasta, hora_inicio, hora_fin')
    .in('estado', ['reserva', 'programado', 'en_curso'])
    .lte('fecha', hasta)
    .or(`fecha.gte.${desde},fecha_hasta.gte.${desde}`)
  if (error) throw new Error(error.message)

  let actualizados = 0
  for (const ev of eventos ?? []) {
    const nuevo = estadoTransicionado(ev, now)
    if (!nuevo) continue
    // Best-effort, igual criterio que aplicarTransicionEstado: si un update puntual falla no aborta el resto.
    const { error: updateError } = await client.from('eventos_agenda').update({ estado: nuevo }).eq('id', ev.id)
    if (!updateError) actualizados++
  }
  return { revisados: eventos?.length ?? 0, actualizados }
}
