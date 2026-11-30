# Especificación de Requerimientos y Arquitectura: Diario y Cronómetro de Pareja

Documento maestro de diseño para una aplicación privada y colaborativa de pareja orientada a registrar el tiempo exacto compartido, documentar salidas con fotos y videos almacenados en Google Drive, consultar el historial en un calendario estilo *dots*, gestionar fechas clave y recordatorios, y generar resúmenes mensuales y anuales personalizados.

## 1. Stack Tecnológico Oficial

| Capa | Tecnología | Justificación Técnica |
| ----- | ----- | ----- |
| **App Móvil (Android)** | **React Native** (Expo con *Prebuild / Development Build*) | Permite desarrollar la interfaz en TypeScript/React y compilar código nativo Android (Kotlin) necesario para el App Widget y el *Foreground Service*. |
| **Widget y Servicio (Android)** | `react-native-android-widget` + `@notifee/react-native` | Habilita el widget de un botón en la pantalla de inicio y la notificación persistente con cronómetro en vivo y botón de acción **Detener**. |
| **Persistencia y Caché (Android)** | `expo-sqlite` (o `WatermelonDB`) + `expo-image` + `expo-background-fetch` / `WorkManager` | Garantiza operación 100% *offline-first*, caché en disco de fotos/miniaturas y sincronización en segundo plano al recuperar conexión. |
| **Web / PWA (iPhone y Web)** | **Angular** (Standalone Components) + `@angular/pwa` alojada en **Vercel** | Experiencia instalable en iOS (*Agregar a inicio*) en modo *standalone* a pantalla completa, con HTTPS automático, despliegues continuos desde GitHub y cliente oficial `@supabase/supabase-js`. |
| **Base de Datos y Auth** | **Supabase** (PostgreSQL + Supabase Auth con Google OAuth + RLS) | Base de datos relacional gestionada (capa gratuita), autenticación segura con Google y *Row Level Security* (RLS) cerrado a 2 correos. |
| **Proxy de Multimedia** | **Supabase Edge Functions** (Deno / TypeScript) | Puente autenticado que valida el JWT de Supabase, genera URLs firmadas de subida a Google Drive (5 TB) y realiza streaming con soporte `HTTP 206 Partial Content` para Safari iOS. |
| **Almacenamiento Multimedia** | **Google Drive API v3** (cuenta personal de 5 TB) | Almacenamiento frío y privado de fotos, videos (<= 30 MB recomendados) y respaldos de BD sin consumir espacio de la base de datos ni de la segunda cuenta. |

> **Nota técnica sobre React Native:** Al requerir un Widget de pantalla de inicio y un *Foreground Service* real en Android, el proyecto debe ejecutarse con **Development Builds (`npx expo prebuild`)** o React Native CLI, ya que Expo Go no soporta módulos nativos de widgets ni servicios persistentes personalizados.

> **Nota técnica sobre Vercel:** Al usar Angular con enrutamiento SPA, el repositorio debe incluir un archivo `vercel.json` que redirija todas las rutas hacia `index.html` para evitar errores `404` al recargar o volver desde el callback de Google Auth.

## 2. Requerimientos Funcionales (RF)

### 2.1 Autenticación, Control de Acceso y Bienvenida (Onboarding)

* **RF-01 Inicio de sesión con Google:** Ambos clientes (React Native y Angular en Vercel) autentican exclusivamente mediante Google OAuth integrado en Supabase Auth.
* **RF-02 Lista blanca estricta de 2 correos:** Toda lectura, escritura y acceso a multimedia valida que el correo autenticado exista en la tabla `allowed_users`. Cualquier otra cuenta recibe acceso denegado a nivel de base de datos (RLS) y en las Edge Functions.
* **RF-03 Sesión persistente:** El cliente renueva automáticamente el *refresh token* para evitar inicios de sesión repetitivos.
* **RF-04 Bloqueo biométrico local (Android):** Protección opcional al abrir la app Android mediante huella digital, rostro o PIN del sistema (`expo-local-authentication`).
* **RF-05 Configuración inicial guiada (Onboarding de pareja):** La primera vez que ingresan (mientras `onboarding_completed = false`), la app presenta un asistente breve en dos pasos:
  1. **Paso 1 — Cumpleaños:** Solicita la **fecha de nacimiento de ambos** (`allowed_users.birth_date`).
  2. **Paso 2 — Nuestra historia:** Solicita primero la **fecha en que se conocieron** (`app_settings.first_met_date`) y después la **fecha en que se hicieron novios** (`app_settings.relationship_start_date`).
  Al guardar, estas cuatro fechas quedan registradas automáticamente como hitos en el calendario y en la sección de *Fechas Importantes*, y pueden editarse después desde *Ajustes*.

