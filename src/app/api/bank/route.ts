// API za povezave z bankami. Klic mora vsebovati žeton prijavljenega uporabnika (Supabase),
// zato vse poizvedbe v bazo tečejo s pravicami uporabnika (RLS) – strežnik ne uporablja skrivnega ključa.

import { createClient } from "@supabase/supabase-js";
import { BankError, PROVIDERS, type ProviderId } from "@/lib/banking/providers";

const json = (data: unknown, status = 200) => Response.json(data, { status });
const isProvider = (p: unknown): p is ProviderId => p === "enable" || p === "gocardless";
const daysAgo = (d: number, from = Date.now()) => new Date(from - d * 86_400_000).toISOString().slice(0, 10);

interface Body {
  action?: string;
  provider?: ProviderId;
  country?: string;
  bankId?: string;
  bankName?: string;
  connectionId?: string;
  code?: string | null;
}

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return json({ error: "Prijava je potrebna." }, 401);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return json({ error: "Prijava je potekla. Prijavi se znova." }, 401);

  let b: Body;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Neveljavna zahteva." }, 400);
  }

  try {
    if (b.action === "providers") {
      return json({ enable: PROVIDERS.enable.configured(), gocardless: PROVIDERS.gocardless.configured() });
    }
    if (!isProvider(b.provider) && b.action !== "complete" && b.action !== "sync" && b.action !== "remove") {
      return json({ error: "Neznan ponudnik." }, 400);
    }

    if (b.action === "banks") {
      const p = PROVIDERS[b.provider!];
      if (!p.configured()) return json({ error: "Ponudnik ni nastavljen na strežniku." }, 501);
      return json({ banks: await p.banks((b.country ?? "SI").toUpperCase()) });
    }

    if (b.action === "start") {
      const p = PROVIDERS[b.provider!];
      if (!p.configured()) return json({ error: "Ponudnik ni nastavljen na strežniku." }, 501);
      if (!b.bankId || !b.bankName) return json({ error: "Izberi banko." }, 400);
      const id = `bc-${crypto.randomUUID().slice(0, 8)}`;
      const origin = new URL(req.url).origin;
      // Enable Banking zahteva vnaprej registriran naslov, zato povezavo prepoznamo po »state«.
      const redirectUrl = b.provider === "enable" ? `${origin}/` : `${origin}/?bank_ref=${id}`;
      const country = (b.country ?? "SI").toUpperCase();
      const r = await p.start({ bankId: b.bankId, country, state: id, redirectUrl });
      const ins = await db.from("bank_connections").insert({ id, provider: b.provider, bank_name: b.bankName, bank_id: b.bankId, ref: r.ref ?? null, status: "caka" });
      if (ins.error) throw new BankError(ins.error.message, 500);
      return json({ url: r.url });
    }

    // Ostala dejanja delajo z obstoječo povezavo uporabnika.
    const { data: conn, error } = await db.from("bank_connections").select("*").eq("id", b.connectionId ?? "").maybeSingle();
    if (error) throw new BankError(error.message, 500);
    if (!conn) return json({ error: "Povezava ne obstaja." }, 404);
    const p = PROVIDERS[conn.provider as ProviderId];

    if (b.action === "complete") {
      const r = await p.complete({ ref: conn.ref, code: b.code });
      const upd = await db
        .from("bank_connections")
        .update({ ref: r.ref, valid_until: r.validUntil, status: "aktivna", last_error: null, accounts: r.accounts.map((a) => ({ ...a, accountId: null })) })
        .eq("id", conn.id)
        .select()
        .single();
      if (upd.error) throw new BankError(upd.error.message, 500);
      return json({ connection: upd.data });
    }

    if (b.action === "sync") {
      if (conn.status !== "aktivna" || !conn.ref) return json({ error: "Povezava ni aktivna. Poveži banko znova." }, 409);
      if (conn.valid_until && new Date(conn.valid_until).getTime() < Date.now()) {
        await db.from("bank_connections").update({ status: "potekla" }).eq("id", conn.id);
        return json({ error: "Soglasje je poteklo. Poveži banko znova." }, 409);
      }
      // Ob ponovni sinhronizaciji vzamemo teden prekrivanja; podvojitve prepreči ID banke.
      const from = conn.last_sync ? daysAgo(7, new Date(conn.last_sync).getTime()) : daysAgo(89);
      try {
        const accounts = [];
        for (const a of conn.accounts as { remoteId: string }[]) {
          const [transactions, balance] = await Promise.all([p.transactions(conn.ref, a.remoteId, from), p.balance(conn.ref, a.remoteId).catch(() => null)]);
          accounts.push({ remoteId: a.remoteId, balance, transactions });
        }
        await db.from("bank_connections").update({ last_sync: new Date().toISOString(), last_error: null }).eq("id", conn.id);
        return json({ accounts });
      } catch (e) {
        await db.from("bank_connections").update({ last_error: (e as Error).message }).eq("id", conn.id);
        throw e;
      }
    }

    if (b.action === "remove") {
      if (conn.ref) await p.revoke(conn.ref);
      await db.from("bank_connections").delete().eq("id", conn.id);
      return json({ ok: true });
    }

    return json({ error: "Neznano dejanje." }, 400);
  } catch (e) {
    const status = e instanceof BankError ? e.status : 500;
    return json({ error: (e as Error).message || "Napaka strežnika." }, status);
  }
}
