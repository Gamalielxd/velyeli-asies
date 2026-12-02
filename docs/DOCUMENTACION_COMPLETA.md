# Documentación Completa — Velyeli

> **Última actualización:** 2 de diciembre de 2026  
> **Tipo de proyecto:** Monorepo multiplataforma privado de pareja (Web PWA + Android nativo + Backend Serverless)  
> **Usuarios permitidos:** Lista blanca cerrada a 2 cuentas de Google (`Gama` y `Vely`)  
> **Costo operativo objetivo:** \$0 MXN/mes (capas gratuitas de Vercel, Supabase y Google Drive personal)

---

## 1. ¿Qué es Velyeli?

**Velyeli** es un diario digital privado y cronómetro de pareja diseñado exclusivamente para dos personas. Permite registrar en tiempo real o de forma manual cada momento compartido, organizar salidas por categorías con íconos personalizados, guardar fotos y videos privados en Google Drive, llevar cuentas regresivas de fechas especiales, consultar estadísticas mensuales y anuales tipo *Wrapped*, personalizar la apariencia visual con temas propios y competir en un mini juego integrado (**Flappy Velyeli**).

---

## 2. Arquitectura del sistema

```mermaid
flowchart TD
    subgraph Clientes
        W["Web PWA (apps/web)\nAngular 22 + Service Worker\nVercel (iPhone Safari / Navegador)"]
        M["App Android (apps/mobile)\nExpo 58 / React Native 0.88\nSQLite + Widget + Notifee"]
    end

    subgraph Supabase["Supabase (knitflixizqzlerrctpn)"]
        AUTH["Supabase Auth\nGoogle OAuth + PKCE"]
        DB["PostgreSQL + RLS\n12 tablas + 3 vistas"]
        RT["Supabase Realtime\nWebSockets sessions / song_dedications"]
        EF_UP["Edge Function\ndrive-upload-url"]
        EF_MD["Edge Function\ndrive-media"]
    end

    GD["Google Drive API v3\nCarpeta Velyeli + subcarpeta Dibujos"]

    W --> AUTH
    M --> AUTH
    W --> DB
    M <-->|"Sync bidireccional\nSQLite ↔ Cloud"| DB
    W <--> RT
    M <--> RT
    W -->|"FormData proxy (<=8MB)\no PUT resumable"| EF_UP
    M -->|"FormData proxy (<=8MB)\no PUT resumable"| EF_UP
    EF_UP --> GD
    W -->|"img / video src"| EF_MD
    M -->|"expo-image / expo-video"| EF_MD
    EF_MD --> GD
```

### Estructura del monorepo

```text
velyeli-asies/
├── apps/
│   ├── web/                    # PWA Angular 22 (standalone components, Signals, Vitest)
│   │   ├── src/app/core/       # Servicios de Auth, DB, Media, OfflineCache, Confirm, GameRecords, Drawings, Songs
│   │   ├── src/app/components/ # DotsCalendar, TimerCard, MediaGallery, ConfirmDialog, AvatarCropper, YouTubeClipPlayer
│   │   ├── src/app/layout/     # Shell con barra superior y navegación inferior flotante
│   │   └── src/app/pages/      # Dashboard, Calendar, DayDetail, SessionEditor, Dates, Summaries, Settings, Themes, Game, Drawings, Songs
│   └── mobile/                 # App Android Expo 58 / React Native 0.88 (Expo Router)
│       ├── src/lib/            # SQLite (db.ts), Sync (sync.ts), Auth/Context, Media, Notifications, Biometrics, Icons, Songs, Drawings
│       ├── src/components/     # Page (pull-to-refresh), TopToast, ConfirmModal, Avatar, AvatarCropModal, Motion, MediaVideoPlayer, YouTubeClipPlayer, DrawingCanvasWebView
│       ├── src/widgets/        # Widget nativo de Android (VelyeliWidget)
│       └── src/app/            # Login, Onboarding, Tabs (Dashboard, Calendar, Settings), Session/[id], Game, Drawings, Songs
├── supabase/
│   ├── migrations/             # 6 migraciones SQL (esquema, seed, realtime, game_records, drawings, song_dedications)
│   └── functions/              # _shared/google-auth.ts, drive-upload-url, drive-media
├── docs/                       # Especificación original, arquitectura, temas y esta documentación
└── README.md                   # Guía rápida de instalación y despliegue
```

---

## 3. Funcionalidades implementadas

### Matriz comparativa Web PWA vs. Android

