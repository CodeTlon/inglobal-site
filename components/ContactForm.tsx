'use client'
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { sendContact } from '@/app/actions/contact'
import { Send, Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import { FORM_MIN_MS, HONEYPOT_FIELD, TIMER_FIELD } from '@/lib/spam'
import { pixelPermitido } from '@/lib/consent'
import { CONTACT_MAX } from '@/lib/validations/contact'
import { enviarEventoMeta, META_EVENT_ID_FIELD, META_OK_FIELD, nuevoEventId } from '@/lib/meta-eventos'

// Fallback si por lo que sea no llegó la prop `services` (ej. el fallback de
// Suspense en ContactFormWrapper, que renderiza antes de tener searchParams).
// La lista real sale de la tabla `servicios` — dar de alta un servicio nuevo
// en el dashboard lo agrega acá solo, no hace falta tocar código.
const FALLBACK_SERVICES = [
  { slug: 'gruas-telescopicas', title: 'Grúas Telescópicas' },
  { slug: 'hidrogruas', title: 'Hidrogrúas' },
  { slug: 'movimientos-pesados', title: 'Movimientos Pesados' },
  { slug: 'traslados', title: 'Traslados con Carretones' },
  { slug: 'montajes', title: 'Montajes Industriales' },
]

function SubmitButton({ pending }: { pending: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full bg-igb-yellow text-igb-on-yellow py-4 rounded-md font-headline font-bold text-base hover:brightness-95 transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
    >
      {pending ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          Enviando...
        </>
      ) : (
        <>
          <Send className="w-4 h-4" />
          Enviar Consulta
        </>
      )}
    </button>
  )
}

const inputClass =
  'w-full bg-igb-surface-low border-b-2 border-igb-outline focus:border-igb-yellow-dark outline-hidden px-0 py-3 text-igb-on-surface text-sm placeholder:text-igb-secondary/50 transition-colors'

const labelClass = 'block text-xs font-bold text-igb-secondary uppercase tracking-wider mb-1'

interface ContactFormProps {
  defaultService?: string
  services?: { slug: string; title: string }[]
}

export default function ContactForm({ defaultService, services }: ContactFormProps) {
  const [state, dispatch, pending] = useActionState(sendContact, null)
  // Lead de Meta: el event_id se genera en cada envío y viaja en un campo oculto, así el servidor
  // (API de conversiones) y el navegador (píxel) mandan el mismo y Meta lo cuenta una vez.
  const eventIdRef = useRef<string | null>(null)
  const leadEnviadoRef = useRef(false)
  // onSubmit + startTransition en vez de `action={...}`: con `action`, React 19 vacía el formulario al
  // terminar aunque el servidor devuelva un error, y la persona perdía todo lo escrito.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    eventIdRef.current = nuevoEventId()
    formData.set(META_EVENT_ID_FIELD, eventIdRef.current)
    formData.set(META_OK_FIELD, pixelPermitido() ? '1' : '0')
    startTransition(() => dispatch(formData))
  }
  useEffect(() => {
    // Solo una consulta real (`registrada`): el spam descartado responde éxito sin registrada.
    if (!state?.registrada || leadEnviadoRef.current || !eventIdRef.current) return
    leadEnviadoRef.current = true
    enviarEventoMeta('Lead', undefined, eventIdRef.current)
  }, [state])
  // Anti-spam (ver lib/spam.ts): el campo `t` pasa a '1' recién a los 3 s de abierto el form.
  // Un bot que lo llena y envía al instante, o que no ejecuta JS, queda descartado en el servidor.
  const [listo, setListo] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setListo(true), FORM_MIN_MS)
    return () => clearTimeout(id)
  }, [])

  if (state?.success) {
    return (
      <div
        data-testid="success-message"
        className="flex flex-col items-center justify-center py-16 text-center gap-4"
      >
        <CheckCircle className="w-16 h-16 text-green-500" />
        <h3 className="text-2xl font-headline font-bold text-igb-on-surface">
          ¡Mensaje enviado!
        </h3>
        <p className="text-igb-secondary max-w-sm">
          Recibimos tu consulta y te respondemos a la brevedad. ¡Gracias por contactarnos!
        </p>
      </div>
    )
  }

  return (
    // method="post": si alguien envía antes de que cargue el JS, los datos no terminan en la URL.
    <form method="post" onSubmit={enviar} className="relative space-y-6">
      <input type="hidden" name={TIMER_FIELD} value={listo ? '1' : '0'} />
      {/* Honeypot: fuera de pantalla, las personas no lo ven ni llegan con Tab; los bots lo completan. */}
      <div aria-hidden="true" className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden">
        <label htmlFor={HONEYPOT_FIELD}>No completar</label>
        <input id={HONEYPOT_FIELD} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {state?.error && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg p-4">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <p className="text-red-700 text-sm">{state.error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label htmlFor="name" className={labelClass}>
            Nombre completo *
          </label>
          <input
            id="name"
            name="name"
            maxLength={CONTACT_MAX.name}
            type="text"
            placeholder="Tu nombre"
            required
            minLength={2}
            title="Ingresá al menos 2 caracteres"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="empresa" className={labelClass}>
            Empresa
          </label>
          <input
            id="empresa"
            name="empresa"
            maxLength={CONTACT_MAX.empresa}
            type="text"
            placeholder="Tu empresa (opcional)"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label htmlFor="email" className={labelClass}>
            Email *
          </label>
          <input
            id="email"
            name="email"
            maxLength={CONTACT_MAX.email}
            type="email"
            placeholder="tu@email.com"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="phone" className={labelClass}>
            Teléfono
          </label>
          <input
            id="phone"
            name="phone"
            maxLength={CONTACT_MAX.phone}
            type="tel"
            placeholder="Tu teléfono"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="servicio" className={labelClass}>
          Servicio de interés
        </label>
        <select
          id="servicio"
          name="servicio"
          defaultValue={defaultService ?? ''}
          className={`${inputClass} cursor-pointer bg-transparent`}
        >
          <option value="">Seleccionar servicio...</option>
          {(services ?? FALLBACK_SERVICES).map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.title}
            </option>
          ))}
          <option value="otro">Otro</option>
        </select>
      </div>

      <div>
        <label htmlFor="contacto-ubicacion" className={labelClass}>
          Ubicación
        </label>
        <input
          id="contacto-ubicacion"
          name="ubicacion"
          maxLength={CONTACT_MAX.ubicacion}
          type="text"
          placeholder="Dirección o zona (opcional)"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="message" className={labelClass}>
          Mensaje *
        </label>
        <textarea
          id="message"
          name="message"
          maxLength={CONTACT_MAX.message}
          rows={5}
          placeholder="Contanos qué necesitás..."
          required
          minLength={10}
          title="Contanos al menos un poco más — mínimo 10 caracteres"
          className={`${inputClass} resize-none`}
        />
      </div>

      <SubmitButton pending={pending} />
    </form>
  )
}
