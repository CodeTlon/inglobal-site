/**
 * Consentimiento de cookies. Lo usan CookieConsent, GoogleAnalytics, MetaPixel y el script del <head>
 * (lib/meta-pixel-script.ts).
 * - Google Analytics: solo si se acepta (`'granted'`).
 * - Píxel de Meta: activo salvo rechazo (`pixelPermitido()`), decisión aprobada por InGlobal el 2026-12-22.
 * La clave es nueva (v2): la anterior, `igb_cookie_consent`, solo cubría analíticas. Un "aceptar" viejo se
 * vuelve a preguntar; un "rechazar" viejo se sigue respetando.
 */
export const CONSENT_KEY = 'igb_cookie_consent_v2'
export const LEGACY_KEY = 'igb_cookie_consent'

/** Se emite al guardar una decisión (MetaPixel arranca sin recargar la página). */
export const CONSENT_EVENT = 'igb:consent'
/** Lo emite "Configurar cookies" del footer para volver a mostrar el banner. */
export const OPEN_CONSENT_EVENT = 'igb:open-consent'

export type ConsentChoice = 'granted' | 'denied'

export function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    if (v === 'granted' || v === 'denied') return v
    return localStorage.getItem(LEGACY_KEY) === 'denied' ? 'denied' : null
  } catch {
    return null
  }
}

/** El píxel de Meta (navegador y API de conversiones) mide salvo que la persona lo haya rechazado. */
export function pixelPermitido(): boolean {
  return readConsent() !== 'denied'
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
