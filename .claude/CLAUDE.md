# Grúas InGlobal — ver AGENTS.md

Sitio institucional + dashboard CMS de Grúas InGlobal S.R.L., Next.js 16 + React 19 + Tailwind 4 con Postgres propio, desplegado en Coolify en los tres entornos. Producción (`main`) también corre en Coolify y `www.gruasinglobal.com` ya apunta ahí (verificado 2026-12-16); Vercel/Supabase no sirven tráfico.

**Este archivo ya no es la fuente de verdad.** Todo el contexto real del proyecto (arquitectura, stack, modelo de datos, convenciones, decisiones, estado actual, issues conocidos, preguntas abiertas) vive en:

- **`AGENTS.md`** (raíz del repo) — entrada corta, comandos, convenciones críticas no negociables.
- **`.ai/context/`** — capa profunda, un archivo por tipo de contenido. Empezar por `.ai/context/00_INDEX.md`.

Al cerrar una sesión de mantenimiento (`/cerrar`), actualizar `.ai/context/` (y `AGENTS.md` si cambia una convención crítica) — no este archivo.

## Quirks
- `proxy.ts` reemplaza a `middleware.ts` (Next 16). `npm run lint` = `eslint .` (config plana).
- Para probar la imagen Docker: `docker build .` (sin build-args alcanza en este proyecto).
- `npm audit` completo muestra `braces` (cadena de `eslint-config-next`): es de lint y no tiene parche; el gate es `npm audit --omit=dev` en 0.
- Tailwind 4: sin clases pegadas a `${}`, sin utilidades propias llamadas `delay-`, `duration-`, etc.

## Historial de Cambios
| Fecha | Rama | Cambio |
|-------|------|--------|
| 2026-12-22 | fix/auditoria-diciembre | v2.5.1 — 15 arreglos de auditoría: formulario (conserva datos, largos máximos), agenda (hoy AR, cron de varios días, API con error), sitemap, galería, borrado de fotos al guardar, respaldo solo si falla la base, contraseña (actual + cierra sesiones + 10), migración fallida = unhealthy, `sw.js`, `cache()`, un `<main>`. |
| 2026-12-22 | feature/meta-medicion | v2.5.0 — píxel de Meta activo salvo rechazo e inline en el `<head>`, eventos ViewContent/ViewCategory/Contact/Lead (`lib/meta-eventos.ts`), API de conversiones (`lib/meta-capi.ts`, `/api/meta/evento`, env `META_CAPI_TOKEN`/`META_CAPI_TEST_CODE`). |
| 2026-12-16 | feature/meta-pixel | v2.4.0 — píxel de Meta (`NEXT_PUBLIC_META_PIXEL_ID`, build arg) con consentimiento, "Configurar cookies" en el footer, CSP y política de privacidad con GA y Meta. E2E `meta-pixel.spec.ts`. |
| 2026-12-07 | fix/contacto-antispam-2 | v2.3.6 — anti-spam: link en el nombre y texto repetido en todos los campos. 24 consultas basura borradas en prod (backup previo en `~/backups-manuales/inglobal/`). |
| 2026-12-07 | fix/contacto-antispam | v2.3.5 — anti-spam del form de contacto (`lib/spam.ts`): honeypot, timer 3 s, texto al azar, gmail con puntos. Descarte silencioso. |
| 2026-12-01 | fix/qr-agenda-tv | v2.3.4 — fix: QR de Agenda en TV bloqueado por la CSP (venía de api.qrserver.com); ahora se genera local con `qrcode`. |
| 2026-11-17 | feature/dev1-fix-503-anuncios | v2.3.2 — fix: 503 en destino de anuncios; el apex sin www da 503 desde Traefik (se arregla en Coolify). `/api/health/live` como healthcheck, timeouts y cortacircuito en `lib/db.ts`. |
| 2026-10-18 | feature/dev2-fix-zona-horaria-agenda | v2.1.2 — fix: `estadoTransicionado`/`getEstadoVisual` interpretaban las horas de Cordoba en UTC (eventos finalizados 3 h antes); ahora `OFFSET_AR`. E2E de agenda 6/6, unit tests nuevos. |
| 2026-10-18 | feature/dev2-sync-main | v2.1.1 — `origin/main` (PR #8) mergeado en `dev` y `test`; E2E 29/30 contra build de produccion + Postgres 17 con seed (el fallo depende de la hora del seed, ver README). Sin cambios de codigo. |
| 2026-10-16 | feature/dev2-estandar-2026 | v2.1.0 — estandar de versiones de la flota (Next 16, React 19, Tailwind 4, ESLint 10, `proxy.ts`). 8 tests unitarios, audit de runtime en 0, imagen Docker verificada. |
| 2026-10-15 | dev/test | v2.0.x — workflows del estandar, fuentes autoalojadas, salida de Supabase y Vercel en `dev`/`test`. |
