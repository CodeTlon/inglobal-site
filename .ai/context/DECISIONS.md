# DECISIONS — Grúas InGlobal

## Arreglos de la auditoría de diciembre (2026-12-22)

- **Migración fallida = deploy en rojo, base caída = contenedor vivo.** Se distingue por el error: si Postgres respondió con un error de SQL, `/api/health/live` da 503 y Coolify no da el deploy por bueno con el esquema a medias. Si la base no responde (red, SQLSTATE 08/53/57P0x), el contenedor sigue sirviendo con datos de respaldo (decisión de v2.3.2) y la migración se reintenta cada 30 s. `lib/estado-migraciones.ts`.
- **Cambio de contraseña**: el voluntario pide la actual (con rate limit de 5 cada 15 min); el obligatorio del primer ingreso no, porque se acaba de entrar con la temporal. Al cambiarla se cierran todas las demás sesiones, la app móvil incluida. Mínimo 10 caracteres también en Better Auth; las contraseñas viejas más cortas siguen sirviendo para entrar.
- **Fotos del panel**: subir una foto ya no borra la anterior; se borra recién cuando el guardado del registro sale bien. Si se cancela, solo queda un archivo huérfano (inofensivo) en vez de un registro apuntando a un archivo borrado.
- **Respaldo de contenido** (`lib/content.ts`): se usa solo si la base falla. Una lista vacía o un despublicado se respetan (antes un montaje despublicado seguía visible con su ficha de respaldo).
- **`GET /api/agenda/eventos`** devuelve error si falla la base, en vez de lista vacía: la app la guardaba en su caché como "sin servicios". Revisado en `inglobal-agenda-app` que todas las pantallas atrapan el error.

## Medición de Meta: píxel activo salvo rechazo + API de conversiones (2026-12-22)

**Contexto**: con el píxel cargando solo tras "Aceptar", Meta casi no recibía datos y su herramienta "Agregar eventos" respondía "No se detectó un píxel en este sitio web" (el HTML del servidor no mencionaba el píxel: se inyectaba desde React). Quien maneja la publicidad no puede crear eventos desde esa herramienta. **Decisión** (aprobada por Bruno, de InGlobal, el 2026-12-22): el píxel está activo salvo que la persona lo rechace (Google Analytics sigue pidiendo aceptar); el código base va inline en el `<head>`; los eventos (ViewContent, ViewCategory, Contact, Lead) se mandan por código desde un solo helper, y Lead, Contact y ViewContent también por la API de conversiones con el mismo `event_id` para que Meta deduplique. **Límites**: nunca se mandan nombre, email, teléfono ni mensaje del formulario, ni hasheados; nada en `/dashboard` ni `/agenda-tv`; "Rechazar" apaga navegador y servidor; sin `<noscript>` (no puede respetar el rechazo). **Pasarela de conversiones**: el píxel tiene configurada en Meta una pasarela (hosts `on.aws` y `cloud.run`) de origen desconocido; la CSP la bloquea y se deja bloqueada a propósito. **Alternativas descartadas**: crear eventos desde la herramienta de Meta (sin permisos), SDK de Meta para Node (con `fetch` alcanza). **Consecuencias**: la política de privacidad dice que el píxel está activo salvo rechazo; los E2E simulan `fbevents.js` porque el píxel real tiene restringido el tráfico por dominio y desde `localhost` no manda nada.

## Calendario semanal para tele: columnas por dia, no grilla horaria (2026-10-21)

**Contexto**: el cliente vio la grilla horaria semanal «cortada y rara»: con muchos servicios simultaneos las tarjetas quedaban angostas (carriles), el texto truncado y los eventos sin `hora_fin` se estiraban hasta el final. Ademas la pagina se usa en una tele: no puede tener scroll horizontal ni vertical a 100 % de zoom y se maneja con control remoto. **Decision**: 7 columnas (una por dia) con tarjetas compactas ordenadas por hora; la altura NO es proporcional a la duracion. Cada columna scrollea por dentro si no entra. **Alternativas descartadas**: mantener la grilla horaria con mas ancho (no resuelve la superposicion); «+N mas» con popup (reemplazado por scroll interno a pedido del cliente). **Consecuencias**: se pierde la lectura visual de duracion y de huecos horarios; se gana legibilidad con 10+ servicios al dia. Navegacion por teclado/flechas en el propio componente (`AgendaWeekView`).

Decisiones arquitectónicas clave, reconstruidas del código y del historial de git. No es un changelog exhaustivo commit-por-commit — para eso está `git log`; esto es "por qué se hizo así" para las decisiones con consecuencias que todavía importan.

