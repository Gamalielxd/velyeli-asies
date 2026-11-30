# Guía y Código: Supabase Edge Functions para Google Drive API v3

Este documento reúne la configuración de Google Cloud Console, el código completo del proxy autenticado en Supabase Edge Functions y los comandos de despliegue para subir fotos/videos a tu Google Drive (5 TB) y reproducirlos de forma privada tanto en la app **React Native (Android)** como en la **PWA de Angular (Vercel / Safari iOS)**.

---

## 1. Estructura de carpetas en tu proyecto

Crea esta estructura dentro de la carpeta raíz de tu repositorio (o en una carpeta dedicada a tu backend de Supabase):

```text
supabase/
├── config.toml
└── functions/
    ├── _shared/
    │   └── google-auth.ts
    ├── drive-upload-url/
    │   └── index.ts
    └── drive-media/
        └── index.ts
```

* **`_shared/google-auth.ts` (Archivo 1):** Valida el JWT de Supabase, revisa la lista blanca de sus dos correos y renueva el `access_token` de Google Drive.
* **`drive-upload-url/index.ts` (Archivo 2):** Solicita a Google Drive una URL firmada de subida directa (*Resumable Upload*) para que los archivos viajen directo del teléfono a Drive sin saturar la memoria de Supabase.
* **`drive-media/index.ts` (Archivo 3):** Sirve fotos y hace streaming `HTTP 206 Partial Content` de videos para que funcionen y puedan adelantarse correctamente en Safari iOS y Android.
* **`config.toml` (Archivo 4):** Desactiva la validación automática de cabecera JWT solo en `drive-media` para permitir el parámetro `?token=` requerido por la etiqueta `<video>` en Safari (la validación real del token y lista blanca ocurre dentro de la función).

---

## 2. Preparar credenciales de Google Drive API v3 (sin caducidad de 7 días)

Antes de desplegar, obtén los cuatro valores secretos: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` y `GOOGLE_DRIVE_FOLDER_ID`.

1. **Habilitar la API:**
   * Entra a [Google Cloud Console](https://console.cloud.google.com/) y crea un proyecto nuevo.
   * Ve a **API y servicios → Biblioteca**, busca **Google Drive API** y haz clic en **Habilitar**.
2. **Configurar pantalla de consentimiento en Producción:**
   * Ve a **Google Auth Platform → Público** (o *Pantalla de consentimiento OAuth*).
   * Selecciona tipo **Externo**, agrega tu correo y presiona **Publicar aplicación** (*Production*).
   * No hace falta enviarla a verificación de Google; publicarla evita que tu `refresh_token` caduque cada 7 días.
3. **Crear cliente OAuth:**
   * Ve a **Clientes → Crear cliente**, selecciona **Aplicación web**.
   * En **URIs de redireccionamiento autorizados**, agrega exactamente:
     `https://developers.google.com/oauthplayground`
   * Guarda tu **Client ID** y **Client Secret**.
