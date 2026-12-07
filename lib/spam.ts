/**
 * Filtros anti-spam del formulario de contacto (`app/actions/contact.ts`). Sin servicios externos.
 * Contexto: un bot mandaba varias consultas por día con texto al azar en todos los campos
 * (`JmtDgzaSvuHpkbRExdQC`, `OXDYftVQrVlGfaBsChMzS`) y emails de terceros. Lo que se marca como spam
 * se descarta en silencio (se le responde "éxito" para que el bot no se adapte).
 */

/** Nombre del campo trampa: invisible para las personas, los bots que llenan todo lo completan. */
export const HONEYPOT_FIELD = 'ref_interna'
/** Campo que el form pone en '1' recién después de `FORM_MIN_MS` de abierto (lo setea JS en el cliente). */
export const TIMER_FIELD = 't'
export const FORM_MIN_MS = 3000

/**
 * Una sola "palabra" de 10+ letras ASCII, sin espacios, con 4+ cambios mayúscula↔minúscula adentro
 * (ej. `JmtDgzaSvuHpkb`). Un nombre, empresa o mensaje real no tiene esa forma.
 */
export function esTextoBasura(valor: unknown): boolean {
  if (typeof valor !== 'string') return false
  const s = valor.trim()
  if (!/^[A-Za-z]{10,}$/.test(s)) return false
  let cambios = 0
  for (let i = 1; i < s.length; i++) {
    const antes = s[i - 1] === s[i - 1].toUpperCase()
    const ahora = s[i] === s[i].toUpperCase()
    if (antes !== ahora) cambios++
  }
  return cambios >= 4
}

/** Chequeos sobre el FormData crudo, antes de validar con zod. */
export function motivoSpamForm(formData: FormData): string | null {
  const trampa = formData.get(HONEYPOT_FIELD)
  if (typeof trampa === 'string' && trampa.trim() !== '') return 'honeypot'
  if (formData.get(TIMER_FIELD) !== '1') return 'enviado demasiado rápido o sin JS'
  return null
}

/** Chequeos sobre los datos ya validados. */
export function motivoSpamDatos(d: { name: string; empresa?: string; ubicacion?: string; message: string }): string | null {
  if (esTextoBasura(d.message)) return 'mensaje al azar'
  if (esTextoBasura(d.name) && (esTextoBasura(d.empresa) || esTextoBasura(d.ubicacion))) return 'nombre y empresa/ubicación al azar'
  return null
}