## Reescritura PHP → Next.js 15 con dashboard CMS (2026-07-04)

**Contexto**: sitio PHP legacy que el cliente no podía editar sin depender de un desarrollador. **Decisión**: reescritura completa a Next.js 15 (App Router, RSC) + dashboard CMS sobre Supabase (Auth + Postgres + RLS + Storage), con Server Actions como capa de mutación. **Consecuencia**: casi todo el contenido del sitio (textos, fotos, montajes, clientes, servicios) queda editable sin tocar código; el patrón fallback-first (`lib/content.ts` + `lib/constants.ts`) mantiene el sitio público funcionando aunque Supabase esté caído o mal configurado.

## Bypass de Server Actions para uploads grandes (rondas de julio 2026)

**Contexto**: uploads de fotos/videos fallaban con "unexpected response" o se colgaban. **Causa raíz encontrada**: Vercel cappea el body de cualquier función serverless a 4.5MB de forma dura — no configurable desde la app, y el `bodySizeLimit` de Next no tiene efecto sobre ese límite de plataforma. **Decisión**: resize client-side de imágenes (Canvas nativo) antes de subir, y upload directo del navegador al bucket de Storage para video/PDF (bypaseando el Server Action por completo). **Alternativa descartada**: subir el binario crudo al Server Action confiando en `bodySizeLimit` — no funciona, es justamente lo que causaba el bug. Ver `.ai/context/CONVENTIONS.md`.

## PWA instalable → app nativa con backend propio (decisión que evolucionó)

**Contexto original (2026-07-06)**: el personal de campo usa iPhones sin presupuesto para Apple Developer/App Store, así que se optó por una PWA instalable (`app/manifest.ts`, service worker propio) en vez de una app nativa (Expo, proyecto `inglobal-app`, pausado en ese momento). **Lo que pasó después**: para septiembre 2026 existe una app mobile real (`inglobal-agenda-app`, repo aparte) consumiendo una capa REST propia (`app/api/**`, auth Bearer vía `lib/supabase-api.ts`) — el plan evolucionó de "PWA instalable" a "app nativa con su propio backend dentro de este mismo repo". **Estado vigente**: ambas superficies conviven — la PWA sigue existiendo (`/dashboard/agenda` como `start_url`) pero la app mobile con `app/api/**` es la superficie real para el personal de campo. Sin roles desde el 2026-09-11 (ver más abajo "Eliminar el rol `trabajador`") — cualquier cuenta autenticada tiene acceso, no solo un rol `trabajador`. No queda claro si la PWA sigue siendo el vehículo de distribución activo o quedó como remanente — ver `.ai/context/OPEN_QUESTIONS.md`.

## Sistema de roles admin/trabajador (migraciones 022/023) — revertido, ver más abajo

**Contexto**: con la app mobile en desarrollo, hacía falta distinguir cuentas de gerencia (acceso al panel web completo) de cuentas de personal de campo (solo agenda vía mobile). **Decisión**: rol en `app_metadata.role` (no `user_metadata`, que el propio usuario puede reescribir), gateado en `middleware.ts` (un `trabajador` es deslogueado si entra al panel web) y en RLS vía `is_admin()`. **Incidente en el camino**: la primera versión de `is_admin()` (migración `022`) quedó evaluando `true` también para requests sin sesión (anon), abriendo escritura anónima en varias tablas de contenido durante una ventana — corregido en `023` exigiendo `auth.role() = 'authenticated'` además del rol. **Consecuencia para el futuro**: cualquier cambio a `is_admin()` necesita re-verificar explícitamente el caso anon. **Esta decisión se revirtió el 2026-09-11** — ver "Eliminar el rol `trabajador`" más abajo. Queda documentada igual porque el incidente de seguridad (`022`→`023`) sigue siendo la lección relevante para `is_admin()`.

## Prevención de solapamiento de agenda a nivel de constraint de DB (migración 024)

**Contexto**: `buscarConflicto()` (chequeo en memoria antes de insertar/actualizar un evento) no podía garantizar ausencia de solapamiento bajo escritura concurrente — race condition real de "check-then-insert" (dos eventos podían pisarse si se creaban casi al mismo tiempo). **Decisión**: constraint `EXCLUDE USING gist` (extensión `btree_gist`) a nivel de Postgres para grúas, más `pg_advisory_xact_lock` en trigger para operarios (vía la tabla puente `eventos_operarios`). **Alternativa descartada**: confiar solo en el chequeo de aplicación — insuficiente bajo concurrencia real.