| Funcionalidad | Web PWA (`apps/web`) | Android (`apps/mobile`) |
| --- | :---: | :---: |
| Inicio de sesión Google OAuth (lista blanca 2 correos) | ✅ | ✅ |
| Saludo dinámico personalizado (`Bienvenido, Gama` / `Bienvenida, Vely`) | ✅ | ✅ |
| Cronómetro en vivo sincronizado por Realtime | ✅ | ✅ |
| Widget 1-toque en pantalla de inicio + Notificación persistente | ❌ *(limitación web)* | ✅ *(APK nativo EAS)* |
| Funcionamiento sin conexión (modo avión) | 🟡 Lectura caché | ✅ Lectura + escritura + cola fotos |
| Calendario con íconos de 16 categorías y ★ fechas especiales | ✅ | ✅ |
| Fotos de portada dentro de las casillas del calendario | ✅ | ✅ |
| Subir y ver fotos y videos (Google Drive privado) | ✅ *(proxy iOS Safari)* | ✅ *(incluye `expo-video`)* |
| Etiqueta simplificada `Amorcito` y autoría (`Por Gama` / `Por Vely`) | ✅ | ✅ |
| Foto de perfil / Avatar sincronizado en Drive (con recorte circular, zoom y rotación) | ✅ | ✅ |
| Temas mensuales automáticos + modo manual + crear temas propios | ✅ | ✅ |
| Ajustes organizados en secciones colapsables (acordeón) | ✅ | ✅ |
| Modales de advertencia y confirmación estilo SweetAlert al eliminar | ✅ | ✅ |
| Mini juego **Flappy Velyeli** (pajarito = foto de tu pareja) | ✅ *(con pantalla completa)* | ✅ *(offline + sync)* |
| Estudio de dibujo colaborativo por capas (máx. 5 capas, `1080×1080`, `Velyeli/Dibujos`) | ✅ *(con modo `Salidas \| Dibujos` en Calendario)* | ✅ *(con modo `Salidas \| Dibujos` en Calendario)* |
| Canciones dedicadas (fragmento exacto de YouTube, mensaje personal, novedad 24h en Inicio) | ✅ *(con historial mixtape + link Spotify)* | ✅ *(con tarjeta 24h en Inicio + mixtape)* |
| Gestión completa de Fechas importantes y Recordatorios recurrentes | ✅ | 🟡 Solo consulta en Inicio/Calendario |
| Resúmenes Mensual y Anual (*Wrapped*) + récords del juego | ✅ | ❌ *(solo en Web)* |
| Exportación de respaldo JSON local y copia a Google Drive (incluye juegos, dibujos y canciones) | ✅ | ❌ *(solo en Web)* |
| Bloqueo biométrico (huella / rostro) | ❌ | ✅ |

### Detalle de módulos principales

1. **Cronómetro y sesiones (`sessions`):**
   - Inicia y detiene el tiempo juntos con guardia de sesión única activa y sincronización en tiempo real vía Supabase Realtime.
   - Al detenerse, pasa a estado `PENDING_DETAILS` para completar categoría, título, notas, toggle `Amorcito` y fotos/videos.
   - También admite registro manual retroactivo desde Inicio o desde cualquier día del Calendario.
2. **Calendario visual (`DotsCalendar` / `calendar.tsx`):**
   - Muestra hasta 3 íconos coloreados de categoría por día (catálogo compartido de 16 íconos), estrella `★` en fechas especiales/recordatorios recurrentes y la **foto de portada del día** con degradado legible.
   - En Android incluye *pull-to-refresh* nativo (deslizar hacia abajo para sincronizar).
3. **Multimedia privada en Google Drive (`drive-upload-url` / `drive-media`):**
   - Las fotos, videos y avatares nunca se hacen públicos en Drive; se sirven a través de `drive-media` validando el JWT de Supabase y la tabla `public.allowed_users`.
   - En Web, `MediaService` normaliza fotos de iPhone (HEIC/alta resolución y orientación EXIF) a JPEG universal y las sube servidor-a-servidor vía `multipart/form-data` para archivos ≤ 8 MB, evitando fallos de CORS/`PUT` de Safari iOS.
   - En Android, `expo-image` usa `cacheKey` estable (`drive-file-<id>`) para mostrar fotos y avatares cacheados aun sin internet, y los archivos elegidos offline se guardan en almacenamiento local (`offline-media/`) y se suben automáticamente al reconectar.
4. **Personalización y Temas (`themes` / `monthly_themes`):**
   - Incluye 12 temas base pre-asignados a cada mes (`AUTO_MONTHLY`), modo fijo (`MANUAL`), reasignación libre por mes y creador de temas personalizados con vista previa en vivo.