### 2.2 Cronómetro y Registro de Sesiones

* **RF-06 Widget de un solo botón (Android):** Widget en pantalla de inicio con dos estados visuales (inactivo / en curso). Un toque inicia una sesión registrando `started_at`; un segundo toque finaliza la sesión guardando `ended_at` y duración exacta.
* **RF-07 Notificación persistente (Android):** Mientras existe una sesión activa en Android, un *Foreground Service* muestra una notificación fija con el tiempo transcurrido en vivo y un botón rápido para **Detener**.
* **RF-08 Cronómetro colaborativo en vivo:** Al iniciar una sesión con red, se guarda un registro en Supabase con `status = 'ACTIVE'` y `started_at`. Tanto React Native como Angular calculan el tiempo transcurrido (`now - started_at`) en tiempo real y permiten que cualquiera de los dos detenga la sesión si al otro se le olvida.
* **RF-09 Múltiples sesiones por día:** Un mismo día admite varias sesiones independientes (ej. escuela en la mañana y cita en la tarde), mostrando cada registro por separado y la suma total de tiempo del día.
* **RF-10 Creación manual y edición:** Ambos usuarios pueden crear sesiones pasadas manualmente y ajustar `started_at` o `ended_at` de cualquier registro existente.
* **RF-11 Estado "Por completar":** Al detener el reloj desde el widget, la sesión queda marcada con `status = 'PENDING_DETAILS'` para recordar agregar categoría, título y multimedia después sin interrumpir el momento.

### 2.3 Categorías, Detalles y Multimedia

* **RF-12 Categorías editables:** Catálogo administrable de tipos de encuentro (inicialmente *Escuela*, *Cita*, *Día en casita*) con nombre, color hexadecimal e ícono.
* **RF-13 Título inteligente:** Campo de título opcional por sesión; si es `NULL` o vacío, la interfaz muestra automáticamente el nombre de la categoría asignada.
* **RF-14 Indicador especial y notas:** Cada sesión cuenta con un indicador booleano discreto (`had_intimacy`) para registrar *"Amorcito"* y un campo de texto libre para notas.
* **RF-15 Galería múltiple colaborativa:** Cada sesión admite múltiples fotos y videos cortos subidos desde cualquiera de los dos dispositivos, registrando quién subió cada archivo (`uploaded_by`).
* **RF-16 Referencia por ID de Drive:** Supabase guarda únicamente el `drive_file_id` y metadatos del archivo; nunca almacena binarios ni URLs públicas permanentes.

### 2.4 Calendario Visual y Detalle Diario

* **RF-17 Calendario mensual estilo "dots":** Cuadrícula mensual donde cada día con sesiones muestra puntos de colores según las categorías de los encuentros de esa fecha, además de indicadores para fechas importantes (cumpleaños, fecha en que se conocieron, aniversario de novios y eventos propios).
* **RF-18 Vista de detalle por día:** Al tocar una fecha se muestran las horas totales acumuladas ese día, la lista cronológica de sesiones y la galería multimedia combinada con visor a pantalla completa.

### 2.5 Fechas Importantes y Recordatorios

* **RF-19 Hitos y cuentas regresivas:** Muestra automáticamente los cumpleaños de ambos, el aniversario de cuando se conocieron y el aniversario de novios (con días totales transcurridos y cuenta regresiva al próximo aniversario), además de permitir agregar eventos propios.
* **RF-20 Recordatorios recurrentes:** Configuración de recordatorios periódicos (por ejemplo, *"los ramitos"* cada *N* días o en un día específico del mes), con notificación local programada en Android y tarjeta de aviso en ambos clientes.

### 2.6 Resúmenes Mensual y Anual (*Wrapped*)

* **RF-21 Resumen Mensual:** Vista filtrable por mes y año que calcula automáticamente:
  * Horas totales, días juntos, total de sesiones y duración promedio por salida durante ese mes.
  * Categoría de encuentro predominante del mes y desglose por tipo de salida.
  * Conteo mensual de momentos especiales (`had_intimacy`).
  * Mini-collage con las fotos tomadas ese mes.
* **RF-22 Resumen Anual (*Wrapped*):** Vista filtrable por año con métricas acumuladas:
  * Horas y días totales compartidos en el año, promedio mensual y total de sesiones.
  * Categoría predominante del año, mes récord con más tiempo compartido y racha máxima de días consecutivos viéndose.
  * Conteo anual de momentos especiales y collage fotográfico automático del año.