## Video transcode como microservicio aparte, no en el runtime de Vercel

**Contexto**: subir video sin re-comprimir generaba archivos pesados; el runtime serverless de Vercel no trae `ffmpeg` instalado (no es una dependencia de npm, es un binario de sistema). **Decisión**: `services/video-transcode/` — microservicio Node/Express con su propio `Dockerfile`, consumido desde el proyecto principal vía `lib/transcode-token.ts` + `app/actions/transcode.ts` (`NEXT_PUBLIC_TRANSCODE_SERVICE_URL`). Si el servicio no está configurado o no responde, el upload cae con soft-fail (sube el archivo sin transcodificar) — nunca rompe el flujo. **Estado**: la integración en el código principal ya está completa; lo que puede faltar es el hosting productivo del microservicio en sí (ver `.ai/context/OPEN_QUESTIONS.md` sobre Coolify).

## `tiene_blog` como toggle explícito (migración 026)

**Contexto**: si un cliente tenía blog propio (`/clientes/[slug]` accesible) se inferías de si `content` (texto de "historia") estaba vacío o no — doble uso del mismo campo, frágil. **Decisión**: columna booleana explícita `tiene_blog`, controlada por el admin en el form, desacoplada del contenido de texto.

## SEO on-page + Analytics + Consent Mode v2 (commit `96d2442`, 2026-09)

**Contexto**: el sitio no tenía tracking ni optimización para buscadores/LLMs. **Decisión**: Google Analytics vía `gtag.js` con Consent Mode v2 (`denied` por default hasta que el usuario elige) + banner de cookies propio (sin librería) + CSP endurecida (solo en producción) + `sitemap.ts`/`robots.ts` ampliados + `llms.txt` para descubribilidad por LLMs (AEO/GEO). **Alternativa descartada**: no hay evidencia de que se haya evaluado un CMP de terceros — el banner es una implementación propia mínima.

## Cron de agenda: de `vercel.json` a GitHub Actions (2026-09-06)

**Contexto**: `vercel.json` tenía un cron nativo de Vercel corriendo cada 15 minutos contra `/api/agenda/cron/transicionar-estados`. **Incidente real**: el plan Hobby de Vercel solo permite 1 corrida de cron por día — desde que se agregó ese cron (`b677ea3`), Vercel rechazaba la validación de TODOS los deploys posteriores, y el sitio quedó sirviendo en silencio un build viejo (de antes de un fix de seguridad de TipTap) durante varios días, porque el auto-deploy disparaba pero fallaba sin que nadie lo notara. **Decisión**: se sacó `vercel.json` por completo y se reemplazó por `.github/workflows/cron-transicionar-estados.yml` (mismo `CRON_SECRET`, mismo endpoint, mismo schedule `*/15 * * * *`) — GitHub Actions no tiene ese límite de frecuencia. **Consecuencia para el futuro**: no volver a agregar un cron nativo de Vercel con frecuencia mayor a 1/día mientras el proyecto siga en plan Hobby — cualquier cron nuevo de agenda (o de cualquier otra cosa) debería ir directo a un workflow de GitHub Actions.

## Confirmaciones de Mateo sobre preguntas abiertas (2026-09-11)

- **Supabase de la app mobile**: confirmado por Mateo — la app mobile (`inglobal-agenda-app`) usa el **mismo proyecto Supabase** que el web. Resuelve la contradicción que tenía `docs/deployment-guide.md` (correcto) contra la inferencia de un esquema dev/prod separado para la mobile — no la hay, comparte proyecto con el web.
- **Hosting de `services/video-transcode`**: según Mateo, "cree que ya tiene hosting real" — dicho con reserva, no confirmado en código desde este repo (el guard de soft-fail sigue en el código por las dudas). Tratar como probable, no como FACT verificado — si se necesita certeza, chequear `NEXT_PUBLIC_TRANSCODE_SERVICE_URL` en las env vars reales de Vercel.

## Eliminar el rol `trabajador` (decidido e implementado 2026-09-11)

