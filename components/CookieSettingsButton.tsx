'use client'

import { OPEN_CONSENT_EVENT } from '@/lib/consent'
import { consentimientoActivo } from '@/components/CookieConsent'

/** "Configurar cookies" del footer: vuelve a abrir el banner para cambiar la elección. */
export default function CookieSettingsButton({ className }: { className?: string }) {
  if (!consentimientoActivo) return null
  return (
    <li>
      <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
        Configurar cookies
      </button>
    </li>
  )
}
