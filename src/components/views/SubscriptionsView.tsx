"use client";

import { AlertTriangle, Check, ListChecks, Repeat, RotateCcw, X } from "lucide-react";
import { date, money, plural } from "@/lib/format";
import { FREQ_LABEL, detectSubscriptions, type Recurring } from "@/lib/recurring";
import { useStore } from "@/lib/store";
import { useUI } from "../App";
import { Empty, categoryName } from "../ui";

const STATUS = { zaznana: "Zaznana", potrjena: "Potrjena", zavrnjena: "Ni naročnina" } as const;

export default function SubscriptionsView() {
  const { state, update } = useStore();
  const { showTransactions } = useUI();
  const all = detectSubscriptions(state);
  const active = all.filter((s) => s.status !== "zavrnjena");
  const rejected = all.filter((s) => s.status === "zavrnjena");
  const annual = active.reduce((s, r) => s + r.annualCost, 0);
  const increases = active.filter((s) => s.increase);

  const decide = (key: string, v: "potrjena" | "zavrnjena" | null) =>
    update((d) => {
      if (v) d.subscriptionDecisions[key] = v;
      else delete d.subscriptionDecisions[key];
    });

  return (
    <div className="stack" style={{ gap: 18 }}>
      <p className="lede">
        Skrinja med potrjenimi transakcijami poišče plačila z istim prejemnikom, podobnim zneskom in rednim razmikom.
        Potrdi prave naročnine, ostale zavrni.
      </p>

      <div className="grid grid-3">
        <div className="card stat">
          <span className="card-title">Na leto</span>
          <div className="value num">{money(annual)}</div>
          <div className="small muted">{active.length} {plural(active.length, "ponavljajoče plačilo", "ponavljajoči plačili", "ponavljajoča plačila", "ponavljajočih plačil")}</div>
        </div>
        <div className="card stat">
          <span className="card-title">Na mesec</span>
          <div className="value num">{money(Math.round(annual / 12))}</div>
          <div className="small muted">povprečno</div>
        </div>
        <div className="card stat">
          <span className="card-title">Podražitve</span>
          <div className={`value ${increases.length ? "warn-text" : ""}`}>{increases.length}</div>
          <div className="small muted ellipsis">{increases.length ? increases.map((s) => s.payee).join(", ") : "brez sprememb"}</div>
        </div>
      </div>

      {increases.map((s) => (
        <div key={s.key} className="banner warn" role="alert">
          <AlertTriangle size={18} />
          <div className="small grow">
            <strong>{s.payee}</strong> zdaj stane {money(s.increase!.to)} namesto {money(s.increase!.from)} ({money((s.increase!.to - s.increase!.from) * (s.frequency === "mesecno" ? 12 : s.frequency === "tedensko" ? 52 : 1))} več na leto).
          </div>
        </div>
      ))}

      <section className="card">
        <div className="card-head">
          <h3>Ponavljajoča plačila</h3>
        </div>
        {active.length === 0 ? (
          <Empty icon={<Repeat size={24} />} title="Ni zaznanih naročnin">
            <p className="small">Za zaznavo sta potrebni vsaj dve plačili istemu prejemniku v rednem razmiku.</p>
          </Empty>
        ) : (
          <div className="list">
            {active.map((s) => (
              <Row key={s.key} s={s} onDecide={(v) => decide(s.key, v)} onShow={() => showTransactions(s.txIds, `Plačila: ${s.payee}`)} catLabel={categoryName(state, s.categoryId)} />
            ))}
          </div>
        )}
      </section>

      {rejected.length > 0 && (
        <section className="card">
          <div className="card-head"><h3>Zavrnjeno</h3></div>
          <div className="list">
            {rejected.map((s) => (
              <div key={s.key} className="list-item">
                <span className="grow muted">{s.payee} · {money(Math.abs(s.amount))} {FREQ_LABEL[s.frequency]}</span>
                <button className="btn ghost sm" onClick={() => decide(s.key, null)}><RotateCcw size={14} /> Vrni</button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Row({ s, catLabel, onDecide, onShow }: { s: Recurring; catLabel: string; onDecide: (v: "potrjena" | "zavrnjena" | null) => void; onShow: () => void }) {
  return (
    <div className="list-item" style={{ flexWrap: "wrap" }}>
      <span className="tx-icon">{s.payee.slice(0, 2).toUpperCase()}</span>
      <div className="grow" style={{ minWidth: 180 }}>
        <div className="row" style={{ gap: 8 }}>
          <strong>{s.payee}</strong>
          <span className={`badge ${s.status === "potrjena" ? "pos" : ""}`}>{STATUS[s.status]}</span>
          {s.increase && <span className="badge warn">Podražitev</span>}
        </div>
        <div className="small muted">
          {money(Math.abs(s.amount))} {FREQ_LABEL[s.frequency]} · {catLabel} · naslednje plačilo okoli {date(s.nextDate)}
        </div>
      </div>
      <div style={{ textAlign: "right", minWidth: 110 }}>
        <div className="num" style={{ fontWeight: 500 }}>{money(s.annualCost)}</div>
        <div className="small muted">na leto</div>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn icon sm" onClick={onShow} aria-label={`Pokaži plačila za ${s.payee}`} title="Pokaži plačila"><ListChecks size={15} /></button>
        {s.status !== "potrjena" && <button className="btn sm" onClick={() => onDecide("potrjena")}><Check size={14} /> Potrdi</button>}
        <button className="btn ghost sm" onClick={() => onDecide("zavrnjena")} aria-label={`${s.payee} ni naročnina`}><X size={14} /> Ni naročnina</button>
      </div>
    </div>
  );
}