### 2.7 Personalización Compartida

* **RF-23 Temas por mes y tema manual:** Configuración de paletas de color y fondos por cada mes del año (1 a 12) o un tema manual activo, sincronizado entre Android y la PWA.

## 3. Requerimientos No Funcionales (RNF)

* **RNF-01 Offline-First en Android:** La app React Native lee y escribe primero en SQLite local. Iniciar/detener el widget, consultar el calendario, editar sesiones y ver fotos cacheadas funciona sin conexión a internet.
* **RNF-02 Resolución segura de conflictos:** Todos los registros generados en cliente utilizan identificadores `UUID v4` y marcas `updated_at` en UTC, aplicando sincronización incremental (*Last-Write-Wins* por registro) y borrado lógico (`deleted_at`).
* **RNF-03 Caché local de multimedia:** Android mantiene una caché en disco acotada (ej. 300–500 MB) para fotos y miniaturas, evitando descargas repetitivas desde Drive.
* **RNF-04 Streaming de video compatible con iOS Safari:** La Edge Function proxy reenvía cabeceras `Range` hacia Google Drive y devuelve respuestas `HTTP 206 Partial Content` (`Accept-Ranges: bytes`, `Content-Range`, `Content-Type`) para reproducción y adelanto fluido en iPhone.
* **RNF-05 Privacidad y seguridad estricta:**
  * Los archivos en Google Drive permanecen privados (nunca *"Cualquiera con el enlace"*).
  * Todas las tablas de Supabase tienen RLS habilitado y validado mediante `auth.jwt() ->> 'email'`.
  * Las credenciales de Google Drive (`Client ID`, `Client Secret` y `Refresh Token`) residen exclusivamente en **Supabase Secrets**, jamás en React Native ni Angular.
* **RNF-06 Experiencia PWA nativa en iOS (Vercel):** Angular incluye `manifest.json`, íconos Apple Touch, *Service Worker* para carga rápida de interfaz y metaetiquetas `apple-mobile-web-app-capable`, servida bajo HTTPS desde Vercel.
* **RNF-07 Costo operativo cero:** Toda la arquitectura opera dentro de capas gratuitas (Supabase Free Tier, Vercel Hobby Plan para la PWA Angular y almacenamiento existente de 5 TB en Google Drive).
* **RNF-08 Respaldo y portabilidad:** Exportación bajo demanda de los registros de la base de datos en formato JSON hacia una subcarpeta de respaldos en Google Drive.

## 4. Arquitectura del Sistema

### 4.1 Diagrama de Arquitectura General

```mermaid
flowchart TB
    subgraph Android["App Android (React Native)"]
        Widget["Widget 1 Botón + Foreground Service (Kotlin)"]
        RNUI["Interfaz React Native + Caché (expo-image)"]
        SQLite["SQLite Local (Offline-First)"]
        Sync["Motor de Sincronización (WorkManager)"]
        Widget --> SQLite
        RNUI --> SQLite
        SQLite <--> Sync
    end

    subgraph Vercel["Vercel (Hosting Estático HTTPS)"]
        AngUI["PWA Angular Standalone + Service Worker (iPhone / Web)"]
    end

    subgraph Supabase["Backend (Supabase)"]
        Auth["Supabase Auth (Google OAuth)"]
        PG["PostgreSQL + RLS (Lista blanca 2 correos)"]
        RT["Supabase Realtime (Cronómetro vivo)"]
        Edge["Edge Functions (drive-upload-url / drive-media)"]
    end

    subgraph Google["Almacenamiento Privado"]
        Drive["Google Drive (5 TB) - Carpeta /DiarioPareja/"]
    end

    Sync <-->|HTTPS + JWT| PG
    Sync <-->|Upload URL / Stream + JWT| Edge
    RNUI -->|Login| Auth

    AngUI -->|Login| Auth
    AngUI <-->|HTTPS + JWT| PG
    AngUI <-->|WebSocket| RT
    AngUI <-->|Upload URL / HTTP 206 Stream + JWT| Edge

    AngUI -.->|PUT directo con URL firmada| Drive
    Sync -.->|PUT directo con URL firmada| Drive
    Edge <-->|OAuth Refresh Token en Secrets| Drive
```

### 4.2 Flujos Técnicos Clave

