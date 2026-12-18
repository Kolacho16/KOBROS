import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function valueAt(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce((v: any, key) => v?.[key], obj as any);
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  try {
    const event = await req.json();
    if (event?.event !== "transaction.updated") return new Response("ignored", { status: 200 });
    const tx = event?.data?.transaction;
    const properties = event?.signature?.properties;
    const checksum = String(event?.signature?.checksum || req.headers.get("X-Event-Checksum") || "");
    const secret = Deno.env.get("WOMPI_EVENTS_SECRET");
    if (!tx || !Array.isArray(properties) || !checksum || !secret) return new Response("invalid event", { status: 400 });
    const concatenated = properties.map((p: string) => String(valueAt(event.data, p) ?? "")).join("") + String(event.timestamp) + secret;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(concatenated));
    const expected = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    if (!equal(expected, checksum.toUpperCase())) return new Response("invalid signature", { status: 401 });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const expectedStatus = ["APPROVED", "DECLINED", "VOIDED", "ERROR", "PENDING"].includes(tx.status) ? tx.status : null;
    if (!expectedStatus) return new Response("unsupported status", { status: 400 });

    const { error: applyError } = await admin.rpc("apply_kobros_wompi_event", {
      p_reference: tx.reference,
      p_transaction_id: String(tx.id),
      p_status: expectedStatus,
      p_amount_in_cents: Number(tx.amount_in_cents),
      p_currency: String(tx.currency),
    });
    if (applyError) throw applyError;
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error(e);
    return new Response("webhook error", { status: 500 });
  }
});
