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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    await verifyAuthorizedUser(req);

    const accessToken = await getGoogleAccessToken();
    const folderId = Deno.env.get("GOOGLE_DRIVE_FOLDER_ID")!;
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
    const { fileName, mimeType } = await req.json();
    if (!fileName || !mimeType) {
      return new Response(
        JSON.stringify({ error: "fileName y mimeType son obligatorios" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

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
