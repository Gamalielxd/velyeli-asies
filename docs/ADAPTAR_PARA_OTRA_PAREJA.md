# Guía para adaptar Velyeli a otra pareja

Esta guía explica todo lo que necesitas cambiar después de hacer **Fork** o **clonar** este repositorio para desplegar tu propia instancia 100% privada (a costo \$0 usando Supabase, Google Drive, Vercel y GitHub Actions).

---

## 1. Clona o haz Fork del repositorio

1. Haz clic en **Fork** en GitHub (recomendado para poder usar GitHub Actions y Vercel directo en tu cuenta) o clona el proyecto:
   ```bash
   git clone https://github.com/<TU_USUARIO>/<TU_REPO>.git
   cd <TU_REPO>
   ```
2. Ninguna credencial personal viene guardada en Git: todas las URLs, llaves y secretos se configuran en archivos `.env` locales (ignorados por Git) y en las variables de **Vercel**, **Supabase** y **GitHub Secrets**.

---

## 2. Configura tu Supabase (Base de datos + Auth)

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/dashboard) y anota:
   - `PROJECT_REF`
   - `SUPABASE_URL` (`https://<PROJECT_REF>.supabase.co`)
   - `SUPABASE_ANON_KEY` (llave pública *anon / publishable*)
2. Edita [supabase/migrations/20261130000002_seed.sql](../supabase/migrations/20261130000002_seed.sql) con los **2 correos de Google** y los **2 nombres** de tu pareja:
   ```sql
   insert into public.allowed_users (email, display_name) values
     ('correo_persona_1@gmail.com', 'Nombre 1'),
     ('correo_persona_2@gmail.com', 'Nombre 2');
   ```
3. *(Opcional — zona horaria)* Si no vives en México, reemplaza `'America/Mexico_City'` en [supabase/migrations/20261130000001_initial_schema.sql](../supabase/migrations/20261130000001_initial_schema.sql) por tu zona horaria IANA (ej. `'America/Bogota'`, `'Europe/Madrid'`, `'America/Argentina/Buenos_Aires'`).
4. Aplica todas las migraciones (6 archivos SQL en `supabase/migrations/`):
   ```bash
   npx supabase login
   npx supabase link --project-ref TU_PROJECT_REF
   npx supabase db push
   ```
5. En **Supabase Dashboard → Authentication → URL Configuration**, configura:
   - **Site URL:** `https://<tu-app>.vercel.app`
   - **Redirect URLs:**
     - `http://localhost:4200/auth/callback`
     - `https://<tu-app>.vercel.app/auth/callback`
     - `<tu-scheme>://auth-callback` *(por defecto `velyeli://auth-callback`)*

---

## 3. Configura Google Cloud y Google Drive privado

Sigue los **Pasos 2 y 3** de [README.md](../README.md):
1. Habilita **Google Drive API** en Google Cloud Console y publica la pantalla de consentimiento OAuth en modo **Production** (para que el refresh token no caduque a los 7 días).
2. Crea un cliente OAuth 2.0 Web con las URIs:
   - `https://<TU_PROJECT_REF>.supabase.co/auth/v1/callback`
   - `https://developers.google.com/oauthplayground`
3. Activa el proveedor **Google** en Supabase Auth con tu `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.
4. Genera `GOOGLE_REFRESH_TOKEN` y crea tu carpeta privada en Drive (`GOOGLE_DRIVE_FOLDER_ID`) usando OAuth 2.0 Playground con el scope `https://www.googleapis.com/auth/drive.file`.
5. Copia `.env.example` a `.env` en la raíz, llena los 5 valores (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, `ALLOWED_EMAILS`) y súbelos a Supabase:
   ```bash
   npx supabase secrets set --env-file .env
   npx supabase functions deploy drive-upload-url --no-verify-jwt
   npx supabase functions deploy drive-media --no-verify-jwt
   ```

---

## 4. Despliega la PWA Web en Vercel (`apps/web`)

1. Para probar localmente, copia `apps/web/.env.example` a `apps/web/.env` y llena `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
2. Importa tu Fork en [Vercel](https://vercel.com/):
   - **Root Directory:** `apps/web`
   - **Environment Variables:** agrega:
     - `SUPABASE_URL` = `https://<TU_PROJECT_REF>.supabase.co`
     - `SUPABASE_ANON_KEY` = `<tu llave pública de Supabase>`
3. Vercel ejecutará automáticamente `npm run build` (que corre `scripts/write-env.mjs` para inyectar tus variables antes de compilar Angular).
4. En iPhone, abre la URL de Vercel en **Safari → Compartir → Agregar a inicio**.

---

## 5. Compila la App Android (`apps/mobile`)

### Opción rápida (sin instalar Android Studio): GitHub Actions
1. En tu Fork de GitHub ve a **Settings → Secrets and variables → Actions → New repository secret** y agrega:
   - `EXPO_PUBLIC_SUPABASE_URL` = `https://<TU_PROJECT_REF>.supabase.co`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` = `<tu llave pública de Supabase>`
2. Ve a la pestaña **Actions → Build Android APK → Run workflow**.
3. En ~8–12 minutos podrás descargar `velyeli-android-apk` desde la sección **Artifacts** e instalar el `.apk` en Android.

### Opción local o con EAS Build
1. Copia `apps/mobile/.env.example` a `apps/mobile/.env` y llena `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. Si vas a compilar con **Expo EAS** en tu propia cuenta:
   - Borra el campo `extra.eas.projectId` en [apps/mobile/app.json](../apps/mobile/app.json) y corre `npx eas-cli@latest init` dentro de `apps/mobile`.
   - Agrega `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` en EAS Environment Variables (o en tu `apps/mobile/eas.json` local sin subir secretos privados).

---

## 6. Checklist opcional de personalización (nombre, íconos y saludos)

Si quieres cambiar el nombre **"Velyeli"** por el nombre de tu pareja:

| Qué cambiar | Archivo(s) |
| --- | --- |
| Nombre de la app Web y pestaña | [apps/web/src/index.html](../apps/web/src/index.html), [apps/web/public/manifest.webmanifest](../apps/web/public/manifest.webmanifest) y [apps/web/src/app/layout/shell.ts](../apps/web/src/app/layout/shell.ts) |
| Logo e íconos Web | `apps/web/public/logo.png`, `apps/web/public/favicon.ico` y `apps/web/public/icons/*` |
| Nombre, paquete Android (`package`), `scheme` y widget | [apps/mobile/app.json](../apps/mobile/app.json) |
| Íconos y splash de Android | `apps/mobile/assets/images/*` |
| Saludo personalizado (`Bienvenido` / `Bienvenida`) | [apps/web/src/app/core/settings.service.ts](../apps/web/src/app/core/settings.service.ts) y [apps/mobile/src/app/(tabs)/dashboard.tsx](../apps/mobile/src/app/(tabs)/dashboard.tsx) *(por defecto muestra `Hola, <Nombre>` para cualquier nombre)* |
| Texto de respaldo y marca | [apps/web/src/app/pages/settings/settings.ts](../apps/web/src/app/pages/settings/settings.ts) |
