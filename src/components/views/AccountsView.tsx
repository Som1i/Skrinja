"use client";

import { ArrowLeftRight, Banknote, CreditCard, Landmark, PiggyBank, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { addAccount } from "@/lib/actions";
import { accountBalance, totalBalance } from "@/lib/budget";
import { dateTime, money, parseAmount, plural, today, txWord } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { AccountType } from "@/lib/types";
import { useUI } from "../App";
import { Modal } from "../ui";

export const ACCOUNT_TYPES: Record<AccountType, { label: string; icon: React.ComponentType<{ size?: number }> }> = {
  tekoci: { label: "Tekoči račun", icon: Landmark },
  gotovina: { label: "Gotovina", icon: Banknote },
  prihranki: { label: "Prihranki", icon: PiggyBank },
  kartica: { label: "Kreditna kartica", icon: CreditCard },
};

export default function AccountsView() {
  const { state } = useStore();
  const { openTx, go } = useUI();
  const [addOpen, setAddOpen] = useState(false);
  const total = totalBalance(state);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="hero" style={{ padding: "20px 24px" }}>
        <div className="row wrap between">
          <div>
            <div className="label">Skupno stanje vseh računov</div>
            <div className="big num" style={{ fontSize: 34 }}>{money(total)}</div>
            <div className="sub">{state.accounts.length} {plural(state.accounts.length, "račun", "računa", "računi", "računov")} · vsota stanj vseh računov</div>
          </div>
          <div className="row wrap">
            <button className="btn" style={{ background: "rgba(255,255,255,.14)", borderColor: "rgba(255,255,255,.25)", color: "#fff" }} onClick={() => openTx(null, { payee: "", splits: [], transferId: "novo" })}>
              <ArrowLeftRight size={16} /> Prenos med računi
            </button>
            <button className="btn" style={{ background: "#fff", color: "#4c1d95", borderColor: "#fff" }} onClick={() => setAddOpen(true)}>
              <Plus size={16} /> Dodaj račun
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        {state.accounts.map((a) => {
          const T = ACCOUNT_TYPES[a.type];
          const bal = accountBalance(state, a.id);
          const conn = state.connections.find((c) => c.id === a.connectionId);
          const count = state.transactions.filter((t) => t.accountId === a.id).length;
          return (
            <section key={a.id} className="card card-pad">
              <div className="row" style={{ alignItems: "flex-start" }}>
                <span className="icon-bubble"><T.icon size={18} /></span>
                <div className="grow">
                  <div style={{ fontWeight: 650, fontSize: 15.5 }}>{a.name}</div>
                  <div className="small muted">{T.label}{a.iban ? ` · ${a.iban}` : ""}</div>
                </div>
                {conn ? (
                  <span className={`badge ${conn.status === "aktivna" ? "pos" : "warn"}`}><RefreshCw size={11} /> {conn.bank}</span>
                ) : (
                  <span className="badge">Ročno</span>
                )}
              </div>
              <div className={`num ${bal < 0 ? "neg" : ""}`} style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", margin: "14px 0 4px" }}>{money(bal)}</div>
              <div className="small muted">
                Začetno stanje {money(a.startBalance)} · {count} {txWord(count)}
                {conn?.lastSync ? ` · sinhronizirano ${dateTime(conn.lastSync)}` : ""}
              </div>
              <div className="row wrap" style={{ marginTop: 14 }}>
                <button className="btn sm" onClick={() => openTx(null, { accountId: a.id })}><Plus size={14} /> Transakcija</button>
                {conn && <button className="btn sm ghost" onClick={() => go("banke")}>Povezava</button>}
              </div>
            </section>
          );
        })}
      </div>

      {addOpen && <AddAccount onClose={() => setAddOpen(false)} />}
    </div>
  );
}

function AddAccount({ onClose }: { onClose: () => void }) {
  const { update, notify } = useStore();
  const { go } = useUI();
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("tekoci");
  const [start, setStart] = useState("");
  const [iban, setIban] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseAmount(start || "0");
    if (!name.trim()) return setError("Vpiši ime računa.");
    if (cents === null) return setError("Neveljavno začetno stanje.");
    update((d) => {
      addAccount(d, { name: name.trim(), type, startBalance: type === "kartica" ? -Math.abs(cents) : cents, startDate: today(), source: "rocno", iban: iban.trim() || undefined });
    });
    notify(`Račun »${name.trim()}« je dodan. Začetno stanje je prišteto k »Še za razporeditev«.`);
    onClose();
  }

  return (
    <Modal title="Nov račun" onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="acc-form">Dodaj račun</button>
      </>
    }>
      <form id="acc-form" className="stack" onSubmit={save}>
        <div className="field">
          <span className="label">Vrsta</span>
          <div className="grid grid-2" style={{ gap: 8 }}>
            {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((t) => {
              const T = ACCOUNT_TYPES[t];
              return (
                <button type="button" key={t} className="choice" aria-pressed={type === t} onClick={() => setType(t)}>
                  <T.icon size={18} /> {T.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="field">
          <label htmlFor="acc-name">Ime</label>
          <input id="acc-name" className="input" placeholder="npr. Denarnica" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="acc-start">{type === "kartica" ? "Trenutni dolg (€)" : "Začetno stanje (€)"}</label>
            <input id="acc-start" className="input" inputMode="decimal" placeholder="0,00" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="acc-iban">IBAN (neobvezno)</label>
            <input id="acc-iban" className="input" placeholder="SI56 …" value={iban} onChange={(e) => setIban(e.target.value)} />
          </div>
          <div className="field full">
            <span className="hint">Valuta: EUR. Račun pri banki lahko povežeš tudi samodejno – <button type="button" className="btn ghost sm" style={{ height: 22, padding: "0 4px" }} onClick={() => { onClose(); go("banke"); }}>poveži banko</button>.</span>
          </div>
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}
