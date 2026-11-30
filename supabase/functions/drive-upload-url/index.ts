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