4. **Generar el `GOOGLE_REFRESH_TOKEN`:**
   * Abre [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
   * Haz clic en el ícono de configuración (engrane arriba a la derecha), activa **Use your own OAuth credentials** y pega tu `Client ID` y `Client Secret`.
   * En el **Paso 1**, selecciona el permiso `https://www.googleapis.com/auth/drive.file` y autoriza con tu cuenta de Google de 5 TB. Si aparece el aviso de *"App no verificada"*, entra a **Configuración avanzada → Continuar**.
   * En el **Paso 2**, presiona **Exchange authorization code for tokens** y copia el valor de **`refresh_token`**.
5. **Crear la carpeta privada con el mismo permiso (`GOOGLE_DRIVE_FOLDER_ID`):**
   * Con el permiso restringido `drive.file`, la app solo puede ver carpetas creadas por ella misma.
   * En el **Paso 3** de OAuth 2.0 Playground, realiza una petición `POST` a:
     `https://www.googleapis.com/drive/v3/files`
   * En el cuerpo (*Request body*) envía:
     ```json
     {
       "name": "DiarioPareja",
       "mimeType": "application/vnd.google-apps.folder"
     }
     ```
   * Copia el campo **`id`** de la respuesta: ese es tu `GOOGLE_DRIVE_FOLDER_ID`.
   * *(Alternativa: si prefieres crear la carpeta manualmente desde tu Drive, usa el permiso amplio `https://www.googleapis.com/auth/drive` en el paso 4).*

---

## 3. Código de los archivos

### Archivo 1: `supabase/functions/_shared/google-auth.ts`

```typescript
import { createClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, range",
  "Access-Control-Expose-Headers":
    "content-range, content-length, accept-ranges",
};

export async function verifyAuthorizedUser(
  req: Request,
  allowQueryToken = false,
) {
  let token = "";
  const authHeader = req.headers.get("Authorization");

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.slice(7);
  } else if (allowQueryToken) {
    token = new URL(req.url).searchParams.get("token") ?? "";
  }

  if (!token) {
    throw new Response(JSON.stringify({ error: "Token requerido" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) {
    throw new Response(JSON.stringify({ error: "Sesión inválida" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const allowed = (Deno.env.get("ALLOWED_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase());

  if (!allowed.includes(data.user.email.toLowerCase())) {
    throw new Response(JSON.stringify({ error: "Correo no autorizado" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return data.user;
}

export async function getGoogleAccessToken(): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("GOOGLE_CLIENT_ID")!,
      client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!,
      refresh_token: Deno.env.get("GOOGLE_REFRESH_TOKEN")!,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error renovando token de Google: ${errText}`);
  }

  const data = await res.json();
  return data.access_token;
}
```

### Archivo 2: `supabase/functions/drive-upload-url/index.ts`

```typescript
import {
  corsHeaders,
  getGoogleAccessToken,
  verifyAuthorizedUser,
} from "../_shared/google-auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    await verifyAuthorizedUser(req);

    const { fileName, mimeType, fileSize } = await req.json();
    if (!fileName || !mimeType) {
      return new Response(
        JSON.stringify({ error: "fileName y mimeType son obligatorios" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const accessToken = await getGoogleAccessToken();
    const folderId = Deno.env.get("GOOGLE_DRIVE_FOLDER_ID")!;
    const origin = req.headers.get("Origin");

    const googleHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
    };

    if (fileSize) {
      googleHeaders["X-Upload-Content-Length"] = String(fileSize);
    }
    if (origin) {
      googleHeaders["Origin"] = origin;
    }

    const initRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
      {
        method: "POST",
        headers: googleHeaders,
        body: JSON.stringify({
          name: fileName,
          parents: [folderId],
          mimeType,
        }),
      },
    );

    const uploadUrl = initRes.headers.get("Location");
    if (!initRes.ok || !uploadUrl) {
      const detail = await initRes.text();
      return new Response(
        JSON.stringify({ error: "No se pudo iniciar subida", detail }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(JSON.stringify({ uploadUrl }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    if (err instanceof Response) return err;
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
```

### Archivo 3: `supabase/functions/drive-media/index.ts`

```typescript
import {
  corsHeaders,
  getGoogleAccessToken,
  verifyAuthorizedUser,
} from "../_shared/google-auth.ts";

const FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    await verifyAuthorizedUser(req, true);

    const url = new URL(req.url);
    const fileId = url.searchParams.get("fileId") ?? "";

    if (!FILE_ID_REGEX.test(fileId)) {
      return new Response(JSON.stringify({ error: "fileId inválido" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accessToken = await getGoogleAccessToken();
    const driveHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };

    const range = req.headers.get("Range");
    if (range) {
      driveHeaders["Range"] = range;
    }

    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      { headers: driveHeaders },
    );

    if (!driveRes.ok && driveRes.status !== 206) {
      return new Response("Archivo no encontrado", {
        status: driveRes.status,
        headers: corsHeaders,
      });
    }

    const resHeaders = new Headers(corsHeaders);
    resHeaders.set(
      "Content-Type",
      driveRes.headers.get("Content-Type") ?? "application/octet-stream",
    );
    resHeaders.set("Accept-Ranges", "bytes");
    resHeaders.set("Cache-Control", "private, max-age=3600");

    const contentLength = driveRes.headers.get("Content-Length");
    if (contentLength) resHeaders.set("Content-Length", contentLength);

    const contentRange = driveRes.headers.get("Content-Range");
    if (contentRange) resHeaders.set("Content-Range", contentRange);

    return new Response(driveRes.body, {
      status: driveRes.status,
      headers: resHeaders,
    });
  } catch (err) {
    if (err instanceof Response) return err;
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
```

### Archivo 4: `supabase/config.toml`

```toml
[functions.drive-media]
verify_jwt = false
```

---

## 4. Comandos de despliegue en Supabase CLI

Ejecuta estos comandos desde la carpeta raíz de tu proyecto:

### Paso 1: Iniciar sesión y vincular tu proyecto
```bash
npx supabase login
npx supabase init
npx supabase link --project-ref TU_PROJECT_REF
```
*(El `PROJECT_REF` es el identificador de 20 caracteres que aparece en la URL del dashboard de tu proyecto en Supabase).*

### Paso 2: Configurar las variables secretas
```bash
npx supabase secrets set \
  GOOGLE_CLIENT_ID="tu_client_id.apps.googleusercontent.com" \
  GOOGLE_CLIENT_SECRET="tu_client_secret" \
  GOOGLE_REFRESH_TOKEN="tu_refresh_token" \
  GOOGLE_DRIVE_FOLDER_ID="id_de_la_carpeta_DiarioPareja" \
  ALLOWED_EMAILS="tu_correo@gmail.com,correo_de_ella@gmail.com"
```

### Paso 3: Desplegar ambas funciones
```bash
npx supabase functions deploy drive-upload-url
npx supabase functions deploy drive-media --no-verify-jwt
```

---

## 5. Cómo consumir las funciones desde Angular y React Native

### Subir una foto o video (en 2 pasos)
```typescript
// 1. Pedir la URL temporal firmada de subida a Supabase
const { data, error } = await supabase.functions.invoke("drive-upload-url", {
  body: {
    fileName: file.name,
    mimeType: file.type,
    fileSize: file.size,
  },
});

if (error || !data?.uploadUrl) {
  throw new Error("No se pudo obtener la URL de subida");
}

// 2. Subir el archivo directo a Google Drive (sin exponer credenciales)
const uploadRes = await fetch(data.uploadUrl, {
  method: "PUT",
  headers: { "Content-Type": file.type },
  body: file,
});

const { id: driveFileId } = await uploadRes.json();

// 3. Guardar la referencia driveFileId en la tabla media_items de Supabase
```

### Mostrar fotos o reproducir videos con soporte Safari iOS
```typescript
const { data: { session } } = await supabase.auth.getSession();

const mediaUrl =
  `${SUPABASE_URL}/functions/v1/drive-media?fileId=${driveFileId}&token=${session?.access_token}`;
```

* En **Angular (Vercel / Safari iOS)**: pasa `mediaUrl` directamente al atributo `[src]` de `<img>` o `<video playsinline controls>`.
* En **React Native (Android)**: usa `mediaUrl` junto con `expo-image` (con caché en disco activada) para fotos y miniaturas, o el reproductor nativo de video para clips.