5. **Mini juego *Flappy Velyeli* (`/game`):**
   - Implementado sin motores pesados (HTML5 `<canvas>` en Web con chunk lazy de ~6 KB; bucle `requestAnimationFrame` nativo en Android).
   - El personaje volador usa automáticamente la foto de perfil de la pareja (`Gama` vuela con `Vely` y viceversa).
   - Registra el mejor puntaje y partidas jugadas por mes en `public.game_records`, mostrando la corona `👑` mensual y el campeón anual en el Resumen *Wrapped*.
   - En Web incluye modo pantalla completa (`100dvh` en iPhone Safari + Fullscreen API en PC/Android) y bloqueo de zoom por doble toque (`touch-action: none` + `touchstart` no pasivo).
6. **Confirmaciones de seguridad (`ConfirmDialog` / `ConfirmModal`):**
   - Toda eliminación (salidas, fotos/videos, archivos en cola, categorías, temas propios y fechas importantes) presenta un modal estilo SweetAlert con ícono de alerta, recuadro de **Advertencia** detallando consecuencias y doble confirmación explícita.

---

## 4. Modelo de datos y sincronización

### Tablas en Supabase PostgreSQL (todas con RLS activo)

| Tabla | Propósito |
| --- | --- |
| `allowed_users` | Los 2 usuarios autorizados (`email`, `display_name`, `birth_date`, `avatar_url`). |
| `app_settings` | Configuración singleton (`id = 1`): fechas clave, `onboarding_completed`, `theme_mode`, `active_theme_id`. |
| `categories` | Categorías de salidas con `color_hex`, `icon_name`, `sort_order`, `is_default` y soft-delete. |
| `sessions` | Salidas y cronómetro (`ACTIVE`, `PENDING_DETAILS`, `COMPLETED`), `had_intimacy`, `created_by`, soft-delete. Publicada en `supabase_realtime`. |
| `media_items` | Metadatos de fotos/videos (`drive_file_id`, `media_type`, `mime_type`, `file_size_bytes`, `uploaded_by`, soft-delete). |
| `important_dates` | Hitos anuales (`ANNUAL_MILESTONE`), eventos únicos (`ONE_TIME`) y recordatorios recurrentes (`RECURRING_REMINDER`). |
| `themes` | Temas base y personalizados (paleta de 5 colores + campo preparado `background_drive_file_id`). |
| `monthly_themes` | Mapeo de los 12 meses (`month_number` 1–12) a su `theme_id`. |
| `game_records` | Récord mensual (`best_score`, `games_played`) por `(user_id, year, month)` para Flappy Velyeli. |
| `drawings` | Dibujos colaborativos (`IN_PROGRESS` único a la vez → `COMPLETED` con `drive_file_id` en `Velyeli/Dibujos` y `drawing_date`). |
| `drawing_layers` | Capas vectoriales temporales (máx. 5, `z_index`, `visible`, `opacity`, `locked`, `strokes` JSONB); se borran automáticamente al finalizar el dibujo. |
| `song_dedications` | Canciones dedicadas de YouTube con fragmento exacto (`start_seconds`, `end_seconds`, `video_duration_seconds`), mensaje personalizable y enlace opcional a Spotify. Publicada en `supabase_realtime`. |

### Vistas analíticas (`security_invoker = true`)

- `monthly_summary`: horas, días juntos, salidas, promedio por salida y momentos especiales por mes (zona horaria `America/Mexico_City`).
- `yearly_summary`: agregados anuales para *Wrapped*.
- `category_summary_by_month`: horas y sesiones por categoría y mes.

### Estrategia Offline-First (Android) y Caché (Web)

- **Android (`apps/mobile/src/lib/db.ts` y `sync.ts`):**
  - SQLite (`velyeli.db`, modo WAL) almacena espejo completo de todas las tablas más `sync_state` (`offline_auth`, cursores incrementales con margen de 60 s y `last_synced_at`).
  - Persiste identidad verificada (`offline_auth`, con respaldo desde el token de `AsyncStorage`) para no expulsar al login si el JWT de 1 hora expiró mientras el dispositivo estaba en modo avión.
  - Arranque instantáneo desde caché local y sincronización en segundo plano con bloqueo *single-flight* (evita carreras de escritura), timeout de 12 s y reconexión automática vía `Network.addNetworkStateListener` + `AppState`.
  - Las salidas (`sessions`), fotos nuevas (`media_items` en `PENDING_UPLOAD`) y puntajes (`game_records`, fusionando con `Math.max`) se sincronizan al volver la conexión.
