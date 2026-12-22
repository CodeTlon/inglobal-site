import { CONSENT_KEY, LEGACY_KEY } from '@/lib/consent'
import { RUTAS_SIN_MEDICION } from '@/lib/meta-eventos'

/**
 * Código base del píxel de Meta para un <script> inline en el <head> (app/layout.tsx): así el píxel está en el
 * HTML que devuelve el servidor y carga antes de hidratar. Hace lo mismo que `cargarPixel` (lib/meta-eventos.ts)
 * más los chequeos que en React hace `enviarEventoMeta`:
 * - nada en /dashboard ni /agenda-tv, ni si la persona rechazó (mismas claves que lib/consent.ts, incluida la
 *   vieja). Si localStorage falla, se comporta como sin decisión (mide).
 * - NO manda PageView: lo manda MetaPixel.tsx, uno por ruta.
 * Devuelve '' si el ID no es numérico (nunca se interpola algo que no sea un ID).
 */
export function metaPixelInlineScript(pixelId: string): string {
  if (!/^\d{5,20}$/.test(pixelId)) return ''
  const rutas = JSON.stringify(RUTAS_SIN_MEDICION)
  return `(function(){
var p=location.pathname,r=${rutas};
for(var i=0;i<r.length;i++){if(p===r[i]||p.indexOf(r[i]+'/')===0)return;}
try{var v=localStorage.getItem(${JSON.stringify(CONSENT_KEY)});
if(v==='denied'||(v!=='granted'&&localStorage.getItem(${JSON.stringify(LEGACY_KEY)})==='denied'))return;}catch(e){}
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];n.disablePushState=!0;n.allowDuplicatePageViews=!0;
t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('set','autoConfig',false,'${pixelId}');
fbq('init','${pixelId}');
})();`
}
