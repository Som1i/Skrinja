"use client";

import { AlertTriangle, CalendarClock, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { addDays, date, money, parseAmount, today, uid } from "@/lib/format";
import { forecastBalance, type Forecast } from "@/lib/recurring";
import { useStore } from "@/lib/store";
import { Switch } from "../ui";

interface Extra {
  id: string;
  date: string;
  amount: number;
  payee: string;
}

const HORIZONS = [14, 30, 60, 90];

export default function ForecastView() {
  const { state } = useStore();
  const [days, setDays] = useState(30);
  const [variable, setVariable] = useState(true);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [form, setForm] = useState({ payee: "Popravilo avta", amount: "900", date: addDays(today(), 12) });

  const f = useMemo(() => forecastBalance(state, days, { includeVariable: variable, extra: extras }), [state, days, variable, extras]);
  const end = f.points[f.points.length - 1].balance;
  const amountCents = parseAmount(form.amount);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <p className="lede">
        Napoved stanja tekočih računov in gotovine ({f.accounts.join(", ")}). Upošteva zaznana ponavljajoča plačila in prejemke
        (stran Naročnine), po želji še povprečno sprotno porabo zadnjih 60 dni.
      </p>

      <div className="card card-pad row wrap between" style={{ gap: 12 }}>
        <div className="seg" role="group" aria-label="Obdobje napovedi">
          {HORIZONS.map((h) => (
            <button key={h} aria-pressed={days === h} onClick={() => setDays(h)}>{h} dni</button>
          ))}
        </div>
        <label className="row small" style={{ gap: 10 }}>
          <Switch checked={variable} onChange={setVariable} label="Upoštevaj sprotno porabo" />
          Upoštevaj sprotno porabo ({money(-Math.round(forecastBalance(state, 1, { includeVariable: true }).dailyVariable))} na dan)
        </label>
      </div>

      {f.firstNegative ? (
        <div className="banner neg" role="alert">
          <AlertTriangle size={18} />
          <div className="small grow">
            <strong>Stanje bi {date(f.firstNegative)} padlo pod nič.</strong> Najnižje bo {date(f.min.date)}: {money(f.min.balance)}.
            Zmanjšaj porabo ali premakni denar z varčevalnega računa.
          </div>
        </div>
      ) : (
        <div className="banner pos">
          <CheckCircle2 size={18} />
          <div className="small grow">
            Denarja ne bo zmanjkalo. Najnižje stanje bo {date(f.min.date)}: {money(f.min.balance)}.
          </div>
        </div>
      )}

      <div className="grid grid-3">
        <div className="card stat"><span className="card-title">Danes</span><div className="value num">{money(f.start)}</div></div>
        <div className="card stat"><span className="card-title">Čez {days} dni</span><div className={`value num ${end < 0 ? "neg" : ""}`}>{money(end)}</div></div>
        <div className="card stat"><span className="card-title">Najnižje</span><div className={`value num ${f.min.balance < 0 ? "neg" : ""}`}>{money(f.min.balance)}</div><div className="small muted">{date(f.min.date)}</div></div>
      </div>

      <section className="card card-pad">
        <ForecastChart f={f} />
      </section>

      <div className="grid grid-2">
        <section className="card">
          <div className="card-head"><h3>Pričakovana plačila in prejemki</h3><CalendarClock size={17} className="muted" /></div>
          <div className="list">
            {f.events.length === 0 && <p className="small muted card-pad" style={{ margin: 0 }}>V tem obdobju ni pričakovanih plačil.</p>}
            {f.events.map((e, i) => (
              <div key={i} className="list-item">
                <span className="num muted small" style={{ width: 86 }}>{date(e.date)}</span>
                <span className="grow ellipsis">{e.payee}{e.kind === "kaj-ce" && <span className="badge warn" style={{ marginLeft: 6 }}>Kaj, če</span>}</span>
                <span className={`num ${e.amount < 0 ? "" : "pos"}`}>{money(e.amount)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card card-pad stack">
          <h3 style={{ margin: 0, fontSize: 15 }}>Kaj, če …</h3>
          <p className="small muted" style={{ margin: 0 }}>Dodaj enkraten strošek in poglej, kako vpliva na stanje. Ne shrani se med transakcije.</p>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              if (!amountCents || !form.payee.trim()) return;
              setExtras((x) => [...x, { id: uid(), date: form.date, amount: -Math.abs(amountCents), payee: form.payee.trim() }]);
            }}
          >
            <div className="field full">
              <label htmlFor="kc-p">Opis</label>
              <input id="kc-p" className="input" value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="kc-a">Znesek (€)</label>
              <input id="kc-a" className="input num" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="kc-d">Datum</label>
              <input id="kc-d" type="date" className="input" min={addDays(today(), 1)} max={addDays(today(), days)} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className="full">
              <button className="btn" type="submit" disabled={!amountCents || !form.payee.trim()}><Plus size={15} /> Dodaj v napoved</button>
            </div>
          </form>
          {extras.map((x) => (
            <div key={x.id} className="row small between">
              <span>{date(x.date)} · {x.payee} · {money(x.amount)}</span>
              <button className="btn ghost icon sm" onClick={() => setExtras((e) => e.filter((y) => y.id !== x.id))} aria-label={`Odstrani ${x.payee}`}><Trash2 size={14} /></button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function ForecastChart({ f }: { f: Forecast }) {
  const W = 760;
  const H = 260;
  const pad = { l: 64, r: 16, t: 16, b: 28 };
  const vals = f.points.map((p) => p.balance);
  const min = Math.min(0, ...vals);
  const max = Math.max(1, ...vals);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (i / (f.points.length - 1)) * iw;
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min)) * ih;
  const line = f.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(" ");
  const negIdx = f.firstNegative ? f.points.findIndex((p) => p.date === f.firstNegative) : -1;
  const ticks = [0, Math.round((f.points.length - 1) / 2), f.points.length - 1];

  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Napoved stanja za ${f.days} dni`}>
      {[0, 0.5, 1].map((k) => {
        const v = min + (max - min) * k;
        return (
          <g key={k}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{Math.round(v / 100)} €</text>
          </g>
        );
      })}
      {min < 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--neg)" strokeDasharray="4 4" />}
      <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth="2.5" strokeLinejoin="round" />
      {f.points.map((p, i) => (
        <rect key={p.date} x={x(i) - iw / f.points.length / 2} y={pad.t} width={iw / f.points.length} height={ih} fill="transparent">
          <title>{`${date(p.date)}: ${money(p.balance)}`}</title>
        </rect>
      ))}
      {negIdx >= 0 && (
        <g>
          <line x1={x(negIdx)} x2={x(negIdx)} y1={pad.t} y2={pad.t + ih} stroke="var(--neg)" strokeWidth="1.5" />
          <circle cx={x(negIdx)} cy={y(f.points[negIdx].balance)} r="5" fill="var(--neg)" />
          <text x={Math.min(x(negIdx) + 8, W - 120)} y={pad.t + 12} fill="var(--neg)" style={{ fill: "var(--neg)" }}>pod nič {date(f.points[negIdx].date)}</text>
        </g>
      )}
      {ticks.map((i) => (
        <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === f.points.length - 1 ? "end" : "middle"}>{date(f.points[i].date)}</text>
      ))}
    </svg>
  );
}