- **Web (`apps/web/src/app/core/offline-cache.service.ts`):**
  - Service Worker (`ngsw-worker.js`) con actualización y recarga automática vía `SwUpdate`.
  - Caché en `localStorage` para sesión verificada, ajustes, perfiles, temas, categorías, fechas, sesiones y portadas de calendario para permitir consulta offline sin cerrar sesión.

---

## 5. Seguridad y privacidad

### Controles activos
- **Aislamiento en base de datos:** RLS obligatorio en las 12 tablas basado en `public.is_allowed_user()`, que valida el correo del JWT autenticado contra `allowed_users`.
- **Edge Functions autenticadas:** Tanto `drive-upload-url` como `drive-media` ejecutan `verifyAuthorizedUser()` (validando el JWT con `supabase.auth.getUser(token)` y verificando pertenencia en `public.allowed_users` + `ALLOWED_EMAILS`). Ambas se despliegan con `--no-verify-jwt` para compatibilidad con llaves modernas `sb_publishable_...` y etiquetas `<img/video src>`.
- **Secretos fuera del repositorio:** `.env` y `apps/mobile/.env` están en `.gitignore`; las credenciales de Google Drive (`GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`) existen únicamente en Supabase Secrets.
- **Privacidad en dispositivo:** Bloqueo biométrico opcional en Android y carpeta privada en Google Drive sin enlaces públicos.

### Consideraciones de seguridad a tener presentes
- `drive-media` recibe el access token de Supabase en query string (`?token=...`) para que Safari iOS permita cargar `<img>` y `<video>`. Aunque los tokens caducan cada hora y viajan sobre HTTPS, aparecen en el historial de red del navegador/logs proxy.
- Los datos en PostgreSQL y archivos en Drive no usan cifrado de extremo a extremo (E2E) del lado del cliente: dependen de la seguridad de tus cuentas de Supabase y Google.

---

## 6. Compilación, pruebas y despliegue

| Tarea | Comando |
| --- | --- |
| Build producción Web | `cd apps/web && npm run build` |
| Tests unitarios Web (Vitest, 28 tests) | `cd apps/web && npm test -- --watch=false` |
| Verificación TypeScript Móvil | `cd apps/mobile && npx tsc --noEmit` |
| Generar APK Android (EAS Cloud) | `cd apps/mobile && npx eas-cli@latest build --platform android --profile preview` |
| Desplegar Edge Functions | `npx supabase functions deploy drive-upload-url --no-verify-jwt` y `drive-media --no-verify-jwt` |
| Desplegar Web | Automático en Vercel (`https://velyeli.vercel.app`) al hacer push a `main` |

---

## 7. Limitaciones actuales conocidas

1. **Paridad incompleta entre Web y Android:**
   - La app Android aún no incluye las pantallas de **Resúmenes (Mensual / Anual Wrapped)**, gestión/creación de **Fechas importantes y Recordatorios**, ni la descarga/respaldo de **Backup JSON** (hoy disponibles solo en la Web PWA).
2. **Escritura offline parcial:**
   - En **Android**, el cronómetro, crear/editar/borrar salidas, subir/quitar fotos y jugar Flappy Velyeli funcionan 100% sin conexión; sin embargo, cambios en **Ajustes** (crear temas, editar categorías, actualizar fechas, cambiar avatar) todavía requieren internet en el momento.
   - En **Web PWA (iPhone)**, el caché offline en `localStorage` permite **consultar** sin conexión, pero aún no existe cola de escritura en IndexedDB para iniciar cronómetro o guardar salidas sin señal.
3. **Limitaciones inherentes de iOS (Safari PWA):**
   - Sin app nativa iOS no hay widget de pantalla de inicio, notificación persistente ni sincronización fiable en segundo plano cuando la app está cerrada.
4. **Multimedia y Google Drive:**
   - Eliminar una foto o una salida realiza un *soft-delete* en PostgreSQL (`deleted_at`), por lo que el archivo original permanece en Google Drive (bueno como red de seguridad, pero no libera espacio automáticamente).
   - Los videos mayores a 8 MB siguen usando subida resumable directa (más sensible a cortes de señal) y en Android los videos remotos de Drive no se descargan a caché offline (solo las fotos y videos recién grabados localmente).
   - Si alguna vez caduca o se revoca el `GOOGLE_REFRESH_TOKEN` (por cambio de contraseña de Google o revocación de app), las subidas y carga de imágenes fallarán hasta regenerar el token en OAuth Playground.
   - El proyecto de Google Cloud debe permanecer publicado en estado **Producción** para que el refresh token no expire cada 7 días.
