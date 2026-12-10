"use client";

import { AlertTriangle, CheckCircle2, ExternalLink, KeyRound, Link2, Plus, RefreshCw, ShieldCheck, Unlink, XCircle } from "lucide-react";
import { useState } from "react";
import { connectBank, reapplyRules, renewConsent, revokeConnection } from "@/lib/actions";
import { consentDaysLeft, initialImportFeed } from "@/lib/bank";
import { addDays, date, dateTime, dayWord, today } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { BankConnection, BankName } from "@/lib/types";
import { useUI } from "../App";
import { ScaPrompt } from "../SyncModal";
import { BankBadge, Empty, Modal, Switch } from "../ui";

export default function BanksView() {
  const { state, update, notify } = useStore();
  const { openSync } = useUI();
  const [connectOpen, setConnectOpen] = useState(false);
  const [renewFor, setRenewFor] = useState<BankConnection | null>(null);
  const [revokeFor, setRevokeFor] = useState<BankConnection | null>(null);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <p style={{ margin: 0, maxWidth: 640 }}>
          Povezava poteka prek licenciranega ponudnika dostopa (PSD2). Prijava in potrditev sta na strani banke – Skrinja ne
          vidi tvojih bančnih poverilnic, dostopni žeton pa je v bazi shranjen šifrirano.
        </p>
        <div className="row wrap">
          <button className="btn" onClick={() => openSync()} disabled={!state.connections.length}>
            <RefreshCw size={16} /> Sinhroniziraj vse
          </button>
          <button className="btn primary" onClick={() => setConnectOpen(true)}>
            <Plus size={16} /> Poveži banko
          </button>
        </div>
      </div>

      {state.connections.length === 0 ? (
        <section className="card">
          <Empty icon={<Link2 size={26} />} title="Ni povezanih bank">
            <p className="small">Poveži OTP banko ali NLB in transakcije se bodo uvažale samodejno.</p>
          </Empty>
        </section>
      ) : (
        <div className="grid grid-2">
          {state.connections.map((c) => {
            const days = consentDaysLeft(c);
            const accounts = state.accounts.filter((a) => a.connectionId === c.id);
            const expiring = days <= 7;
            return (
              <section key={c.id} className="card card-pad stack" style={{ gap: 14 }}>
                <div className="row">
                  <BankBadge bank={c.bank} />
                  <div className="grow">
                    <div style={{ fontWeight: 500, fontSize: 15.5 }}>{c.bank}</div>
                    <div className="small muted">{accounts.map((a) => a.name).join(", ") || "brez računov"}</div>
                  </div>
                  {c.status === "aktivna" && !expiring && <span className="badge pos"><CheckCircle2 size={12} /> Aktivna</span>}
                  {c.status === "napaka" && <span className="badge neg"><XCircle size={12} /> Napaka</span>}
                  {(c.status === "potekla" || days < 0) && <span className="badge warn"><AlertTriangle size={12} /> Potekla</span>}
                  {c.status === "aktivna" && expiring && days >= 0 && <span className="badge warn"><AlertTriangle size={12} /> Poteka</span>}
                </div>

                <dl className="small" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", margin: 0 }}>
                  <dt className="muted">Soglasje velja do</dt>
                  <dd style={{ margin: 0 }} className={expiring ? "warn-text" : ""}>
                    {date(c.consentUntil)} ({days < 0 ? "poteklo" : `še ${days} ${dayWord(days)}`})
                  </dd>
                  <dt className="muted">Zadnja sinhronizacija</dt>
                  <dd style={{ margin: 0 }}>{c.lastSync ? dateTime(c.lastSync) : "še ni bila izvedena"}</dd>
                  <dt className="muted">ID soglasja</dt>
                  <dd style={{ margin: 0 }} className="mono">{c.consentId}</dd>
                  <dt className="muted">Žeton</dt>
                  <dd style={{ margin: 0 }} className="mono"><KeyRound size={12} style={{ verticalAlign: -1 }} /> {c.tokenEncrypted} (AES-256-GCM)</dd>
                </dl>

                {expiring && (
                  <div className="banner warn">
                    <AlertTriangle size={18} />
                    <div className="small grow">Soglasje {days < 0 ? "je poteklo" : "kmalu poteče"}. Obnova traja manj kot minuto.</div>
                  </div>
                )}

                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => openSync(c.id)}><RefreshCw size={14} /> Sinhroniziraj</button>
                  <button className={`btn sm ${expiring ? "" : "ghost"}`} onClick={() => setRenewFor(c)}><ShieldCheck size={14} /> Obnovi soglasje</button>
                  <button className="btn sm ghost" style={{ marginLeft: "auto", color: "var(--neg)" }} onClick={() => setRevokeFor(c)}><Unlink size={14} /> Prekliči</button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="card card-pad">
        <div className="row between">
          <div>
            <div style={{ fontWeight: 500 }}>Simuliraj izpad banke</div>
            <div className="small muted">Za preizkus: banka ne odgovori, aplikacija 3× poskusi znova z naraščajočim zamikom in napako zapiše v dnevnik.</div>
          </div>
          <Switch
            label="Simuliraj izpad banke"
            checked={state.settings.simulateOutage}
            onChange={(v) => {
              update((d) => {
                d.settings.simulateOutage = v;
              });
              notify(v ? "Izpad banke je vklopljen. Naslednja sinhronizacija ne bo uspela." : "Banka spet deluje.", "info");
            }}
          />
        </div>
      </section>

      {state.connections.length > 0 && (
        <section className="card card-pad">
          <div className="row between wrap">
            <div>
              <div style={{ fontWeight: 500 }}>Simuliraj potek soglasja</div>
              <div className="small muted">Za preizkus: soglasje izbrane banke poteče včeraj. Sinhronizacija nato pokaže opozorilo in ponudi obnovo.</div>
            </div>
            <div className="row wrap">
              {state.connections.map((c) => (
                <button key={c.id} className="btn sm" onClick={() => {
                  update((d) => {
                    const x = d.connections.find((y) => y.id === c.id)!;
                    x.consentUntil = addDays(today(), -1);
                    x.status = "potekla";
                  });
                  notify(`Soglasje za ${c.bank} je zdaj poteklo.`, "info");
                }}>{c.bank}</button>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h3>Dnevnik sinhronizacij</h3>
          <span className="small muted">Zapisi starejši od 90 dni se samodejno izbrišejo</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Čas</th>
                <th>Banka</th>
                <th>Rezultat</th>
                <th className="right">Novih</th>
                <th className="right desktop-only">Preskočenih</th>
                <th className="desktop-only">Sporočilo</th>
              </tr>
            </thead>
            <tbody>
              {state.syncLog.map((e) => (
                <tr key={e.id}>
                  <td className="num muted small">{dateTime(e.time)}</td>
                  <td>{e.bank}</td>
                  <td>
                    {e.result === "uspeh" && <span className="badge pos">Uspeh</span>}
                    {e.result === "napaka" && <span className="badge neg">Napaka</span>}
                    {e.result === "opozorilo" && <span className="badge warn">Soglasje poteklo</span>}
                    {e.attempts > 1 && <span className="small muted"> · {e.attempts} poskusi</span>}
                  </td>
                  <td className="right num">{e.newCount}</td>
                  <td className="right num desktop-only">{e.skipped}</td>
                  <td className="small muted desktop-only">{e.message ?? "—"}</td>
                </tr>
              ))}
              {state.syncLog.length === 0 && (
                <tr><td colSpan={6} className="muted small">Dnevnik je prazen.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {connectOpen && <ConnectBank onClose={() => setConnectOpen(false)} />}
      {renewFor && (
        <Modal title="Obnovi soglasje" onClose={() => setRenewFor(null)} footer={
          <>
            <button className="btn ghost" onClick={() => setRenewFor(null)}>Prekliči</button>
            <button className="btn primary" onClick={() => {
              update((d) => renewConsent(d, renewFor.id));
              notify(`Soglasje za ${renewFor.bank} je obnovljeno za 180 dni.`);
              setRenewFor(null);
            }}>
              <ShieldCheck size={16} /> Potrdi v mobilni banki
            </button>
          </>
        }>
          <ScaPrompt bank={renewFor.bank} />
        </Modal>
      )}
      {revokeFor && <Revoke conn={revokeFor} onClose={() => setRevokeFor(null)} />}
    </div>
  );
}

function Revoke({ conn, onClose }: { conn: BankConnection; onClose: () => void }) {
  const { state, update, notify } = useStore();
  const [keep, setKeep] = useState(true);
  const accounts = state.accounts.filter((a) => a.connectionId === conn.id);
  const count = state.transactions.filter((t) => accounts.some((a) => a.id === t.accountId)).length;

  return (
    <Modal title={`Prekliči povezavo z ${conn.bank}`} onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Ne</button>
        <button className="btn danger" onClick={() => {
          update((d) => revokeConnection(d, conn.id, keep));
          notify(keep ? "Povezava je preklicana, žetoni izbrisani. Transakcije so ohranjene." : "Povezava, računi in transakcije so izbrisani.", "info");
          onClose();
        }}>
          <Unlink size={16} /> Prekliči povezavo
        </button>
      </>
    }>
      <div className="stack">
        <p className="small" style={{ margin: 0 }}>
          Dostopni žetoni in ID soglasja bodo izbrisani iz baze. Samodejni uvoz se ustavi.
        </p>
        <div className="field">
          <span className="label">Kaj naj se zgodi z {count} že uvoženimi transakcijami?</span>
          <button type="button" className="choice" aria-pressed={keep} onClick={() => setKeep(true)}>
            <CheckCircle2 size={18} />
            <span className="grow"><strong>Obdrži jih</strong><span className="small muted" style={{ display: "block" }}>Računi postanejo ročni.</span></span>
          </button>
          <button type="button" className="choice" aria-pressed={!keep} onClick={() => setKeep(false)}>
            <XCircle size={18} />
            <span className="grow"><strong>Izbriši račune in transakcije</strong><span className="small muted" style={{ display: "block" }}>{accounts.map((a) => a.name).join(", ")}</span></span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

const BANKS: { name: BankName; note: string }[] = [
  { name: "OTP banka", note: "PSD2 · prek ponudnika dostopa" },
  { name: "NLB", note: "PSD2 · prek ponudnika dostopa" },
  { name: "Delavska hranilnica", note: "PSD2 · prek ponudnika dostopa" },
  { name: "Intesa Sanpaolo", note: "PSD2 · prek ponudnika dostopa" },
];

function ConnectBank({ onClose }: { onClose: () => void }) {
  const { update, notify } = useStore();
  const { go } = useUI();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [bank, setBank] = useState<BankName>("OTP banka");
  const [redirecting, setRedirecting] = useState(false);
  const [pick, setPick] = useState(true);
  const accountName = `${bank} – osebni račun`;
  const iban = bank === "NLB" ? "SI56 0201 0012 3456 789" : bank === "OTP banka" ? "SI56 0400 1000 7654 321" : "SI56 6100 0000 1111 222";

  function redirect() {
    setRedirecting(true);
    setTimeout(() => {
      setRedirecting(false);
      setStep(2);
    }, 1100);
  }

  function finish() {
    if (!pick) return onClose();
    update((d) => {
      const { accountId } = connectBank(d, bank, accountName, iban, initialImportFeed);
      // Uvoz zadnjih 90 dni: transakcije gredo takoj v »Za pregled«.
      const feed = d.bankFeed.filter((f) => f.bankAccountKey === accountId);
      for (const f of feed) {
        d.transactions.push({
          id: `t-${f.bankTxId}`,
          accountId,
          date: f.date,
          amount: f.amount,
          payee: f.payee,
          memo: f.memo,
          splits: [{ categoryId: null, amount: f.amount }],
          status: "nova",
          source: "banka",
          externalId: f.bankTxId,
        });
      }
      d.bankFeed = d.bankFeed.filter((f) => f.bankAccountKey !== accountId);
      reapplyRules(d);
    });
    notify(`${bank} je povezana. Soglasje velja 180 dni.`);
    setStep(4);
  }

  return (
    <Modal title="Poveži banko" onClose={onClose} footer={
      step === 1 ? (
        <>
          <button className="btn ghost" onClick={onClose}>Prekliči</button>
          <button className="btn primary" onClick={redirect} disabled={redirecting}>
            {redirecting ? <RefreshCw size={16} className="spin" /> : <ExternalLink size={16} />} {redirecting ? "Preusmerjam na banko …" : "Nadaljuj na banko"}
          </button>
        </>
      ) : step === 2 ? (
        <>
          <button className="btn ghost" onClick={() => setStep(1)}>Nazaj</button>
          <button className="btn primary" onClick={() => setStep(3)}><ShieldCheck size={16} /> Potrdi v mobilni banki</button>
        </>
      ) : step === 3 ? (
        <button className="btn primary" onClick={finish}>Uvozi izbrane račune</button>
      ) : (
        <>
          <button className="btn ghost" onClick={onClose}>Zapri</button>
          <button className="btn primary" onClick={() => { onClose(); go("za-pregled"); }}>Preglej uvožene</button>
        </>
      )
    }>
      <div className="small muted" style={{ marginBottom: 14 }}>Korak {step} od 4</div>
      {step === 1 && (
        <div className="stack" style={{ gap: 8 }}>
          {BANKS.map((b) => (
            <button key={b.name} className="choice" aria-pressed={bank === b.name} onClick={() => setBank(b.name)}>
              <BankBadge bank={b.name} />
              <span className="grow"><strong>{b.name}</strong><span className="small muted" style={{ display: "block" }}>{b.note}</span></span>
            </button>
          ))}
          <p className="small muted" style={{ margin: "6px 0 0" }}>
            Preusmerjen boš na varno stran banke. V prototipu je stran banke simulirana (peskovnik ponudnika).
          </p>
        </div>
      )}
      {step === 2 && <ScaPrompt bank={bank} />}
      {step === 3 && (
        <div className="stack">
          <p className="small" style={{ margin: 0 }}>Banka je vrnila seznam računov. Izberi, katere želiš uvoziti:</p>
          <label className="choice" style={{ cursor: "pointer" }}>
            <input type="checkbox" className="checkbox" checked={pick} onChange={(e) => setPick(e.target.checked)} />
            <span className="grow"><strong>{accountName}</strong><span className="small muted mono" style={{ display: "block" }}>{iban}</span></span>
            <span className="badge">EUR</span>
          </label>
          <p className="small muted" style={{ margin: 0 }}>Uvozijo se transakcije zadnjih 90 dni. Nove se bodo odslej uvažale vsaj enkrat dnevno.</p>
        </div>
      )}
      {step === 4 && (
        <div className="stack">
          <div className="banner pos">
            <CheckCircle2 size={20} />
            <div className="small"><strong>{bank} je povezana.</strong> Uvoženih 9 transakcij zadnjih 90 dni čaka v seznamu »Za pregled«. Soglasje velja 180 dni.</div>
          </div>
        </div>
      )}
    </Modal>
  );
}
