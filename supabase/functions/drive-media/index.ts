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
