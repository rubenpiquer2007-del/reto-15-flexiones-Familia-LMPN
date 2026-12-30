// Manda los avisos de tiempo. Solo la llama la base de datos, con su clave interna.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";

const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false, autoRefreshToken: false } });
const SITE = "https://rubenpiquer2007-del.github.io/reto-15-flexiones-Familia-LMPN/";
const TITLES: Record<number, string> = {
  300: "Quedan 5 horas", 180: "Quedan 3 horas", 60: "Queda 1 hora", 10: "¡Quedan 10 minutos!",
};

Deno.serve(async (req) => {
  try {
    const { data: c, error } = await db.from("push_config").select("*").single();
    if (error) throw error;
    if (req.headers.get("x-reto") !== c.cron_secret) return new Response("no", { status: 403 });
    if (!c.vapid_public) {
      const k = webpush.generateVAPIDKeys();
      const r = await db.from("push_config").update({ vapid_public: k.publicKey, vapid_private: k.privateKey }).eq("one", true).is("vapid_public", null);
      if (r.error) throw r.error;
      return Response.json({ keys: "created" });
    }
    const { mins } = await req.json();
    if (!TITLES[mins]) return Response.json({ sent: 0 });
    const due = await db.rpc("due_pushes");
    if (due.error) throw due.error;
    const body = JSON.stringify({ title: TITLES[mins], body: "Aún no has mandado tus 15 flexiones de hoy. El día cierra a las 3:00." });
    const codes = await Promise.all(due.data.map(async (p: { endpoint: string; p256dh: string; auth: string }) => {
      try {
        const d = webpush.generateRequestDetails({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, body, {
          vapidDetails: { subject: SITE, publicKey: c.vapid_public, privateKey: c.vapid_private }, TTL: mins * 60, urgency: "high",
        });
        const r = await fetch(d.endpoint, { method: "POST", headers: d.headers as Record<string, string>, body: d.body });
        if (r.status === 404 || r.status === 410) await db.from("pushes").delete().eq("endpoint", p.endpoint);
        else if (!r.ok) console.error(r.status, (await r.text()).slice(0, 200));
        return r.status;
      } catch (e) {
        console.error(e instanceof Error ? e.message : String(e));
        return 0;
      }
    }));
    return Response.json({ codes });
  } catch (e) {
    console.error(e instanceof Error ? e.message : JSON.stringify(e));
    return new Response("error", { status: 500 });
  }
});
