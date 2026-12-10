"use client";

import { AlertTriangle, Check, CheckCircle2, Inbox, Loader2, RefreshCw, ShieldCheck, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applySync, renewConsent } from "@/lib/actions";
import { SYNC_STEPS, runSync, type SyncProgress, type SyncResult } from "@/lib/bank";
import { plural } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { State } from "@/lib/types";
import { useUI } from "./App";
import { BankBadge, Modal } from "./ui";

type Phase = "running" | "consent" | "sca" | "done";

export default function SyncModal({ connectionId, onClose }: { connectionId?: string; onClose: () => void }) {
  const { state, update, notify } = useStore();
  const { go } = useUI();
  const stateRef = useRef<State>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [queue] = useState<string[]>(() => (connectionId ? [connectionId] : state.connections.map((c) => c.id)));
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [phase, setPhase] = useState<Phase>("running");
  const [results, setResults] = useState<(SyncResult & { bank: string })[]>([]);
  const [runKey, setRunKey] = useState(0);

  const currentId = queue[index];
  const conn = state.connections.find((c) => c.id === currentId);

  useEffect(() => {
    if (!currentId || phase !== "running") return;
    let alive = true;
    (async () => {
      setFailedAttempts(0);
      setProgress(null);
      const s = stateRef.current;
      const c = s.connections.find((x) => x.id === currentId);
      if (!c) return;
      const r = await runSync(s, currentId, (p) => {
        if (!alive) return;
        setProgress(p);
        if (p.failedAttempt) setFailedAttempts((n) => n + 1);
      });
      if (!alive) return;
      update((d) => applySync(d, r));
      setResults((prev) => [...prev, { ...r, bank: c.bank }]);
      if (r.consentExpired) {
        setPhase("consent");
        return;
      }
      if (index + 1 < queue.length) setIndex((i) => i + 1);
      else setPhase("done");
    })();
    return () => {
      alive = false;
    };
  }, [currentId, phase, runKey, index, queue, update]);

  if (state.connections.length === 0) {
    return (
      <Modal title="Sinhronizacija" onClose={onClose} footer={<button className="btn primary" onClick={() => { onClose(); go("banke"); }}>Poveži banko</button>}>
        <p className="muted">Nimaš še povezane banke. Poveži račun ali uvozi CSV iz spletne banke.</p>
      </Modal>
    );
  }

  const stepIndex = progress ? SYNC_STEPS.findIndex((s) => s.id === progress.step) : -1;
  const totalNew = results.reduce((s, r) => s + r.newTxs.length, 0);
  const totalSkipped = results.reduce((s, r) => s + r.skipped, 0);
  const totalAuto = results.reduce((s, r) => s + r.autoCategorized, 0);
  const failures = results.filter((r) => !r.ok);

  function startSca() {
    setPhase("sca");
  }

  function confirmSca() {
    update((d) => renewConsent(d, currentId));
    notify("Soglasje je obnovljeno za 180 dni.");
    setResults((prev) => prev.filter((r) => r.connectionId !== currentId));
    setPhase("running");
    setRunKey((k) => k + 1);
  }

  function skipConsent() {
    if (index + 1 < queue.length) {
      setIndex((i) => i + 1);
      setPhase("running");
    } else setPhase("done");
  }

  return (
    <Modal
      title={phase === "done" ? "Poročilo sinhronizacije" : "Sinhronizacija z banko"}
      onClose={onClose}
      icon={phase === "done" ? undefined : <RefreshCw size={20} className={phase === "running" ? "spin" : ""} style={{ color: "var(--accent-strong)" }} />}
      footer={
        phase === "done" ? (
          <>
            <button className="btn ghost" onClick={onClose}>Zapri</button>
            {totalNew > 0 && (
              <button className="btn primary" onClick={() => { onClose(); go("za-pregled"); }}>
                <Inbox size={16} /> Preglej {totalNew} {plural(totalNew, "transakcijo", "transakciji", "transakcije", "transakcij")}
              </button>
            )}
          </>
        ) : phase === "consent" ? (
          <>
            <button className="btn ghost" onClick={skipConsent}>Preskoči</button>
            <button className="btn primary" onClick={startSca}>Obnovi soglasje</button>
          </>
        ) : phase === "sca" ? (
          <>
            <button className="btn ghost" onClick={() => setPhase("consent")}>Nazaj</button>
            <button className="btn primary" onClick={confirmSca}>
              <ShieldCheck size={16} /> Potrdi v mobilni banki
            </button>
          </>
        ) : null
      }
    >
      {phase === "running" && conn && (
        <div className="stack">
          <div className="row">
            <BankBadge bank={conn.bank} />
            <div className="grow">
              <div style={{ fontWeight: 500 }}>{conn.bank}</div>
              <div className="small muted">
                Povezava {index + 1} od {queue.length} · prek ponudnika dostopa (PSD2)
              </div>
            </div>
          </div>
          <ol className="steps" aria-live="polite">
            {SYNC_STEPS.map((s, i) => {
              const active = i === stepIndex;
              const done = i < stepIndex;
              const failing = s.id === "pridobivanje" && active && progress?.failedAttempt;
              return (
                <li key={s.id} className={`step ${done ? "done" : active ? (failing ? "fail" : "active") : ""}`}>
                  <span className="dot">{done ? <Check size={14} /> : active ? (failing ? <X size={14} /> : <Loader2 size={14} className="spin" />) : i + 1}</span>
                  <span className="grow">
                    {s.label}
                    {s.id === "pridobivanje" && active && progress?.attempt && (
                      <span className="small" style={{ display: "block", opacity: 0.85 }}>
                        Poskus {progress.attempt} od 3{failedAttempts > 0 ? ` · banka ne odgovori, ponovni poskus z zamikom …` : ""}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {phase === "consent" && conn && (
        <div className="stack">
          <div className="banner warn">
            <AlertTriangle size={20} />
            <div>
              <strong>Soglasje za {conn.bank} je poteklo.</strong>
              <div className="small">Brez veljavnega soglasja banka ne dovoli branja transakcij. Obnoviš ga v 2 korakih.</div>
            </div>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Prijava in potrditev potekata na strani banke. Skrinja nikoli ne vidi tvojih bančnih poverilnic.
          </p>
        </div>
      )}

      {phase === "sca" && conn && <ScaPrompt bank={conn.bank} />}

      {phase === "done" && (
        <div className="stack">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div className="card stat" style={{ padding: 14 }}>
              <div className="small muted">Novih</div>
              <div className="value">{totalNew}</div>
            </div>
            <div className="card stat" style={{ padding: 14 }}>
              <div className="small muted">Preskočenih</div>
              <div className="value">{totalSkipped}</div>
            </div>
            <div className="card stat" style={{ padding: 14 }}>
              <div className="small muted">Razvrščenih s pravili</div>
              <div className="value">{totalAuto}</div>
            </div>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {results.map((r, i) => (
              <div key={i} className={`banner ${r.ok ? "pos" : r.consentExpired ? "warn" : "neg"}`}>
                {r.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                <div className="small">
                  <strong>{r.bank}:</strong>{" "}
                  {r.ok
                    ? `${r.newTxs.length} ${plural(r.newTxs.length, "nova", "novi", "nove", "novih")}, ${r.skipped} že ${plural(r.skipped, "uvožena preskočena", "uvoženi preskočeni", "uvožene preskočene", "uvoženih preskočenih")}${r.attempts > 1 ? `, uspelo v ${r.attempts}. poskusu` : ""}.`
                    : r.message}
                </div>
              </div>
            ))}
          </div>
          {failures.some((f) => !f.consentExpired) && (
            <p className="small muted" style={{ margin: 0 }}>
              Napaka je zapisana v dnevnik sinhronizacij. Podatki niso bili spremenjeni; uvoziš lahko tudi CSV iz spletne banke.
            </p>
          )}
          {totalNew > 0 && (
            <p className="small muted" style={{ margin: 0 }}>
              Nove transakcije so v seznamu »Za pregled«. Ko jih potrdiš, se proračun osveži.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

export function ScaPrompt({ bank }: { bank: string }) {
  return (
    <div className="bank-sim">
      <div className="bank-sim-head">
        <BankBadge bank={bank} />
        <div className="grow">
          <div style={{ fontWeight: 500 }}>{bank} · močna overitev (SCA)</div>
          <div className="small muted">Simulacija strani banke (peskovnik ponudnika)</div>
        </div>
      </div>
      <div className="row" style={{ alignItems: "flex-start", gap: 14 }}>
        <div className="tx-icon" style={{ width: 46, height: 46 }}>
          <Smartphone size={22} />
        </div>
        <div className="small">
          V mobilni banki je prikazana zahteva: <strong>»Skrinja želi 180 dni brati stanje in promet tvojih računov.«</strong>
          <div className="muted" style={{ marginTop: 6 }}>
            Dovoljenje velja le za branje. Plačil ni mogoče izvajati. Soglasje lahko kadarkoli prekličeš.
          </div>
        </div>
      </div>
    </div>
  );
}
