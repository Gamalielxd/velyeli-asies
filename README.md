# Velyeli

Diario y cronómetro privado de pareja (cerrado mediante lista blanca a **2 correos**) con almacenamiento multimedia privado en **Google Drive**, diseñado para operar a costo cero.

> **¿Quieres clonar y adaptar este proyecto para tu pareja?** Consulta la guía paso a paso en [docs/ADAPTAR_PARA_OTRA_PAREJA.md](docs/ADAPTAR_PARA_OTRA_PAREJA.md).

## Estructura del monorepo

```text
velyeli-asies/
├── apps/
│   ├── web/         # PWA en Angular 22 + Service Worker (iPhone / Web, despliegue en Vercel)
│   └── mobile/      # App Android en Expo 58 / React Native (SQLite offline-first, Widget y Notifee)
├── supabase/
│   ├── config.toml
│   ├── migrations/  # Esquema consolidado + RLS, datos semilla y Realtime
│   └── functions/   # Edge Functions proxy a Google Drive (drive-upload-url, drive-media)
├── docs/            # Especificación de requerimientos, arquitectura, SQL y temas libres
└── .env.example     # Plantilla de secretos para Supabase Edge Functions
```

---

## Requisitos previos

- **Node.js 20+** y **npm**
- **Supabase CLI** (vía `npx supabase ...`) y una cuenta en [Supabase](https://supabase.com/)
- **Google Cloud Console** (para Google OAuth y Google Drive API v3)
- **Vercel** (para desplegar la PWA de `apps/web`)
- Para compilar Android: **Android Studio / SDK** local (`npx expo run:android`) o cuenta de **Expo EAS** (`npx eas-cli@latest build`)

---

## Paso 1: Configurar Supabase (Base de datos, RLS y Google Auth)

1. Crea un proyecto nuevo en [Supabase](https://supabase.com/dashboard) y guarda:
   - **Project Reference (`PROJECT_REF`)**
   - **Project URL (`https://<PROJECT_REF>.supabase.co`)**
   - **Anon Key** (*Project Settings → API*)

2. **Reemplaza los dos correos autorizados** antes de aplicar las migraciones (o actualízalos después desde el SQL Editor):
   - Edita [supabase/migrations/20261130000002_seed.sql](supabase/migrations/20261130000002_seed.sql) cambiando `correo_1@ejemplo.com` y `correo_2@ejemplo.com` por los dos correos reales de Google.

3. **Vincula el proyecto y aplica las migraciones** desde la raíz del repositorio:
   ```bash
   npx supabase login
   npx supabase link --project-ref TU_PROJECT_REF
   npx supabase db push
   ```
   *(Si ya aplicaste las migraciones antes de cambiar los correos, actualízalos directo en el SQL Editor con `update public.allowed_users set email = 'tu_correo@gmail.com' where display_name = 'Gama';`.)*

4. **Configura Google OAuth en Supabase**:
   - En **Authentication → Providers → Google**, habilita el proveedor y pega el **Client ID** y **Client Secret** creados en Google Cloud (ver Paso 2).
   - En **Authentication → URL Configuration**, configura:
     - **Site URL**: `https://tu-app.vercel.app`
     - **Redirect URLs**:
       - `http://localhost:4200/auth/callback`
       - `https://tu-app.vercel.app/auth/callback`
       - `velyeli://auth-callback`

---

## Paso 2: Configurar Google Cloud Console y Google Drive API v3

1. Entra a [Google Cloud Console](https://console.cloud.google.com/) y crea un proyecto.
2. Ve a **API y servicios → Biblioteca**, busca **Google Drive API** y haz clic en **Habilitar**.
3. Ve a **Google Auth Platform → Público** (*Pantalla de consentimiento OAuth*):
   - Elige tipo **Externo**, agrega tu correo de contacto y presiona **Publicar aplicación** (*Production*).
   - Publicarla en producción (sin enviarla a verificación) evita que el `refresh_token` de Drive expire a los 7 días.
4. Crea un **Cliente OAuth 2.0 (Aplicación web)** en **Clientes → Crear cliente**:
   - Agrega en **URIs de redireccionamiento autorizados**:
     - `https://<TU_PROJECT_REF>.supabase.co/auth/v1/callback` (para Supabase Auth)
     - `https://developers.google.com/oauthplayground` (para generar el refresh token de Drive)
   - Guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.
5. **Genera el `GOOGLE_REFRESH_TOKEN`** en [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/):
   - Abre el ícono de engrane (arriba a la derecha), marca **Use your own OAuth credentials** y pega tu `Client ID` y `Client Secret`.
   - En **Step 1**, selecciona el scope `https://www.googleapis.com/auth/drive.file` y autoriza con tu cuenta de Google Drive (5 TB).
   - En **Step 2**, haz clic en **Exchange authorization code for tokens** y copia `refresh_token`.
6. **Crea la carpeta privada de Velyeli con el mismo scope (`GOOGLE_DRIVE_FOLDER_ID`)**:
   - En **Step 3** de OAuth 2.0 Playground, envía un `POST` a `https://www.googleapis.com/drive/v3/files` con cuerpo:
     ```json
     {
       "name": "Velyeli",
       "mimeType": "application/vnd.google-apps.folder"
     }
     ```
   - Copia el campo `id` de la respuesta como `GOOGLE_DRIVE_FOLDER_ID`.

---

## Paso 3: Cargar secretos y desplegar las Edge Functions

1. Copia `.env.example` a `.env` en la raíz (este archivo está ignorado en Git) y completa los 5 valores:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REFRESH_TOKEN`
   - `GOOGLE_DRIVE_FOLDER_ID`
   - `ALLOWED_EMAILS` (los dos correos separados por coma, sin espacios)

2. Sube los secretos a Supabase y despliega ambas funciones:
   ```bash
   npx supabase secrets set --env-file .env
   npx supabase functions deploy drive-upload-url --no-verify-jwt
   npx supabase functions deploy drive-media --no-verify-jwt
   ```
   > **Nota:** Ambas funciones usan `--no-verify-jwt` para compatibilidad con llaves modernas `sb_publishable_...` y etiquetas `<img/video src>` en Safari iOS. La autenticación y la lista blanca se validan directamente contra `public.allowed_users` dentro de `supabase/functions/_shared/google-auth.ts`.

---

## Paso 4: Configurar y desplegar la PWA Angular en Vercel (`apps/web`)

1. Para desarrollo local, copia `apps/web/.env.example` a `apps/web/.env` (ignorado en Git) y completa `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
2. Desarrollo local:
   ```bash
   cd apps/web
   npm install
   npm start
   ```
3. Compilación de producción (inyecta automáticamente las variables desde `.env` o desde las variables de entorno de Vercel mediante `scripts/write-env.mjs`):
   ```bash
   cd apps/web
   npm run build
   ```
4. **Despliegue en Vercel**:
   - Importa este repositorio en [Vercel](https://vercel.com/).
   - En **Project Settings → Root Directory**, selecciona `apps/web`.
   - En **Project Settings → Environment Variables**, agrega `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
   - Vercel detectará [apps/web/vercel.json](apps/web/vercel.json) (`buildCommand: "npm run build"`, `outputDirectory: "dist/web/browser"`, rewrite SPA y cabeceras `no-cache` para el Service Worker y el manifest).
5. **Instalación en iPhone**: Abre la URL de Vercel en **Safari → Compartir → Agregar a inicio**.

---

## Paso 5: Configurar y compilar la app Android (`apps/mobile`)

1. Copia `apps/mobile/.env.example` a `apps/mobile/.env` y completa:
   ```env
   EXPO_PUBLIC_SUPABASE_URL="https://TU_PROJECT_REF.supabase.co"
   EXPO_PUBLIC_SUPABASE_ANON_KEY="TU_SUPABASE_ANON_KEY"
   ```
2. Instala dependencias:
   ```bash
   cd apps/mobile
   npm install
   ```
3. **Compilar el APK (3 opciones):**
   - **GitHub Actions (recomendado, ~8–12 min, sin instalar Android Studio):** agrega `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` en *GitHub → Settings → Secrets and variables → Actions* y ejecuta el workflow **Build Android APK** ([.github/workflows/android-apk.yml](.github/workflows/android-apk.yml)).
   - **Local con Android Studio / USB:**
     ```bash
     cd apps/mobile
     npx expo prebuild --platform android
     npx expo run:android
     ```
   - **EAS Build en la nube:** borra `extra.eas.projectId` en `apps/mobile/app.json` si hiciste fork, corre `npx eas-cli@latest init`, configura las dos variables `EXPO_PUBLIC_*` en EAS y ejecuta:
     ```bash
     cd apps/mobile
     npx eas-cli@latest build --platform android --profile preview
     ```
   *(Nota: **Expo Go** no incluye los módulos nativos de widget ni notificación persistente.)*
4. Verificaciones útiles en `apps/mobile`:
   ```bash
   npx tsc --noEmit
   npx expo-doctor
   npx expo lint
   ```

---

## Documentación adicional

Consulta la carpeta `docs/` para la documentación técnica completa, adaptación, limitaciones y roadmap:
- [Guía para adaptar el proyecto a otra pareja](docs/ADAPTAR_PARA_OTRA_PAREJA.md)
- [Documentación completa del proyecto (arquitectura, funcionalidades, limitaciones y mejoras)](docs/DOCUMENTACION_COMPLETA.md)
- [Especificación de requerimientos y arquitectura](docs/especificaci_n_de_requerimientos_y_arquitectura%20(1).md)
- [Sistema de temas libres y personalizados](docs/extra_sistema_de_temas_libres_y_personalizados.md)
- [Guía y código de Supabase Edge Functions](docs/gu_a_y_c_digo_de_supabase_edge_functions.md)
- [Script SQL de referencia](docs/script_sql_para_supabase.md)