1. **Cronómetro Offline en Android (React Native):**
   * El usuario toca el Widget → el módulo nativo registra una fila en SQLite con `id = UUID()`, `status = 'ACTIVE'`, `started_at = now()`, `sync_status = 'PENDING_SYNC'` y levanta la notificación persistente.
   * Al detener, actualiza `ended_at = now()`, cambia `status = 'PENDING_DETAILS'` y cierra la notificación.
   * En cuanto hay conexión, el sincronizador realiza `UPSERT` hacia Supabase usando el mismo `UUID`.
2. **Subida de Fotos y Videos sin saturar Supabase (`drive-upload-url`):**
   * El cliente (Android o Angular en Vercel) solicita a `POST /drive-upload-url` una URL temporal de subida reanudable enviando su JWT de Supabase.
   * La Edge Function valida el correo contra la lista blanca, obtiene un `access_token` fresco usando tu `GOOGLE_REFRESH_TOKEN` y solicita la URL de subida a tu carpeta de 5 TB.
   * El cliente sube el archivo directamente a Google Drive mediante `PUT` (evitando el límite de memoria de la Edge Function) y guarda el `drive_file_id` resultante en la tabla `media_items`.
3. **Visualización y Streaming Privado (`drive-media`):**
   * El cliente solicita el archivo a `GET /drive-media?fileId=...&token=...` (usando el JWT de sesión validado dentro de la función).
   * La Edge Function reenvía la cabecera `Range` a Google Drive API v3 y transmite el archivo en streaming (`200 OK` o `206 Partial Content`) compatible con Safari iOS y Android.

## 5. Diseño de Base de Datos Relacional (Supabase / PostgreSQL)

### 5.1 Diagrama Entidad-Relación (ERD)

```mermaid
erDiagram
    allowed_users ||--o{ sessions : "crea (created_by)"
    allowed_users ||--o{ media_items : "sube (uploaded_by)"
    categories ||--o{ sessions : "clasifica (category_id)"
    sessions ||--o{ media_items : "contiene (session_id)"
    monthly_themes ||--o{ app_settings : "tema manual (manual_theme_month)"

    allowed_users {
        uuid id PK
        uuid auth_user_id UK
        text email UK
        text display_name
        date birth_date
        text avatar_url
        timestamptz created_at
        timestamptz updated_at
    }

    categories {
        uuid id PK
        text name
        text color_hex
        text icon_name
        int sort_order
        boolean is_default
        timestamptz updated_at
        timestamptz deleted_at
    }

    sessions {
        uuid id PK
        uuid category_id FK
        text title
        timestamptz started_at
        timestamptz ended_at
        text status
        boolean had_intimacy
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    media_items {
        uuid id PK
        uuid session_id FK
        text drive_file_id
        text thumbnail_drive_file_id
        text media_type
        text mime_type
        bigint file_size_bytes
        int width
        int height
        int duration_seconds
        uuid uploaded_by FK
        timestamptz captured_at
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    important_dates {
        uuid id PK
        text system_key UK
        text title
        text description
        text date_type
        date event_date
        int recurrence_interval_days
        smallint recurrence_day_of_month
        int notify_days_before
        timestamptz last_completed_at
        text icon_name
        text color_hex
        timestamptz updated_at
        timestamptz deleted_at
    }

    monthly_themes {
        smallint month_number PK
        text name
        text primary_color
        text secondary_color
        text accent_color
        text background_color
        text surface_color
        text background_drive_file_id
        timestamptz updated_at
    }

    app_settings {
        smallint id PK
        date first_met_date
        date relationship_start_date
        boolean onboarding_completed
        text theme_mode
        smallint manual_theme_month FK
        timestamptz updated_at
    }
```

### 5.2 Diccionario de Tablas y Reglas de Integridad

1. **`allowed_users`**: Lista blanca de los dos correos autorizados. Incluye `birth_date` (fecha de nacimiento de cada uno, capturada en el onboarding y editable después) y `auth_user_id` para enlazar con `auth.users`. Incluye un trigger que impide cambiar el `email` desde los clientes mientras permite actualizar `display_name`, `birth_date` y `avatar_url`.
2. **`app_settings`**: Tabla de fila única (`id = 1`) que almacena:
   * `first_met_date`: fecha en la que se conocieron.
   * `relationship_start_date`: fecha en la que se hicieron novios (con restricción `CHECK` asegurando que sea igual o posterior a `first_met_date`).
   * `onboarding_completed`: indica si ya completaron la pantalla inicial de fechas.
   * `theme_mode` y `manual_theme_month`: configuración compartida de temas.
