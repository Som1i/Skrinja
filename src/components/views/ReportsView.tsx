"use client";

import { useMemo, useState } from "react";
import { monthlyFlows, netWorthSeries, spendingByCategory } from "@/lib/budget";
import { addMonths, currentMonth, money, monthLabel, monthShort } from "@/lib/format";
import { useStore } from "@/lib/store";
import { categoryName } from "../ui";

type Period = "1" | "3" | "6" | "12";
type Tab = "kategorije" | "tok" | "neto";

const PERIODS: { id: Period; label: string }[] = [
  { id: "1", label: "Ta mesec" },
  { id: "3", label: "3 meseci" },
  { id: "6", label: "6 mesecev" },
  { id: "12", label: "12 mesecev" },
];

export default function ReportsView() {
  const { state } = useStore();
  const [period, setPeriod] = useState<Period>("3");
  const [tab, setTab] = useState<Tab>("kategorije");
  const to = currentMonth();
  const from = addMonths(to, -(Number(period) - 1));
  const months = useMemo(() => {
    const out: string[] = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
    return out;
  }, [from, to]);

  const spending = Array.from(spendingByCategory(state, from, to).entries())
    .map(([id, v]) => ({ id, name: categoryName(state, id), value: -v }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);
  const totalSpent = spending.reduce((s, x) => s + x.value, 0);
  const flows = monthlyFlows(state, months);
  const net = netWorthSeries(state, months);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="seg" role="group" aria-label="Vrsta poročila">
          <button aria-pressed={tab === "kategorije"} onClick={() => setTab("kategorije")}>Poraba po kategorijah</button>
          <button aria-pressed={tab === "tok"} onClick={() => setTab("tok")}>Prejemki in odhodki</button>
          <button aria-pressed={tab === "neto"} onClick={() => setTab("neto")}>Neto vrednost</button>
        </div>
        <div className="seg" role="group" aria-label="Obdobje">
          {PERIODS.map((p) => (
            <button key={p.id} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Obdobje: {from === to ? monthLabel(to) : `${monthLabel(from)} – ${monthLabel(to)}`}
      </p>

      {tab === "kategorije" && (
        <div className="grid grid-main">
          <section className="card card-pad">
            <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>Poraba po kategorijah</h3>
            {spending.length === 0 ? (
              <p className="muted">V tem obdobju ni porabe.</p>
            ) : (
              <div className="bars">
                {spending.map((s, i) => (
                  <div key={s.id} className="bar-row">
                    <span className="ellipsis">{s.name}</span>
                    <div className="bar-track">
                      <span style={{ width: `${(s.value / spending[0].value) * 100}%`, background: `var(--chart-${(i % 6) + 1})` }} />
                    </div>
                    <span className="num" style={{ fontWeight: 500, minWidth: 90, textAlign: "right" }}>{money(s.value)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card card-pad" style={{ display: "grid", placeItems: "center", gap: 14 }}>
            <Donut items={spending.slice(0, 6).map((s) => s.value).concat(spending.slice(6).reduce((a, b) => a + b.value, 0) || [])} total={totalSpent} />
            <div className="legend" style={{ justifyContent: "center" }}>
              {spending.slice(0, 6).map((s, i) => (
                <span key={s.id}><i style={{ background: `var(--chart-${i + 1})` }} />{s.name} · {totalSpent ? Math.round((s.value / totalSpent) * 100) : 0} %</span>
              ))}
              {spending.length > 6 && <span><i style={{ background: "var(--surface-3)" }} />Ostalo</span>}
            </div>
          </section>
        </div>
      )}

      {tab === "tok" && (
        <section className="card card-pad stack">
          <div className="row between wrap">
            <h3 style={{ margin: 0, fontSize: 15 }}>Prejemki in odhodki po mesecih</h3>
            <div className="legend">
              <span><i style={{ background: "var(--chart-4)" }} />Prejemki</span>
              <span><i style={{ background: "var(--chart-1)" }} />Odhodki</span>
            </div>
          </div>
          <FlowChart data={flows} />
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Mesec</th><th className="right">Prejemki</th><th className="right">Odhodki</th><th className="right">Razlika</th></tr></thead>
              <tbody>
                {flows.map((f) => (
                  <tr key={f.month}>
                    <td>{monthLabel(f.month)}</td>
                    <td className="right num pos">{money(f.income)}</td>
                    <td className="right num">{money(f.spending)}</td>
                    <td className={`right num ${f.income - f.spending < 0 ? "neg" : "pos"}`} style={{ fontWeight: 500 }}>{money(f.income - f.spending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "neto" && (
        <section className="card card-pad stack">
          <div className="row between wrap">
            <h3 style={{ margin: 0, fontSize: 15 }}>Neto vrednost (vsota vseh računov ob koncu meseca)</h3>
            <strong className="num" style={{ fontSize: 20 }}>{money(net[net.length - 1]?.value ?? 0)}</strong>
          </div>
          <LineChart data={net} />
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Mesec</th><th className="right">Neto vrednost</th><th className="right">Sprememba</th></tr></thead>
              <tbody>
                {net.map((n, i) => {
                  const diff = i ? n.value - net[i - 1].value : 0;
                  return (
                    <tr key={n.month}>
                      <td>{monthLabel(n.month)}</td>
                      <td className="right num" style={{ fontWeight: 500 }}>{money(n.value)}</td>
                      <td className={`right num ${diff < 0 ? "neg" : diff > 0 ? "pos" : "muted"}`}>{i ? money(diff) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Donut({ items, total }: { items: number[]; total: number }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width="210" height="210" viewBox="0 0 210 210" role="img" aria-label={`Skupna poraba ${money(total)}`}>
      <circle cx="105" cy="105" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="26" />
      {total > 0 &&
        items.map((v, i) => {
          const len = (v / total) * c;
          const el = (
            <circle
              key={i}
              cx="105"
              cy="105"
              r={r}
              fill="none"
              stroke={i < 6 ? `var(--chart-${i + 1})` : "var(--border-strong)"}
              strokeWidth="26"
              strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 105 105)"
            />
          );
          offset += len;
          return el;
        })}
      <text x="105" y="98" textAnchor="middle" fill="var(--muted)" fontSize="12">Skupaj</text>
      <text x="105" y="120" textAnchor="middle" fill="var(--text)" fontSize="17" fontWeight="700">{money(total)}</text>
    </svg>
  );
}

function niceMax(v: number) {
  if (v <= 0) return 10000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p) * p;
}

function FlowChart({ data }: { data: { month: string; income: number; spending: number }[] }) {
  const W = 720;
  const H = 260;
  const pad = { l: 64, r: 12, t: 12, b: 28 };
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.income, d.spending))));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const gw = iw / data.length;
  const bw = Math.min(28, gw / 3);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Graf prejemkov in odhodkov po mesecih">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--border)" />
          <text x={pad.l - 8} y={y(max * f) + 4} textAnchor="end">{Math.round((max * f) / 100)} €</text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = pad.l + gw * i + gw / 2;
        return (
          <g key={d.month}>
            <rect x={cx - bw - 2} y={y(d.income)} width={bw} height={Math.max(0, pad.t + ih - y(d.income))} rx="5" fill="var(--chart-4)">
              <title>{`${monthLabel(d.month)} · prejemki ${money(d.income)}`}</title>
            </rect>
            <rect x={cx + 2} y={y(d.spending)} width={bw} height={Math.max(0, pad.t + ih - y(d.spending))} rx="5" fill="var(--chart-1)">
              <title>{`${monthLabel(d.month)} · odhodki ${money(d.spending)}`}</title>
            </rect>
            <text x={cx} y={H - 8} textAnchor="middle">{monthShort(d.month)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function LineChart({ data }: { data: { month: string; value: number }[] }) {
  const W = 720;
  const H = 240;
  const pad = { l: 64, r: 16, t: 16, b: 28 };
  const vals = data.map((d) => d.value);
  const min = Math.min(0, ...vals);
  const max = niceMax(Math.max(...vals));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)},${y(min)} L${x(0)},${y(min)} Z`;
  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Graf neto vrednosti">
      <defs>
        <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--chart-1)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--chart-1)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((f) => {
        const v = min + (max - min) * f;
        return (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{Math.round(v / 100)} €</text>
          </g>
        );
      })}
      <path d={area} fill="url(#nw)" />
      <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={d.month}>
          <circle cx={x(i)} cy={y(d.value)} r="5" fill="var(--surface)" stroke="var(--chart-1)" strokeWidth="2.5">
            <title>{`${monthLabel(d.month)}: ${money(d.value)}`}</title>
          </circle>
          <text x={x(i)} y={H - 8} textAnchor="middle">{monthShort(d.month)}</text>
        </g>
      ))}
    </svg>
  );
}
