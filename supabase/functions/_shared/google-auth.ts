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
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) {
    throw new Response(JSON.stringify({ error: "Sesión inválida" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const email = data.user.email.toLowerCase();

  // Fuente de verdad principal: tabla public.allowed_users (protegida por RLS).
  const { data: allowedRow } = await supabase
    .from("allowed_users")
    .select("id")
    .ilike("email", email)
    .maybeSingle();

  const allowed = (Deno.env.get("ALLOWED_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (!allowedRow && !allowed.includes(email)) {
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
