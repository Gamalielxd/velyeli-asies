import {
  corsHeaders,
  getGoogleAccessToken,
  verifyAuthorizedUser,
} from "../_shared/google-auth.ts";

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

async function resolveTargetFolderId(
  accessToken: string,
  rootFolderId: string,
  subFolderRaw: string | null,
): Promise<string> {
  const clean = (subFolderRaw ?? "").trim().replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]/g, "");
  if (!clean) return rootFolderId;

  const escaped = clean.replace(/'/g, "\\'");
  const q = `'${rootFolderId}' in parents and mimeType='application/vnd.google-apps.folder' and name='${escaped}' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id?: string }> };
    const existingId = found.files?.[0]?.id;
    if (existingId) return existingId;
  }

  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        name: clean,
        mimeType: "application/vnd.google-apps.folder",
        parents: [rootFolderId],
      }),
    },
  );

  if (!createRes.ok) {
    return rootFolderId;
  }

  const created = (await createRes.json()) as { id?: string };
  return created.id || rootFolderId;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    await verifyAuthorizedUser(req);

    const accessToken = await getGoogleAccessToken();
    const rootFolderId = Deno.env.get("GOOGLE_DRIVE_FOLDER_ID")!;
    const contentType = req.headers.get("content-type") ?? "";

    // Subida directa servidor-a-servidor (evita fallos de PUT/CORS en Safari iOS).
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return new Response(
          JSON.stringify({ error: "Archivo obligatorio" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      const fileName = String(
        form.get("fileName") || file.name || `velyeli-${Date.now()}`,
      );
      const mimeType = String(
        form.get("mimeType") || file.type || "application/octet-stream",
      );
      const subFolder = form.get("subFolder")
        ? String(form.get("subFolder"))
        : null;
      const folderId = await resolveTargetFolderId(
        accessToken,
        rootFolderId,
        subFolder,
      );
      const fileBytes = new Uint8Array(await file.arrayBuffer());

      const boundary = `velyeli_${crypto.randomUUID().replace(/-/g, "")}`;
      const encoder = new TextEncoder();
      const metadata = JSON.stringify({
        name: fileName,
        parents: [folderId],
        mimeType,
      });

      const body = concatBytes([
        encoder.encode(
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
            `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
        ),
        fileBytes,
        encoder.encode(`\r\n--${boundary}--`),
      ]);

      const uploadRes = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": `multipart/related; boundary=${boundary}`,
          },
          body,
        },
      );

      if (!uploadRes.ok) {
        const detail = await uploadRes.text();
        return new Response(
          JSON.stringify({
            error: "Falló la subida a Google Drive",
            status: uploadRes.status,
            detail,
          }),
          {
            status: 502,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      const uploaded = (await uploadRes.json()) as { id?: string };
      return new Response(
        JSON.stringify({ id: uploaded.id, fileSize: fileBytes.byteLength }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Modo resumable (para videos grandes o clientes que prefieren PUT directo).
    const { fileName, mimeType, subFolder } = await req.json();
    if (!fileName || !mimeType) {
      return new Response(
        JSON.stringify({ error: "fileName y mimeType son obligatorios" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const folderId = await resolveTargetFolderId(
      accessToken,
      rootFolderId,
      typeof subFolder === "string" ? subFolder : null,
    );

    const origin = req.headers.get("Origin");
    const googleHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
    };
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
