"use client";

import { AlertTriangle, ArrowRight, Landmark, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PROVIDER_LABEL,
  applySync,
  bankApi,
  listConnections,
  planAccounts,
  type Bank,
  type BankConnection,
  type ProviderId,
  type SyncedAccount,
} from "@/lib/banking/client";
import { date, dateTime, plural, uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { useUI } from "../App";
import { Empty, Modal } from "../ui";

const STATUS: Record<BankConnection["status"], { label: string; cls: string }> = {
  caka: { label: "Čaka na potrditev", cls: "warn" },
  aktivna: { label: "Aktivna", cls: "pos" },
  potekla: { label: "Soglasje poteklo", cls: "warn" },
  napaka: { label: "Napaka", cls: "neg" },
};

/** Sinhronizacija ene povezave: prenese transakcije in jih doda v »Za pregled«. */
export function useBankSync() {
  const { state, update, notify } = useStore();
  return useCallback(
    async (conn: BankConnection): Promise<boolean> => {
      // Ob prvi sinhronizaciji pripravimo ID-je računov zunaj posodobitve stanja in jih shranimo k povezavi.
      let mapping = conn.accounts;
      if (mapping.some((a) => !a.accountId)) {
        mapping = planAccounts(conn);
        const { error } = await supabase.from("bank_connections").update({ accounts: mapping }).eq("id", conn.id);
        if (error) {
          notify("Povezave ni bilo mogoče shraniti.", "napaka");
          return false;
        }
      }
      try {
        const r = await bankApi<{ accounts: SyncedAccount[] }>("sync", { connectionId: conn.id });
        const ids = r.accounts.flatMap((a) => a.transactions.map(() => uid("t-")));
        const n = applySync(structuredClone(state), conn, mapping, r.accounts, ids);
        update((d) => {
          applySync(d, conn, mapping, r.accounts, ids);
        });
        notify(n ? `${conn.bank_name}: ${n} ${plural(n, "nova transakcija čaka", "novi transakciji čakata", "nove transakcije čakajo", "novih transakcij čaka")} na pregled.` : `${conn.bank_name}: ni novih transakcij.`);
        return true;
      } catch (e) {
        notify((e as Error).message, "napaka");
        return false;
      }
    },
    [state, update, notify],
  );
}

/** Po vrnitvi iz banke dokonča povezavo in jo prvič sinhronizira. Vrne true, če je bil URL povratni klic banke. */
export function useBankReturn() {
  const { notify } = useStore();
  const sync = useBankSync();
  const { go } = useUI();
  return useCallback(async () => {
    const q = new URLSearchParams(location.search);
    const connectionId = q.get("bank_ref") ?? q.get("state");
    if (!connectionId) return;
    history.replaceState(null, "", location.pathname + "#banke");
    go("banke");
    if (q.get("error")) {
      notify(`Banka povezave ni potrdila: ${q.get("error_description") ?? q.get("error")}`, "napaka");
      await supabase.from("bank_connections").delete().eq("id", connectionId).eq("status", "caka");
      return;
    }
    try {
      const r = await bankApi<{ connection: BankConnection }>("complete", { connectionId, code: q.get("code") });
      notify(`${r.connection.bank_name} je povezana. Prenašam transakcije …`, "info");
      await sync(r.connection);
    } catch (e) {
      notify((e as Error).message, "napaka");
    }
    window.dispatchEvent(new Event("skrinja:banks"));
  }, [notify, sync, go]);
}

export default function BanksView() {
  const { notify } = useStore();
  const { go } = useUI();
  const sync = useBankSync();
  const [conns, setConns] = useState<BankConnection[] | null>(null);
  const [providers, setProviders] = useState<Record<ProviderId, boolean> | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<BankConnection | null>(null);
  const [now] = useState(() => Date.now());

  const reload = useCallback(() => {
    listConnections()
      .then(setConns)
      .catch(() => notify("Povezav ni bilo mogoče naložiti.", "napaka"));
  }, [notify]);

  useEffect(() => {
    reload();
    bankApi<Record<ProviderId, boolean>>("providers")
      .then(setProviders)
      .catch(() => setProviders({ enable: false, gocardless: false }));
    window.addEventListener("skrinja:banks", reload);
    return () => window.removeEventListener("skrinja:banks", reload);
  }, [reload]);

  const none = providers && !providers.enable && !providers.gocardless;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <p style={{ margin: 0, maxWidth: 680 }}>
          Poveži račun pri banki prek licenciranega ponudnika dostopa (PSD2). Prijavo potrdiš v svoji banki, Skrinja pa nato
          prenese transakcije zadnjih 90 dni in nove ob vsaki sinhronizaciji. Soglasje velja 90 dni.
        </p>
        <button className="btn primary" onClick={() => setAdding(true)} disabled={!providers || !!none}>
          <Plus size={16} /> Poveži banko
        </button>
      </div>

      {none && (
        <div className="banner warn" role="status">
          <AlertTriangle size={18} />
          <div className="grow small">
            Na strežniku ni nastavljen noben ponudnik. Skrbnik mora dodati ključe Enable Banking ali GoCardless. Do takrat lahko
            uporabiš uvoz izpiska CSV.
          </div>
          <button className="btn sm" onClick={() => go("uvoz")}>Uvoz CSV</button>
        </div>
      )}

      {conns === null ? (
        <section className="card card-pad muted small">Nalagam povezave …</section>
      ) : conns.filter((c) => c.status !== "caka").length === 0 ? (
        <section className="card">
          <Empty icon={<Landmark size={26} />} title="Ni povezanih bank">
            <p className="small">Poveži OTP banko, NLB ali drugo banko in transakcije se bodo uvažale v seznam Za pregled.</p>
          </Empty>
        </section>
      ) : (
        <div className="grid grid-2">
          {conns
            .filter((c) => c.status !== "caka")
            .map((c) => {
              const expired = c.valid_until && new Date(c.valid_until).getTime() < now;
              const st = STATUS[expired ? "potekla" : c.status];
              return (
                <section key={c.id} className="card tile">
                  <div className="tile-head">
                    <h3>{c.bank_name}</h3>
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="meta">
                    prek {PROVIDER_LABEL[c.provider]} · {c.accounts.length} {plural(c.accounts.length, "račun", "računa", "računi", "računov")}
                    {c.valid_until ? ` · soglasje do ${date(c.valid_until.slice(0, 10))}` : ""}
                  </div>
                  <div className="meta">{c.last_sync ? `Zadnja sinhronizacija ${dateTime(c.last_sync)}` : "Še ni sinhronizirano"}</div>
                  {c.last_error && <div className="error-text small">{c.last_error}</div>}
                  <div className="row wrap" style={{ marginTop: 12 }}>
                    {expired || c.status === "potekla" ? (
                      <button className="btn sm primary" onClick={() => setAdding(true)}><RefreshCw size={14} /> Poveži znova</button>
                    ) : (
                      <button
                        className="btn sm primary"
                        disabled={busy === c.id}
                        onClick={async () => {
                          setBusy(c.id);
                          await sync(c);
                          setBusy(null);
                          reload();
                        }}
                      >
                        <RefreshCw size={14} className={busy === c.id ? "spin" : ""} /> {busy === c.id ? "Sinhroniziram …" : "Sinhroniziraj"}
                      </button>
                    )}
                    <button className="btn sm ghost" onClick={() => go("za-pregled")}>Za pregled <ArrowRight size={14} /></button>
                    <button className="btn sm ghost" onClick={() => setRemoving(c)} aria-label={`Odstrani povezavo ${c.bank_name}`}><Trash2 size={14} /> Odstrani</button>
                  </div>
                </section>
              );
            })}
        </div>
      )}

      {adding && providers && <ConnectModal providers={providers} onClose={() => setAdding(false)} />}
      {removing && (
        <Modal
          title={`Odstrani povezavo ${removing.bank_name}`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setRemoving(null)}>Prekliči</button>
              <button
                className="btn danger"
                onClick={async () => {
                  try {
                    await bankApi("remove", { connectionId: removing.id });
                    notify("Povezava je odstranjena. Računi in transakcije ostanejo v Skrinji.", "info");
                  } catch (e) {
                    notify((e as Error).message, "napaka");
                  }
                  setRemoving(null);
                  reload();
                }}
              >
                Odstrani
              </button>
            </>
          }
        >
          <p className="small" style={{ margin: 0 }}>
            Soglasje pri banki bo preklicano. Računi in že uvožene transakcije ostanejo v Skrinji; nadaljuješ lahko z ročnim vnosom ali uvozom CSV.
          </p>
        </Modal>
      )}
    </div>
  );
}

