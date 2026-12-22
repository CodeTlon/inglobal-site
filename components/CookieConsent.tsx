'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { OPEN_CONSENT_EVENT, readConsent, writeConsent, type ConsentChoice } from '@/lib/consent'

const PLACEHOLDER = 'G-XXXXXXXXXX'

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void
  }
}

// Solo pedimos consentimiento si realmente cargamos GA o el píxel de Meta.
const GA_ID = process.env.NEXT_PUBLIC_GA_ID
const gaActivo = Boolean(GA_ID && GA_ID !== PLACEHOLDER)
const pixelActivo = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID)
export const consentimientoActivo = gaActivo || pixelActivo

function textoCookies() {
  const meta = 'Usamos el píxel de Meta para medir nuestros anuncios en Facebook e Instagram: está activo salvo que lo rechaces.'
  const ga = 'cookies analíticas (Google Analytics) para entender cómo se usa el sitio y mejorarlo'
  if (gaActivo && pixelActivo) return `${meta} Si aceptás, también usamos ${ga}.`
  if (pixelActivo) return meta
  return `Usamos ${ga}, solo si las aceptás.`
}

/**
 * Banner de consentimiento de cookies. Liviano, sin dependencias.
 * Guarda la elección (lib/consent.ts) y actualiza GA4 (Consent Mode v2; el default 'denied' lo setea
 * GoogleAnalytics.tsx antes del config). El píxel de Meta ya está activo salvo rechazo: aceptar no lo cambia,
 * rechazar lo apaga. "Configurar cookies" del footer lo vuelve a abrir.
 */
export default function CookieConsent() {
  const [visible, setVisible] = useState(false)
  const aceptarRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!consentimientoActivo) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lee localStorage (solo existe en el navegador) tras hidratar para decidir si mostrar el banner
    if (readConsent() === null) setVisible(true)
    const abrir = () => setVisible(true)
    window.addEventListener(OPEN_CONSENT_EVENT, abrir)
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, abrir)
  }, [])

  useEffect(() => {
    if (visible) aceptarRef.current?.focus()
  }, [visible])

  function decidir(choice: ConsentChoice) {
    writeConsent(choice)
    window.gtag?.('consent', 'update', {
      analytics_storage: choice,
      ad_storage: choice,
      ad_user_data: choice,
      ad_personalization: choice,
    })
    setVisible(false)
    // El píxel de Meta no se puede descargar de la página y está activo salvo rechazo: al rechazar con el
    // píxel cargado (haya aceptado antes o no) se recarga, y el script del <head> ya no lo vuelve a cargar.
    if (choice === 'denied' && window.fbq) window.location.reload()
  }

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Consentimiento de cookies"
      onKeyDown={(e) => {
        if (e.key === 'Escape') decidir('denied')
      }}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-igb-outline bg-igb-on-surface/95 px-4 py-4 backdrop-blur-sm sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-body text-sm text-white/80">
          {textoCookies()} Más info en nuestra{' '}
          <Link href="/politica-de-privacidad" className="font-semibold text-igb-yellow underline underline-offset-4">
            política de privacidad
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decidir('denied')}
            className="rounded-md border border-white/20 px-4 py-2 font-body text-sm font-semibold text-white/90 transition-colors hover:bg-white/10 active:scale-95"
          >
            Rechazar
          </button>
          <button
            ref={aceptarRef}
            type="button"
            onClick={() => decidir('granted')}
            className="rounded-md bg-igb-yellow px-4 py-2 font-body text-sm font-semibold text-igb-on-yellow transition-opacity hover:opacity-90 active:scale-95"
          >
            Aceptar
          </button>
        </div>
      </div>
    </div>
  )
}
