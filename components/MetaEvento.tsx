'use client'

import { useEffect, useRef } from 'react'
import { enviarEventoMeta, type ParamsMeta } from '@/lib/meta-eventos'

/**
 * Manda un evento de Meta al mostrarse la página (ViewContent en servicios y detalles, ViewCategory en
 * listados). Una vez por visita: el ref evita repetirlo por re-render o por el doble efecto de Strict Mode;
 * volver a entrar a la página monta el componente de nuevo y cuenta como otra visita.
 */
export default function MetaEvento({ evento, params }: { evento: 'ViewContent' | 'ViewCategory'; params: ParamsMeta }) {
  const enviado = useRef(false)
  useEffect(() => {
    if (enviado.current) return
    enviado.current = true
    enviarEventoMeta(evento, params)
  }, [evento, params])
  return null
}