3. **`categories`**: Tipos de salida con color e ícono y borrado lógico (`deleted_at`).
4. **`sessions`**: Núcleo del sistema con `status` (`'ACTIVE'`, `'PENDING_DETAILS'`, `'COMPLETED'`), validación de orden temporal e índice único parcial que impide dos cronómetros activos al mismo tiempo.
5. **`media_items`**: Referencias de fotos y videos en Google Drive (`drive_file_id`), vinculadas a su sesión y al autor (`uploaded_by`).
6. **`important_dates`**: Hitos y recordatorios con soporte para `system_key` único (`'PARTNER_1_BIRTHDAY'`, `'PARTNER_2_BIRTHDAY'`, `'FIRST_MET'`, `'ANNIVERSARY'`) para sincronizar sin duplicados las fechas ingresadas en el onboarding, además de recordatorios recurrentes como *"los ramitos"*.
7. **`monthly_themes`**: 12 filas fijas (`month_number` de 1 a 12) con la paleta y fondo opcional de cada mes.
8. **Vistas analíticas (`monthly_summary`, `yearly_summary` y `category_summary_by_month`)**: Calculan en PostgreSQL (respetando RLS mediante `security_invoker = true`) los totales de horas, días juntos, promedio por salida, momentos especiales y desglose por categoría tanto a nivel mensual como anual.

### 5.3 Script SQL Completo para Supabase (PostgreSQL + RLS)

El script ejecutable completo también se encuentra separado en el archivo `supabase_schema.md` listo para pegar en el **SQL Editor** de Supabase.