**Contexto**: el sistema de roles `admin`/`trabajador` (migraciones `022`/`023`, ver arriba) fue pensado para que el personal de campo tuviera acceso solo a la app mobile, sin panel web. **Decisión de Mateo**: sacar el rol por completo — cualquier cuenta (incluida la del personal de campo) tiene acceso total al panel web y a la app mobile, sin distinción. **Alternativa descartada**: reemplazar `trabajador` por algún otro mecanismo de acceso restringido a la app mobile — se descartó, no hace falta esa restricción. **Implementación** (rama `refactor/eliminar-rol-trabajador`): `middleware.ts` pierde el bloqueo/deslogueo de `trabajador`; `app/actions/users.ts` pierde `isAdmin()`/`requireAdmin()` (pasa a `requireUser()`, cualquier cuenta logueada gestiona usuarios) y el parámetro `role` de `createAdminUser`; `CreateUserForm.tsx`/`usuarios/page.tsx` pierden el selector/badge de rol; `login/page.tsx` pierde el banner de `?sin_acceso=1`; migración `031_drop_trabajador_role.sql` redefine `is_admin()` a solo `auth.role() = 'authenticated'` (se mantiene el nombre de la función para no tocar cada policy que ya la usa). **Dato residual**: cuentas creadas antes de este cambio con `app_metadata.role = 'trabajador'` quedan con ese campo inerte — nada vuelve a leerlo, no hace falta limpiarlo para que tengan acceso total.

## Veredicto Fase 3 de este trabajo de context engineering (2026-09-11)

**¿RAG?** No aplica hoy. El corpus real del proyecto (código + documentación, ya modularizada en `.ai/context/`) es chico y cabe completo en una sesión sin costo relevante; no cambia con velocidad suficiente como para justificar mantener un índice vectorial aparte; y el proyecto ya resuelve "no cargar todo siempre" con el mismo patrón que usa el resto de la fábrica — un índice de tabla (`.ai/context/00_INDEX.md`) que dirige a módulos on-demand, sin embeddings ni vector DB. El contenido dinámico de Supabase (montajes/clientes/servicios/trabajos) tampoco es candidato: es contenido de runtime consultado vía Supabase directamente, no algo sobre lo que un agente necesite hacer búsqueda semántica para programar. Si en el futuro aparece un corpus grande y cambiante (ej. una base de conocimiento de soporte, contenido de blog masivo), ahí sí valdría reevaluar.

**¿Subagente de mantenimiento de contexto?** No aplica todavía a nivel de este repo, con un matiz. El mecanismo correcto ya existe (`/cambio` + `/cerrar`) — el problema que motivó esta restructuración no fue falta de tooling, sino que ese proceso no se ejecutó de forma consistente en las últimas rondas (los docs de mantenimiento quedaron ~2 meses atrás pese a que `/cerrar` está diseñado para actualizarlos en cada cierre de sesión). Reforzar `/cerrar` para que apunte a `.ai/context/` en vez de reescribir un archivo monolítico ataca la causa real. El matiz: Mateo mantiene esta misma estructura de contexto en varios proyectos de la fábrica (`output/*`, `portfolio/*`), así que el dolor de sincronizar contexto a mano sí se repite entre proyectos — pero eso es argumento para una eventual herramienta a nivel de fábrica (`codetlon-cloud`/`codetlon-forge`), no para un subagente dedicado a `inglobal-site` en particular. Queda anotado en `.ai/context/OPEN_QUESTIONS.md` como algo a evaluar a nivel fábrica, fuera del alcance de este repo.

## Agenda: empresas por tipo, roles de operario y ex operarios (migración 032, 2026-10-01)
- **Pedido del cliente.** Contacto y teléfono dejan de ser obligatorios (empresas y operarios); las empresas se dividen en *clientes frecuentes* y *particulares*; los operarios tienen roles; al eliminar un operario queda un registro de *ex operarios*.
- **Empresas:** `empresas_agenda.tipo` (`frecuente` | `particular`, default `particular`). La migración marcó TODAS las empresas existentes como `frecuente`.
- **Roles de operario: lista FIJA** (Gruista, Hidrogruista, Ayudante, Carretonero) en `ROLES_OPERARIO`, no una tabla editable. Se eligió así por simplicidad; si el cliente pide agregar/quitar roles hará falta una tabla y endpoints. Un operario puede tener varios roles.
- **Ex operarios = baja lógica** (`operarios.eliminado_at`), no borrado: se conservan en el historial de eventos y el modal los marca "ex operario". La app tiene una vista "Ex operarios" de solo lectura.
- La migración se renumeró de 031 a 032 porque `031_drop_trabajador_role.sql` ya existía en `main`. El SQL no cambió.

## Vistas de agenda: mejoras de claridad y volumen (2026-10-01)
- App móvil: el mes muestra el conteo de servicios por día; la semana muestra hora de fin, estado en texto y operarios; el día recorta las tarjetas que se pisaban y pasa a modo compacto con 3+ carriles. `eventoOcurreEn` quedó en un solo lugar (`agenda-view.ts`).
- Sitio/TV: fuentes más grandes en la TV, empresa visible en la celda, contraste reforzado en `finalizado`/`cancelado`, estados vacío y de error en `/agenda-tv`, y el "+N más" va en la fila del día (debajo de las tarjetas el `overflow-hidden` lo cortaba). El refresco de 60 s no recarga si hay un modal abierto.
- **NO se unificó el `hora_fin` por defecto** (app 18:00 para estado visual y 23:59 para ubicar por día; sitio 23:59). Sigue pendiente de decisión del dueño.

