'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { pixelPermitido, subscribeConsent } from '@/lib/consent'
import { enviarEventoMeta, medioDeContacto } from '@/lib/meta-eventos'

/**
 * Píxel de Meta: activo salvo que la persona lo rechace. El código base ya viene en el <head>
 * (lib/meta-pixel-script.ts); acá van un PageView por página (carga + cada navegación interna) y el evento
 * Contact en los clics a WhatsApp o teléfono. Nunca en /dashboard ni /agenda-tv (lo filtra enviarEventoMeta).
 */
export default function MetaPixel() {
  const permitido = useSyncExternalStore(subscribeConsent, pixelPermitido, () => false)
  const pathname = usePathname()
  const ultimaRef = useRef<string | null>(null)

  useEffect(() => {
    if (!permitido || !pathname) return
    // La ruta se recuerda aunque esté excluida: volver del panel al sitio cuenta como página nueva.
    if (ultimaRef.current === pathname) return
    ultimaRef.current = pathname
    enviarEventoMeta('PageView')
  }, [permitido, pathname])

  useEffect(() => {
    // Fase de captura: el clic se registra antes de que el enlace saque a la persona de la página.
    // En el panel hay enlaces tel: a clientes: enviarEventoMeta los descarta por la ruta.
    function alClic(e: MouseEvent) {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!(a instanceof HTMLAnchorElement)) return
      const medio = medioDeContacto(a.href)
      if (medio) enviarEventoMeta('Contact', { medio })
    }
    document.addEventListener('click', alClic, true)
    return () => document.removeEventListener('click', alClic, true)
  }, [])

  return null
}