```sql
-- ============================================================================
-- 1. EXTENSIONES Y FUNCIONES AUXILIARES
-- ============================================================================
create extension if not exists pgcrypto;

-- Trigger genérico para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. TABLA DE LISTA BLANCA DE USUARIOS (INCLUYE FECHA DE NACIMIENTO)
-- ============================================================================
create table public.allowed_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null,
  birth_date date,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_allowed_users_updated_at
before update on public.allowed_users
for each row execute function public.set_updated_at();

-- Impide alterar el correo de la lista blanca desde el cliente (solo desde SQL Editor)
create or replace function public.prevent_allowed_email_change()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' and lower(new.email) <> lower(old.email) then
    raise exception 'No está permitido modificar el correo autorizado desde la app';
  end if;
  return new;
end;
$$;

create trigger trg_prevent_allowed_email_change
before update on public.allowed_users
for each row execute function public.prevent_allowed_email_change();

-- Función de seguridad utilizada por todas las políticas RLS
create or replace function public.is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.allowed_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ============================================================================
-- 3. CATEGORÍAS DE SALIDAS
-- ============================================================================
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color_hex text not null check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  icon_name text not null default 'heart',
  sort_order int not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_categories_updated_at
before update on public.categories
for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. SESIONES / ENCUENTROS
-- ============================================================================
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  title text, -- NULL indica usar el nombre de la categoría por defecto
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null default 'COMPLETED'
    check (status in ('ACTIVE', 'PENDING_DETAILS', 'COMPLETED')),
  had_intimacy boolean not null default false,
  notes text,
  created_by uuid references public.allowed_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint chk_sessions_time_order
    check (ended_at is null or ended_at >= started_at),
  constraint chk_sessions_active_has_no_end
    check (
      (status = 'ACTIVE' and ended_at is null)
      or (status in ('PENDING_DETAILS', 'COMPLETED') and ended_at is not null)
    )
);

create unique index uq_sessions_single_active
on public.sessions ((status))
where status = 'ACTIVE' and deleted_at is null;

create index idx_sessions_started_at on public.sessions (started_at desc) where deleted_at is null;
create index idx_sessions_updated_at on public.sessions (updated_at desc);

create trigger trg_sessions_updated_at
before update on public.sessions
for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. MULTIMEDIA (FOTOS Y VIDEOS EN GOOGLE DRIVE)
-- ============================================================================
create table public.media_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  drive_file_id text not null,
  thumbnail_drive_file_id text,
  media_type text not null check (media_type in ('IMAGE', 'VIDEO')),
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  width int,
  height int,
  duration_seconds int,
  uploaded_by uuid references public.allowed_users(id) on delete set null,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index idx_media_items_session_id on public.media_items (session_id) where deleted_at is null;
create index idx_media_items_updated_at on public.media_items (updated_at desc);

create trigger trg_media_items_updated_at
before update on public.media_items
for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. FECHAS IMPORTANTES Y RECORDATORIOS
-- ============================================================================
create table public.important_dates (
  id uuid primary key default gen_random_uuid(),
  system_key text unique, -- Ej: 'FIRST_MET', 'ANNIVERSARY', 'BIRTHDAY_<uuid>'
  title text not null,
  description text,
  date_type text not null
    check (date_type in ('ANNUAL_MILESTONE', 'RECURRING_REMINDER', 'ONE_TIME')),
  event_date date not null,
  recurrence_interval_days int check (recurrence_interval_days is null or recurrence_interval_days > 0),
  recurrence_day_of_month smallint check (recurrence_day_of_month is null or recurrence_day_of_month between 1 and 31),
  notify_days_before int not null default 1 check (notify_days_before >= 0),
  last_completed_at timestamptz,
  icon_name text not null default 'calendar',
  color_hex text not null default '#FF6B8B' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_important_dates_updated_at
before update on public.important_dates
for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. TEMAS MENSUALES Y CONFIGURACIÓN DE PAREJA
-- ============================================================================
create table public.monthly_themes (
  month_number smallint primary key check (month_number between 1 and 12),
  name text not null,
  primary_color text not null check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text not null check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_color text not null check (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  surface_color text not null check (surface_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_drive_file_id text,
  updated_at timestamptz not null default now()
);

create trigger trg_monthly_themes_updated_at
before update on public.monthly_themes
for each row execute function public.set_updated_at();

create table public.app_settings (
  id smallint primary key default 1 check (id = 1),
  first_met_date date,
  relationship_start_date date,
  onboarding_completed boolean not null default false,
  theme_mode text not null default 'AUTO_MONTHLY'
    check (theme_mode in ('AUTO_MONTHLY', 'MANUAL')),
  manual_theme_month smallint references public.monthly_themes(month_number),
  updated_at timestamptz not null default now(),
  constraint chk_relationship_after_met
    check (
      first_met_date is null
      or relationship_start_date is null
      or relationship_start_date >= first_met_date
    )
);

create trigger trg_app_settings_updated_at
before update on public.app_settings
for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) - CERRADO EXCLUSIVAMENTE A LOS 2 CORREOS
-- ============================================================================
alter table public.allowed_users enable row level security;
alter table public.categories enable row level security;
alter table public.sessions enable row level security;
alter table public.media_items enable row level security;
alter table public.important_dates enable row level security;
alter table public.monthly_themes enable row level security;
alter table public.app_settings enable row level security;

create policy "Solo pareja lee allowed_users"
  on public.allowed_users for select
  using (public.is_allowed_user());

create policy "Solo pareja actualiza perfil y cumpleaños en allowed_users"
  on public.allowed_users for update
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona categories"
  on public.categories for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona sessions"
  on public.sessions for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona media_items"
  on public.media_items for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona important_dates"
  on public.important_dates for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona monthly_themes"
  on public.monthly_themes for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona app_settings"
  on public.app_settings for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

-- ============================================================================
-- 9. VISTAS ANALÍTICAS (RESUMEN MENSUAL, ANUAL Y POR CATEGORÍA)
-- ============================================================================
create or replace view public.monthly_summary
with (security_invoker = true) as
select
  extract(year from started_at at time zone 'America/Mexico_City')::int as year,
  extract(month from started_at at time zone 'America/Mexico_City')::int as month,
  count(*) as total_sessions,
  count(distinct date(started_at at time zone 'America/Mexico_City')) as total_days_together,
  coalesce(sum(extract(epoch from (ended_at - started_at))) / 3600.0, 0)::numeric(10,2) as total_hours,
  coalesce(avg(extract(epoch from (ended_at - started_at))) / 60.0, 0)::numeric(10,2) as avg_session_minutes,
  count(*) filter (where had_intimacy = true) as special_moments_count
from public.sessions
where deleted_at is null
  and ended_at is not null
group by 1, 2
order by 1 desc, 2 desc;

create or replace view public.yearly_summary
with (security_invoker = true) as
select
  extract(year from started_at at time zone 'America/Mexico_City')::int as year,
  count(*) as total_sessions,
  count(distinct date(started_at at time zone 'America/Mexico_City')) as total_days_together,
  coalesce(sum(extract(epoch from (ended_at - started_at))) / 3600.0, 0)::numeric(10,2) as total_hours,
  coalesce(avg(extract(epoch from (ended_at - started_at))) / 60.0, 0)::numeric(10,2) as avg_session_minutes,
  count(*) filter (where had_intimacy = true) as special_moments_count
from public.sessions
where deleted_at is null
  and ended_at is not null
group by 1
order by 1 desc;

create or replace view public.category_summary_by_month
with (security_invoker = true) as
select
  extract(year from s.started_at at time zone 'America/Mexico_City')::int as year,
  extract(month from s.started_at at time zone 'America/Mexico_City')::int as month,
  s.category_id,
  coalesce(c.name, 'Sin categoría') as category_name,
  coalesce(c.color_hex, '#94A3B8') as color_hex,
  count(*) as sessions_count,
  coalesce(sum(extract(epoch from (s.ended_at - s.started_at))) / 3600.0, 0)::numeric(10,2) as total_hours
from public.sessions s
left join public.categories c on c.id = s.category_id
where s.deleted_at is null
  and s.ended_at is not null
group by 1, 2, 3, 4, 5
order by 1 desc, 2 desc, sessions_count desc;

-- ============================================================================
-- 10. DATOS SEMILLA INICIALES (REEMPLAZAR CORREOS ANTES DE EJECUTAR)
-- ============================================================================
insert into public.allowed_users (email, display_name) values
  ('tu_correo@gmail.com', 'Gama'),
  ('correo_pareja@gmail.com', 'Vely');

insert into public.categories (name, color_hex, icon_name, sort_order, is_default) values
  ('Cita', '#FF5C8A', 'heart', 1, true),
  ('Escuela', '#4D96FF', 'school', 2, false),
  ('Día en casita', '#6BCB77', 'home', 3, false);

insert into public.monthly_themes (month_number, name, primary_color, secondary_color, accent_color, background_color, surface_color) values
  (1, 'Enero', '#5C7AEA', '#3D56B2', '#A2B5BB', '#F8FAFC', '#FFFFFF'),
  (2, 'Febrero', '#E63946', '#FFB3C1', '#FF758F', '#FFF5F7', '#FFFFFF'),
  (3, 'Marzo', '#52B788', '#95D5B2', '#40916C', '#F4FBF7', '#FFFFFF'),
  (4, 'Abril', '#9B5DE5', '#F15BB5', '#00BBF9', '#FAF7FF', '#FFFFFF'),
  (5, 'Mayo', '#F4A261', '#E9C46A', '#E76F51', '#FFFBF5', '#FFFFFF'),
  (6, 'Junio', '#2A9D8F', '#8AB17D', '#E9C46A', '#F4FAFA', '#FFFFFF'),
  (7, 'Julio', '#0096C7', '#48CAE4', '#90E0EF', '#F2FAFD', '#FFFFFF'),
  (8, 'Agosto', '#FB8500', '#FFB703', '#8ECAE6', '#FFF9F0', '#FFFFFF'),
  (9, 'Septiembre', '#606C38', '#DDA15E', '#BC6C25', '#FAF9F5', '#FFFFFF'),
  (10, 'Octubre', '#D97706', '#92400E', '#F59E0B', '#FFFBEB', '#FFFFFF'),
  (11, 'Noviembre', '#7F5539', '#B08968', '#DDA15E', '#FAF6F2', '#FFFFFF'),
  (12, 'Diciembre', '#1D3557', '#E63946', '#A8DADC', '#F5F8FC', '#FFFFFF');

insert into public.app_settings (id, onboarding_completed, theme_mode, manual_theme_month)
values (1, false, 'AUTO_MONTHLY', 1);
```