function ConnectModal({ providers, onClose }: { providers: Record<ProviderId, boolean>; onClose: () => void }) {
  const { notify } = useStore();
  const [provider, setProvider] = useState<ProviderId | null>(providers.enable ? "enable" : providers.gocardless ? "gocardless" : null);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [going, setGoing] = useState<string | null>(null);

  useEffect(() => {
    if (!provider) return;
    let alive = true;
    bankApi<{ banks: Bank[] }>("banks", { provider, country: "SI" })
      .then((r) => alive && setBanks(r.banks))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [provider]);

  const shown = useMemo(() => (banks ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase())), [banks, q]);

  return (
    <Modal title="Poveži banko" onClose={onClose} wide>
      <div className="stack" style={{ gap: 16 }}>
        <div className="field">
          <span className="label">Ponudnik dostopa</span>
          <div className="pills" role="group" aria-label="Ponudnik dostopa" style={{ alignSelf: "flex-start" }}>
            {(["enable", "gocardless"] as const).map((p) => (
              <button
                key={p}
                aria-pressed={provider === p}
                disabled={!providers[p]}
                title={providers[p] ? undefined : "Ključi tega ponudnika niso nastavljeni na strežniku"}
                onClick={() => {
                  setProvider(p);
                  setBanks(null);
                  setError(null);
                }}
              >
                {PROVIDER_LABEL[p]}
                {!providers[p] ? " (ni nastavljen)" : ""}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="bank-q">Banka</label>
          <div style={{ position: "relative" }}>
            <Search size={16} className="muted" style={{ position: "absolute", left: 12, top: 12 }} />
            <input id="bank-q" className="input" style={{ paddingLeft: 36 }} placeholder="Npr. OTP" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          </div>
        </div>

        {error && <div className="error-text" role="alert">{error}</div>}
        {!error && banks === null && <p className="muted small" style={{ margin: 0 }}>Nalagam seznam bank …</p>}
        {banks && (
          <div className="list" style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 14 }}>
            {shown.length === 0 && <p className="muted small" style={{ margin: 16 }}>Ni zadetkov.</p>}
            {shown.map((b) => (
              <button
                key={b.id}
                className="list-item"
                disabled={!!going}
                onClick={async () => {
                  setGoing(b.id);
                  try {
                    const r = await bankApi<{ url: string }>("start", { provider, bankId: b.id, bankName: b.name, country: "SI" });
                    location.href = r.url; // potrditev v banki (SCA), nato vrnitev v Skrinjo
                  } catch (e) {
                    notify((e as Error).message, "napaka");
                    setGoing(null);
                  }
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- logotipi bank prihajajo od ponudnika */}
                {b.logo ? <img src={b.logo} alt="" width={28} height={28} style={{ borderRadius: 8, objectFit: "contain", background: "#fff" }} /> : <Landmark size={18} />}
                <span className="grow">{b.name}</span>
                {going === b.id ? <span className="small muted">Preusmerjam …</span> : <ArrowRight size={16} className="muted" />}
              </button>
            ))}
          </div>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          Skrinja ne vidi tvojega gesla za spletno banko. Prijavo potrdiš pri banki, ponudnik pa Skrinji omogoči le branje stanja in transakcij.
        </p>
      </div>
    </Modal>
  );
}