## Tres entornos y ramas (2026-10-01, decidido por Mateo)
- Ramas: **`dev`** (desarrollo, donde se trabaja) → **`test`** (homologación) → **`main`** (producción, mantiene ese nombre porque Vercel despliega desde `main`). No se renombró `main` a "producción" para no romper el auto-deploy.
- Producción usa el Supabase real del cliente. El Supabase de homologación lo aporta Mateo (pendiente).
- Desarrollo usa Supabase local en Docker con seed ficticio y cuentas de prueba (ver `ENVIRONMENTS.md`). Los scripts locales se niegan a correr contra un Supabase que no sea local.
- Los archivos de entorno se llaman `.env.staging.example` (no `.env.test`, que Next.js trata como `NODE_ENV=test`).
- **Commits del sitio SIN `Co-Authored-By: Claude`** (regla del hook de `.claude/settings.json`). Tres commits del 2026-10-01 (`d3dcb68`, `5553c4d`, `548b532`) la llevan por error y ya estaban pusheados; no se reescribió historia.

## 2026-10-14 — El dashboard replica las reglas de la API, no las inventa
Toda regla nueva del panel (ex operarios, cambio de estado) llama a las funciones de `lib/agenda-business.ts` que usa la API, para que web y app no diverjan. Los botones solo ofrecen lo que el servidor aceptaria (`TRANSICIONES_VALIDAS`); la validacion real sigue siendo del servidor.

## 2026-10-14 — Cancelar no valida grua/operarios activos ni conflicto
Un evento se puede cancelar aunque su grua u operarios hayan quedado inactivos (cancelar libera recursos). Aplica al PATCH de la API y a las acciones del dashboard. Inactivar un recurso con eventos vivos ya esta bloqueado (`catalogToggle`), asi que es un caso de borde (datos viejos o cambios por fuera de la app).

## 2026-10-14 — Salir de Supabase y Vercel: todo en Coolify
**Decisión (Mateo):** sitio, base y archivos en Coolify con entornos test y prod; se abandonan Supabase y Vercel.
**Por qué:** backups propios y restaurables (el plan free no los da), sin pausa por inactividad ni límites de storage, un solo lugar de infra (doctrina `codetlon-cloud`: `migracion-supabase.md`, `backend-propio.md`).
**Cómo:** Postgres + Drizzle (esquema/migraciones) + Better Auth + S3. Los 4 usuarios se migran con su hash bcrypt (sin reset). Los archivos (27, 3.9 MB) se copian y las URLs se reescriben.
**Trade-offs asumidos:**
- *Capa `lib/db.ts` propia* en vez de reescribir las consultas con Drizzle: menor riesgo y filas idénticas a las de prod; a cambio, sin tipos por tabla (ver `KNOWN_ISSUES.md`).
- *Sin RLS:* la autorización es solo del servidor. Es el mismo modelo que ya había (cuenta única autenticada = acceso total), pero ahora un olvido de `requireSessionUser()` expone datos; por eso es regla crítica en `AGENTS.md`.
- *Signup deshabilitado* a nivel de Better Auth: en el Supabase de prod estaba habilitado y las policies daban escritura a cualquier autenticado (hallazgo del 2026-10-14). La migración lo cierra.
- *TV pairing sin magic link:* el servidor crea la sesión directamente tras validar el código de un solo uso (se consume antes de crear la sesión).

## Estandar de versiones de la flota: Next 16 + React 19 + Tailwind 4 (2026-10-16)
**Decision**: seguir el conjunto de `codetlon-cloud/.claude/modules/stack-versions.md` (versiones exactas) en `dev` y `test`. Se mantiene la excepcion de la capa `lib/db.ts` sobre `pg` (sin Drizzle en runtime).
**Por que**: reducir vulnerabilidades (Tailwind 3 arrastraba `chokidar`/`braces`) y tener la flota en un solo conjunto.
**Consecuencias**: `middleware.ts` pasa a `proxy.ts`; `next lint` se reemplaza por `eslint .` con `eslint.config.mjs`; se retiran `tailwind.config.ts` y `autoprefixer`; se quitan los overrides `sharp` y `next.postcss`.