### 5.4 Espejo Local Offline (SQLite en React Native)

La base de datos SQLite en Android replica exactamente las tablas anteriores (`allowed_users`, `categories`, `sessions`, `media_items`, `important_dates`, `monthly_themes`, `app_settings`) agregando columnas de control de sincronización y una tabla de estado:

* **Columnas extra en tablas locales sincronizables:**
  * `sync_status TEXT NOT NULL DEFAULT 'SYNCED'` (`'SYNCED'`, `'PENDING_SYNC'`, `'PENDING_DELETE'`).
* **Columnas extra exclusivas en `media_items` local:**
  * `local_uri TEXT` (ruta local del archivo antes de subirlo a Drive).
  * `upload_status TEXT NOT NULL DEFAULT 'SYNCED'` (`'PENDING_UPLOAD'`, `'UPLOADING'`, `'SYNCED'`, `'FAILED'`).
* **Tabla adicional `sync_state`:**
  * `table_name TEXT PRIMARY KEY`, `last_pulled_at TEXT` (ISO 8601 UTC para sincronización incremental).

## 6. Listado de Pantallas y Superficies

### 6.1 Superficies Nativas Exclusivas de Android (React Native)

1. **Widget de Pantalla de Inicio:** Botón compacto (1x1 o 2x1) que cambia de color/ícono según el estado (`ACTIVE` vs inactivo), muestra tiempo transcurrido si está corriendo y alterna inicio/fin con un solo toque.
2. **Notificación Persistente de Cronómetro:** Muestra tiempo en curso en la barra de estado y botón de acción directa **Detener** (al tocar el cuerpo abre el editor de la sesión).

