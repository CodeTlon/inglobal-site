'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import QRCode from 'qrcode'

/**
 * QR con la URL absoluta de /agenda-tv — solo para no tener que tipear la URL
 * en el navegador de la tele al configurarla. No reemplaza el login: la TV
 * igual hace login una vez y la sesión queda persistida.
 *
 * El QR se genera en el navegador (data: URL) y no con un servicio externo:
 * la CSP de next.config.mjs (img-src) bloquea dominios de terceros.
 */
export default function AgendaTvQrLink() {
  // El origen solo existe en el navegador: en el servidor queda vacío y el QR aparece tras hidratar.
  const origen = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => '',
  )
  const url = origen ? `${origen}/agenda-tv` : ''
  const [qr, setQr] = useState<{ url: string; dataUrl: string } | null>(null)

  useEffect(() => {
    if (!url) return
    let vigente = true
    QRCode.toDataURL(url, { width: 200, margin: 1, color: { dark: '#191c1d', light: '#ffffff' } })
      .then((dataUrl) => { if (vigente) setQr({ url, dataUrl }) })
      .catch(() => {})
    return () => { vigente = false }
  }, [url])

  if (!url) return null
  const dataUrl = qr?.url === url ? qr.dataUrl : null

  return (
    <div className="flex items-center gap-4 bg-white rounded-xl p-4 border border-zinc-200 shadow-xs">
      {dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dataUrl} alt="QR para abrir la Agenda en la TV" width={100} height={100} className="rounded-sm shrink-0" />
      ) : (
        <div className="w-[100px] h-[100px] rounded-sm shrink-0 bg-zinc-100" aria-hidden />
      )}
      <div className="min-w-0">
        <p className="text-sm font-headline font-bold text-zinc-900">Agenda en TV</p>
        <p className="text-xs text-zinc-400 mt-1">
          Escaneá con el celu para conseguir la URL y abrirla en el navegador de la tele.
          Se inicia sesión una sola vez y después la sesión queda guardada.
        </p>
        <p className="text-xs text-zinc-500 mt-1 break-all">{url}</p>
      </div>
    </div>
  )
}
