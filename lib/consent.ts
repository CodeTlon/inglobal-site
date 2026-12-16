/**
 * Consentimiento de cookies (analíticas + publicitarias). Lo usan CookieConsent, GoogleAnalytics y MetaPixel.
 * La clave es nueva (v2): la anterior, `igb_cookie_consent`, solo cubría analíticas, así que a quien
 * ya había aceptado se le vuelve a preguntar ahora que también está el píxel de Meta.
 */
export const CONSENT_KEY = 'igb_cookie_consent_v2'
const LEGACY_KEY = 'igb_cookie_consent'

/** Se emite al guardar una decisión (MetaPixel arranca sin recargar la página). */
export const CONSENT_EVENT = 'igb:consent'
/** Lo emite "Configurar cookies" del footer para volver a mostrar el banner. */
export const OPEN_CONSENT_EVENT = 'igb:open-consent'

export type ConsentChoice = 'granted' | 'denied'

export function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === 'granted' || v === 'denied' ? v : null
  } catch {
    return null
  }
}

export function writeConsent(choice: ConsentChoice) {
  try {
    localStorage.setItem(CONSENT_KEY, choice)
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    /* localStorage no disponible: la decisión vale solo para esta página */
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }))
}

export function subscribeConsent(cb: () => void) {
  window.addEventListener(CONSENT_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(CONSENT_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}