### 6.2 Pantallas Compartidas (React Native Android y Angular PWA en Vercel)

3. **Inicio de Sesión:** Pantalla limpia con botón *"Continuar con Google"* y aviso discreto en caso de intentar entrar con una cuenta fuera de la lista blanca.
4. **Bienvenida / Configuración de Pareja (Onboarding — Primera vez):**
   * **Paso 1:** Fecha de nacimiento de ambos (con sus nombres editables).
   * **Paso 2:** Fecha en que se conocieron y fecha en que se hicieron novios.
   * Genera automáticamente los hitos correspondientes y marca `onboarding_completed = true`.
5. **Inicio / Dashboard:**
   * Tarjeta principal del cronómetro en vivo (botón Iniciar/Detener sincronizado).
   * Contadores rápidos de tiempo desde que se conocieron, tiempo siendo novios y horas acumuladas del mes actual.
   * Tarjeta del próximo evento importante (cumpleaños, aniversario o recordatorio de *ramitos*).
   * Banner discreto cuando existen sesiones en estado `PENDING_DETAILS`.
6. **Calendario Mensual (*Dots*):** Cuadrícula mensual con puntos de colores por categoría, marcadores de fechas clave (incluyendo cumpleaños, día en que se conocieron y aniversario), navegación de mes y horas totales del mes.
7. **Detalle del Día:** Suma de tiempo total de esa fecha, tarjetas cronológicas de cada sesión (horario, duración, categoría, título, indicador de *"Amorcito"*, notas) y galería combinada con visor a pantalla completa y reproductor de video.
8. **Editor / Creador de Sesión:** Formulario manual o de edición con fecha, hora inicio/fin, selector visual de categoría, título opcional, interruptor de indicador especial, notas y carga múltiple de fotos/videos con barra de progreso.
9. **Fechas Importantes y Recordatorios:** Cuentas regresivas de cumpleaños, aniversario de cuando se conocieron, aniversario de novios y eventos propios, más el gestor de recordatorios recurrentes (con botón *"Marcar como hecho"* para reiniciar el ciclo de *ramitos*).
10. **Resúmenes (Mensual y Anual / *Wrapped*):** Selector para alternar entre **Resumen Mensual** (eligiendo mes y año) y **Resumen Anual** (eligiendo año), mostrando métricas acumuladas, categoría ganadora, racha, momentos especiales y collage automático de fotos.
11. **Personalización y Ajustes:**
    * Edición de fechas de pareja (cumpleaños de ambos, fecha en que se conocieron y fecha en que se hicieron novios).
    * Selector de modo de tema (automático por mes vs. manual) y editor de paletas de los 12 meses.
    * Administrador de categorías (nombre, color, ícono).
    * *Solo Android:* Estado de cola de sincronización, tamaño y limpieza de caché local, bloqueo biométrico y exportación de respaldo JSON a Drive.

## 7. Plan Sugerido de Implementación por Fases

1. **Fase 1 — Fundaciones y BD (Supabase):** Crear proyecto en Supabase, ejecutar el script SQL en el SQL Editor, configurar Google OAuth y validar RLS con las dos cuentas.
2. **Fase 2 — Proxy de Google Drive (Edge Functions):** Configurar credenciales OAuth en Google Cloud Console (modo *Production* para que el *refresh token* no caduque a los 7 días), crear la carpeta privada y desplegar `drive-upload-url` y `drive-media`.
3. **Fase 3 — MVP Android (React Native):** Configurar Expo con *Prebuild*, SQLite local, login con Google, onboarding de fechas, motor de sincronización, Widget de 1 botón y *Foreground Service*.
4. **Fase 4 — Diario Visual Android:** Calendario de *dots*, detalle diario, editor de sesiones, subida/caché de fotos y videos y recordatorios locales.
5. **Fase 5 — PWA Colaborativa (Angular en Vercel):** Crear app Angular con `@angular/pwa`, agregar `vercel.json`, desplegar en Vercel desde GitHub, configurar Google Auth, cronómetro en vivo, onboarding/ajustes de fechas, calendario, subida de multimedia y pruebas de streaming de video en Safari iOS.
6. **Fase 6 — Resúmenes y Pulido:** Implementar vistas de **Resumen Mensual** y **Resumen Anual (*Wrapped*)**, collages automáticos, exportación de respaldo JSON a Drive y ajustes finos de temas.