5. **Expiración horaria de URLs de imagen (`?token=...`):**
   - Si una pestaña web permanece abierta más de 1 hora sin recargar, las imágenes cargadas con el JWT anterior pueden devolver `401` hasta que el componente vuelva a generar la URL con el token renovado.
6. **Capas gratuitas (Free Tier):**
   - Supabase Free puede pausar el proyecto si pasa 7 días consecutivos sin ninguna consulta (basta abrir la app una vez a la semana o usar ping programado).
   - En Android, compilar APKs depende de la cuota mensual gratuita de **EAS Build** (al no haber Android SDK instalado localmente en la PC).
7. **Cobertura de pruebas automatizadas:**
   - `apps/web` cuenta con 28 tests Vitest (utilidades de fechas, temas, calendario, dibujos, canciones, récords del juego y persistencia mockeada), pero `apps/mobile` aún solo valida tipado (`tsc --noEmit`) y no tiene tests unitarios para `db.ts`/`sync.ts` ni pruebas E2E de interfaz.

---

## 8. Puntos claros a mejorar (Roadmap sugerido)

### Prioridad Alta (Mayor impacto directo en el uso diario)
1. **Paridad de pantallas en Android:** Agregar las vistas de **Resúmenes (Mensual y Anual Wrapped)** y **Fechas importantes / Recordatorios** en `apps/mobile` (aprovechando los datos que ya están cacheados en SQLite).
2. **Notificaciones push / recordatorios automáticos:** Programar un cron diario en Supabase Edge Functions + Web Push (para iPhone PWA iOS 16.4+) y notificaciones locales programadas en Android (`Notifee`) para avisar cumpleaños, aniversarios y recordatorios recurrentes con `notify_days_before` días de anticipación.
3. **URLs firmadas de corta duración por archivo en `drive-media`:** Reemplazar el JWT de usuario en `?token=...` por una firma HMAC por `fileId` + expiración (o refresco automático en `MediaGallery`/`Avatar` ante `onError`) para mejorar seguridad y evitar imágenes rotas tras >1 hora con la pestaña abierta.
4. **Cola offline de escritura en Web PWA (IndexedDB):** Permitir que desde el iPhone también se pueda iniciar/detener el cronómetro y registrar salidas sin señal, sincronizando al recuperar conexión.

### Prioridad Media (Experiencia y rendimiento)
5. **Miniaturas ligeras para el calendario (`thumbnail_drive_file_id`):** Al subir una foto, generar una miniatura pequeña (~240 px, ~15 KB) para que el calendario con muchas fotos del mes cargue instantáneamente y consuma menos datos móviles.
6. **Selector de foto de portada por día + visor mejorado:** Permitir elegir qué foto aparece como portada en cada casilla del calendario (en lugar de tomar siempre la primera) y añadir gesto de zoom (*pinch-to-zoom*) y desplazamiento (*swipe*) entre fotos en el visor.
7. **Eliminación opcional definitiva en Google Drive:** Agregar una casilla opcional dentro del modal de confirmación (*«También borrar permanentemente de Google Drive»*) junto a una Edge Function `drive-delete` para gestionar espacio si se desea.
8. **Soporte offline en Ajustes móviles:** Encolar cambios de categorías, temas y fechas en SQLite con `sync_status = 'PENDING_SYNC'` para editarlos sin conexión.
9. **Pruebas automatizadas en `apps/mobile` y E2E:** Agregar tests unitarios (Jest) para el motor SQLite/sync (`db.ts`, `sync.ts`, resolución de conflictos) y pruebas E2E con Playwright para flujos críticos en Web.

### Prioridad Baja (Pulido y extras)
10. **Búsqueda y filtros en el diario:** Buscador por texto en títulos/notas y filtros rápidos por categoría, autor o salidas marcadas como `Amorcito`.
11. **Fondos con imagen personalizada en Temas:** La columna `themes.background_drive_file_id` ya existe en PostgreSQL y SQLite; falta únicamente exponer el selector de imagen de fondo en la UI de temas.
12. **Mejoras a Flappy Velyeli:** Agregar efectos de sonido en Android (`expo-audio`), historial de campeones mes a mes y nuevos mini juegos ligeros de pareja (ej. memoria con sus propias fotos).
13. **Mantenimiento anti-pausa de Supabase Free:** Un pequeño cron semanal (GitHub Actions o Vercel Cron) haciendo un `HEAD`/ping ligero si alguna vez pasan más de 7 días sin abrir la app.
