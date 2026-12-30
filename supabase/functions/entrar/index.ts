// Entrada al reto: comprueba el código del grupo y, solo si es correcto, crea un acceso para ese móvil.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false, autoRefreshToken: false } });
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  let uid: string | undefined;
  try {
    const b = await req.json();
    if (typeof b?.code !== "string" || typeof b?.name !== "string" || b.code.length > 100 || b.name.length > 100) {
      return reply({ status: "name" }, 400);
    }
    const args = { p_code: b.code, p_name: b.name, p_claim: b.claim === true };
    const join = async (p_uid: string | null) => {
      const { data, error } = await db.rpc("join_reto", { ...args, p_uid });
      if (error) throw error;
      return data as string;
    };
    const check = await join(null);
    if (check !== "ok") return reply({ status: check });
    const email = `${crypto.randomUUID()}@reto.invalid`, password = crypto.randomUUID() + crypto.randomUUID();
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    uid = data.user.id;
    const status = await join(uid);
    if (status !== "ok") {
      await db.auth.admin.deleteUser(uid);
      return reply({ status });
    }
    return reply({ status, email, password });
  } catch (e) {
    console.error(e instanceof Error ? e.message : JSON.stringify(e));
    if (uid) await db.auth.admin.deleteUser(uid).catch(() => {});
    return reply({ status: "error" }, 500);
  }
});
