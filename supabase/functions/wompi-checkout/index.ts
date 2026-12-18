import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const publicKey = Deno.env.get("WOMPI_PUBLIC_KEY")!;
    const integritySecret = Deno.env.get("WOMPI_INTEGRITY_SECRET")!;
    const returnUrl = Deno.env.get("KOBROS_RETURN_URL") || "https://kolacho16.github.io/KOBROS/";
    if (!publicKey || !integritySecret) throw new Error("Falta configurar WOMPI_PUBLIC_KEY y WOMPI_INTEGRITY_SECRET en los secretos de Supabase.");
    if (!supabaseUrl || !anonKey || !serviceKey) throw new Error("La función de pagos no tiene toda la configuración de Supabase.");
    const auth = req.headers.get("Authorization");
    if (!auth) return new Response(JSON.stringify({ error: "No autenticado" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return new Response(JSON.stringify({ error: "Sesión no válida" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });

    const admin = createClient(supabaseUrl, serviceKey);
    const reference = "KOBROS-" + crypto.randomUUID();
    const amount = 500000; // COP $5.000 en centavos.
    const { error: insertError } = await admin.from("kobros_premium_payments").insert({
      user_id: user.id, reference, amount_in_cents: amount, currency: "COP", status: "PENDING"
    });
    if (insertError) throw insertError;

    const raw = reference + amount + "COP" + integritySecret;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const signature = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    const params = new URLSearchParams({
      "public-key": publicKey,
      currency: "COP",
      "amount-in-cents": String(amount),
      reference,
      "signature:integrity": signature,
      "redirect-url": returnUrl,
    });
    return new Response(JSON.stringify({ checkout_url: "https://checkout.wompi.co/p/?" + params.toString(), reference }), {
      headers: { ...cors, "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Error interno" }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
