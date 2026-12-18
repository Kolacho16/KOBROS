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
    const { data: payment, error } = await admin.from("kobros_premium_payments")
      .select("*").eq("reference", tx.reference).maybeSingle();
    if (error) throw error;
    if (!payment) return new Response("unknown reference", { status: 404 });

    const expectedStatus = ["APPROVED", "DECLINED", "VOIDED", "ERROR"].includes(tx.status) ? tx.status : "PENDING";
    if (Number(tx.amount_in_cents) !== payment.amount_in_cents || tx.currency !== "COP") return new Response("amount mismatch", { status: 400 });
    // Claim the transition atomically: duplicate or concurrent Wompi events
    // must not extend the same subscription more than once.
    const { data: claimedPayment, error: updateError } = await admin.from("kobros_premium_payments")
      .update({ status: expectedStatus, transaction_id: tx.id, updated_at: new Date().toISOString() })
      .eq("id", payment.id)
      .neq("status", "APPROVED")
      .select("id")
      .maybeSingle();
    if (updateError) throw updateError;

    if (expectedStatus === "APPROVED" && claimedPayment) {
      const { data: current } = await admin.from("kobros_premium_subscriptions").select("*").eq("user_id", payment.user_id).maybeSingle();
      const now = new Date();
      const existingExpiry = current?.expires_at ? new Date(current.expires_at) : now;
      const start = existingExpiry > now ? existingExpiry : now;
      const expires = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
      const { error: subError } = await admin.from("kobros_premium_subscriptions").upsert({
        user_id: payment.user_id, status: "active",
        starts_at: current?.starts_at && existingExpiry > now ? current.starts_at : now.toISOString(),
        expires_at: expires.toISOString(), updated_at: now.toISOString()
      });
      if (subError) throw subError;
    }
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error(e);
    return new Response("webhook error", { status: 500 });
  }
});
