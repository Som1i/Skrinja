"use client";

import { AlertTriangle, ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpRight, Bot, Plus, RefreshCw, Repeat, ScanLine, X } from "lucide-react";
import { useState } from "react";
import { consentDaysLeft } from "@/lib/bank";
import { monthlySummary } from "@/lib/ai/summary";
import { accountBalance, computeMonth, goalInfo, monthlyFlows, spendingByCategory, totalBalance } from "@/lib/budget";
import { addMonths, currentMonth, date, dayWord, money, monthLabel, monthOf, monthShort, plural, today } from "@/lib/format";
import { useStore } from "@/lib/store";
import { INCOME } from "@/lib/types";
import { useUI } from "../App";
import { Figure, categoryName } from "../ui";

const GUIDE_KEY = "skrinja:guide-hidden";
const STACK = ["var(--stack-1)", "var(--stack-2)", "var(--stack-3)", "var(--stack-4)"];
const GAUGE = ["var(--chart-2)", "var(--chart-4)", "var(--chart-3)", "var(--chart-5)"];

/** Točka na polkrogu: t = 0 levo, t = 1 desno. */
function pt(t: number, r: number) {
  const a = Math.PI * (1 - t);
  return [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
}
function arc(t0: number, t1: number, r: number) {
  const [x0, y0] = pt(t0, r);
  const [x1, y1] = pt(t1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function sector(t0: number, t1: number, r0: number, r1: number) {
  const [a, b] = pt(t0, r1);
  const [c, d] = pt(t1, r1);
  const [e, f] = pt(t1, r0);
  const [g, h] = pt(t0, r0);
  return `M${a} ${b} A${r1} ${r1} 0 0 1 ${c} ${d} L${e} ${f} A${r0} ${r0} 0 0 0 ${g} ${h} Z`;
}

function Delta({ cur, prev, invert }: { cur: number; prev: number; invert?: boolean }) {
  if (!prev) return null;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  const good = invert ? pct <= 0 : pct >= 0;
  return (
    <span className="delta" title="glede na prejšnji mesec">
      {pct >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
      <span className={good ? "" : "neg"}>{Math.abs(pct)} %</span>
    </span>
  );
}

export default function DashboardView() {
  const { state } = useStore();
  const { go, openTx, openSync, openScan } = useUI();
  const month = currentMonth();
  const prevMonth = addMonths(month, -1);
  const summary = state.settings.monthlySummary && state.settings.aiEnabled ? monthlySummary(state, prevMonth) : null;
  const b = computeMonth(state, month);
  const bPrev = computeMonth(state, prevMonth);
  const expiring = state.connections.filter((c) => consentDaysLeft(c) <= 7);
  const spent = spendingByCategory(state, month, month);
  const spentTotal = -Array.from(spent.values()).reduce((s, v) => s + v, 0);
  const spentPrev = -Array.from(spendingByCategory(state, prevMonth, prevMonth).values()).reduce((s, v) => s + v, 0);
  const ranked = Array.from(spent.entries()).sort((x, y) => x[1] - y[1]);
  const overspent = state.categories.filter((c) => (b.categories[c.id]?.available ?? 0) < 0);
  const goal = state.categories.find((c) => c.goal && !c.hidden);
  const savings = state.accounts.filter((a) => a.type === "prihranki");
  const savingsTotal = savings.reduce((s, a) => s + accountBalance(state, a.id), 0);
  const accounts = state.accounts.map((a) => ({ a, bal: accountBalance(state, a.id) })).sort((x, y) => y.bal - x.bal);
  const mainAcc = accounts.find((x) => x.a.type !== "prihranki") ?? accounts[0];
  const mainConn = mainAcc && state.connections.find((c) => c.id === mainAcc.a.connectionId);

  // Top poraba: tri največje kategorije in »ostalo«.
  const gaugeParts = ranked.slice(0, 3).map(([id, v]) => ({ name: categoryName(state, id), v: -v }));
  const rest = ranked.slice(3).reduce((s, [, v]) => s - v, 0);
  if (rest > 0) gaugeParts.push({ name: "Ostalo", v: rest });
  const gaugeSum = gaugeParts.reduce((s, p) => s + p.v, 0) || 1;

  // Dnevna poraba v mesecu za drobne stolpce v ledeni kartici.
  const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const todayDay = Number(today().slice(8, 10));
  const daily = Array.from({ length: days }, () => 0);
  for (const t of state.transactions) {
    if (t.transferId || monthOf(t.date) !== month || t.amount >= 0) continue;
    daily[Number(t.date.slice(8, 10)) - 1] -= t.amount;
  }
  const dailyMax = Math.max(1, ...daily);

  // Proračun po skupinah za zadnjih 6 mesecev.
  const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
  const groups = state.groups.slice(0, 4);
  const groupOf = new Map(state.categories.map((c) => [c.id, Math.min(3, Math.max(0, groups.findIndex((g) => g.id === c.groupId)))]));
  const perMonth = months.map((mm) => {
    const parts = [0, 0, 0, 0];
    for (const t of state.transactions) {
      if (t.transferId || monthOf(t.date) !== mm) continue;
      for (const sp of t.splits) {
        if (sp.categoryId === INCOME || sp.amount >= 0 || !sp.categoryId) continue;
        parts[groupOf.get(sp.categoryId) ?? 3] -= sp.amount;
      }
    }
    return { month: mm, parts, total: parts.reduce((s, v) => s + v, 0) };
  });
  const flows = monthlyFlows(state, months);
  const chartMax = Math.max(100000, ...perMonth.map((p) => p.total));
  const axisTop = Math.ceil(chartMax / 100000) * 100000;

  const [txKind, setTxKind] = useState<"vse" | "prejemki" | "odhodki">("vse");
  const recent = [...state.transactions]
    .filter((t) => t.status === "potrjena" && (txKind === "vse" || (txKind === "prejemki" ? t.amount > 0 : t.amount < 0)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 6);

  const [guideHidden, setGuideHidden] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  function hideGuide() {
    setGuideHidden(true);
    try {
      localStorage.setItem(GUIDE_KEY, "1");
    } catch {}
  }

  const heroClass = b.readyToAssign < 0 ? "negative" : "";
  const goalRow = goal ? b.categories[goal.id] : null;
  const goalInf = goal && goalRow ? goalInfo(goal, goalRow, month) : null;

  return (
    <div className="stack" style={{ gap: 12 }}>
      {expiring.map((c) => {
        const d = consentDaysLeft(c);
        return (
          <div key={c.id} className="banner warn" role="alert">
            <AlertTriangle size={18} />
            <div className="grow small">
              <strong>Soglasje za {c.bank} {d < 0 ? "je poteklo" : `poteče čez ${d} ${dayWord(d)}`}</strong> ({date(c.consentUntil)}).
              Obnovi ga, da se transakcije še naprej uvažajo samodejno.
            </div>
            <button className="btn sm" onClick={() => go("banke")}>Obnovi</button>
          </div>
        );
      })}

      <div className="dash">
        {/* Levi stolpec */}
        <div className="col-stack">
          <section className="card tile">
            <div className="tile-head">
              <h3>Prejemki</h3>
              <Delta cur={b.income} prev={bPrev.income} />
            </div>
            <Figure cents={b.income} className="tile-figure" />
          </section>
          <section className="card tile">
            <div className="tile-head">
              <h3>Odhodki</h3>
              <Delta cur={spentTotal} prev={spentPrev} invert />
            </div>
            <Figure cents={spentTotal} className="tile-figure" />
          </section>
          <section className="card tile" aria-labelledby="top-title">
            <div className="tile-head">
              <h3 id="top-title">Največ porabe</h3>
              <button className="round-btn" onClick={() => go("porocila")} aria-label="Odpri poročila"><ArrowUpRight /></button>
            </div>
            {gaugeParts.length === 0 ? (
              <p className="muted small">Ta mesec še ni porabe.</p>
            ) : (
              <>
                <div className="gauge">
                  <svg viewBox="0 0 200 108" role="img" aria-label={gaugeParts.map((p) => `${p.name} ${Math.round((p.v / gaugeSum) * 100)} %`).join(", ")}>
                    {(() => {
                      let t = 0;
                      const gap = 0.02;
                      return gaugeParts.map((p, i) => {
                        const t0 = t;
                        const t1 = t + (p.v / gaugeSum) * (1 - gap * (gaugeParts.length - 1));
                        t = t1 + gap;
                        return (
                          <g key={p.name}>
                            {i === 0 && <path d={sector(t0, t1, 46, 74)} fill="var(--surface-3)" />}
                            <path d={arc(t0, t1, 86)} fill="none" stroke={GAUGE[i % GAUGE.length]} strokeWidth="5" strokeLinecap="round" />
                          </g>
                        );
                      });
                    })()}
                  </svg>
                  <div className="gauge-val"><Figure cents={spentTotal} /></div>
                </div>
                <div className="legend-list">
                  {gaugeParts.map((p, i) => (
                    <div key={p.name}>
                      <i style={{ background: GAUGE[i % GAUGE.length] }} />
                      <span className="ellipsis">{p.name}</span>
                      <span className="pct num">{Math.round((p.v / gaugeSum) * 100)} %</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
          <section className="card tile">
            <div className="tile-head">
              <h3>Hitra dejanja</h3>
            </div>
            <div className="quick">
              <button onClick={() => openTx()}><Plus /> Nova</button>
              <button onClick={openScan}><ScanLine /> Skeniraj</button>
              <button onClick={() => openSync()}><RefreshCw /> Banke</button>
              <button onClick={() => openTx(null, { payee: "", splits: [], transferId: "novo" })}><ArrowLeftRight /> Prenos</button>
            </div>
          </section>
        </div>

        {/* Srednji stolpec */}
        <div className="col-stack">
          <section className={`hero ${heroClass}`} aria-labelledby="hero-title">
            <div className="tile-head">
              <span id="hero-title" className="label">Še za razporeditev · {monthLabel(month)}</span>
              <button className="round-btn" onClick={() => go("proracun")} aria-label="Razporedi denar v proračunu"><ArrowUpRight /></button>
            </div>
            <div className="big"><Figure cents={b.readyToAssign} /></div>
            <div className="row between" style={{ alignItems: "flex-end" }}>
              <div className="stack" style={{ gap: 8 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="delta num">prejemki {money(b.income)}</span>
                  <span className="delta num">dodeljeno {money(b.assignedTotal)}</span>
                </div>
                <span className="sub">
                  {b.readyToAssign > 0
                    ? "Ta denar še nima naloge. Razporedi ga po kategorijah."
                    : b.readyToAssign === 0
                      ? "Vsak evro ima svojo nalogo."
                      : "Razporedil si več, kot imaš. Odvzemi denar nekaterim kategorijam."}
                </span>
              </div>
              <div className="spark desktop-only" role="img" aria-label="Dnevna poraba ta mesec">
                {daily.map((v, i) => (
                  <span key={i} className={i + 1 > todayDay ? "future" : ""} style={{ height: `${Math.max(4, (v / dailyMax) * 44)}px` }} />
                ))}
              </div>
            </div>
          </section>

          <div className="pair">
            {goal && goalRow && goalInf ? (
              <section className="card tile goal-tile">
                <span className="goal-fill" style={{ width: `${goalInf.progress}%` }} aria-hidden="true" />
                <div className="tile-head">
                  <h3 className="ellipsis">{goal.name}</h3>
                  <button className="round-btn" onClick={() => go("proracun")} aria-label="Cilji v proračunu"><ArrowUpRight /></button>
                </div>
                <div className="tile-figure">
                  <Figure cents={Math.max(0, goalRow.available)} />
                  <span className="muted" style={{ fontSize: 13 }}> / {money(goal.goal!.amount)}</span>
                </div>
              </section>
            ) : (
              <section className="card tile">
                <div className="tile-head"><h3>Cilj</h3></div>
                <span className="meta">Cilj nastaviš pri kategoriji v proračunu.</span>
              </section>
            )}
            <section className="card tile">
              <div className="tile-head">
                <h3>{savings.length ? "Prihranki" : "Skupno stanje"}</h3>
                <button className="round-btn" onClick={() => go("racuni")} aria-label="Odpri račune"><ArrowUpRight /></button>
              </div>
              <Figure cents={savings.length ? savingsTotal : totalBalance(state)} className="tile-figure" />
            </section>
          </div>

          <section className="card tile" aria-labelledby="budget-title">
            <div className="tile-head">
              <h3 id="budget-title">Proračun</h3>
              <div className="row" style={{ gap: 8 }}>
                <span className="meta">zadnjih 6 mesecev</span>
                <button className="round-btn" onClick={() => go("porocila")} aria-label="Odpri poročila"><ArrowUpRight /></button>
              </div>
            </div>
            <div className="stack-chart">
              <div className="axis">
                <span>{axisTop / 100000}k</span>
                <span>{(axisTop / 200000).toLocaleString("sl-SI")}k</span>
                <span>0</span>
              </div>
              <div className="cols">
                {perMonth.map((p, i) => (
                  <div
                    key={p.month}
                    className={`col${p.month === month ? " current" : ""}`}
                    title={`${monthLabel(p.month)}: poraba ${money(p.total)}, prejemki ${money(flows[i].income)}`}
                  >
                    <div className="bar">
                      {p.parts.map((v, gi) =>
                        v > 0 ? <span key={gi} style={{ height: `${Math.max(4, (v / axisTop) * 180)}px`, background: STACK[gi] }} /> : null,
                      )}
                    </div>
                    <span className="lbl">{monthShort(p.month).split(" ")[0]}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="chart-legend">
              {groups.map((g, i) => (
                <span key={g.id}><i style={{ background: STACK[i] }} />{i === 3 && state.groups.length > 4 ? "Ostalo" : g.name}</span>
              ))}
            </div>
          </section>
        </div>

        {/* Desni stolpec */}
        <div className="col-stack">
          <section className="card tile" aria-labelledby="tx-title">
            <div className="tile-head">
              <h3 id="tx-title">Zadnje transakcije</h3>
              <button className="round-btn" onClick={() => go("transakcije")} aria-label="Vse transakcije"><ArrowUpRight /></button>
            </div>
            <div className="pills" role="group" aria-label="Vrsta transakcij" style={{ alignSelf: "flex-start", marginTop: 8 }}>
              {(["vse", "prejemki", "odhodki"] as const).map((k) => (
                <button key={k} aria-pressed={txKind === k} onClick={() => setTxKind(k)}>
                  {k === "vse" ? "Vse" : k === "prejemki" ? "Prejemki" : "Odhodki"}
                </button>
              ))}
            </div>
            <div className="tx-list">
              {recent.length === 0 && <p className="muted small">Ni transakcij.</p>}
              {recent.map((t) => {
                const income = t.splits.some((s) => s.categoryId === INCOME);
                return (
                  <button key={t.id} className="tx-row" onClick={() => openTx(t)}>
                    <span className={`tx-icon ${t.amount > 0 ? "in" : ""}`}>{t.payee.slice(0, 2).toUpperCase()}</span>
                    <span className="grow">
                      <span className="name ellipsis">{t.payee}</span>
                      <span className="sub ellipsis">
                        {date(t.date)} · {t.transferId ? "Prenos" : income ? "Prejemki" : t.splits.length > 1 ? "Razdeljeno" : categoryName(state, t.splits[0]?.categoryId ?? null)}
                      </span>
                    </span>
                    <span className={`num small amt ${t.amount > 0 ? "pos" : ""}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {mainAcc && (
            <section className="bank-card" aria-label={`Račun ${mainAcc.a.name}`}>
              <div className="row between">
                <span className="bc-bank">{mainConn?.bank ?? mainAcc.a.name}</span>
                <button className="round-btn" onClick={() => go("racuni")} aria-label="Odpri račune"><ArrowUpRight /></button>
              </div>
              <div>
                <Figure cents={mainAcc.bal} />
                <div className="row" style={{ gap: 6, marginTop: 12 }}>
                  {mainAcc.a.iban && <span className="tag num">•{mainAcc.a.iban.replace(/\s/g, "").slice(-4)}</span>}
                  <span className="tag">{mainAcc.a.name}</span>
                  <span className="tag">{state.accounts.length} {plural(state.accounts.length, "račun", "računa", "računi", "računov")}</span>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {overspent.length > 0 && (
        <div className="banner warn">
          <AlertTriangle size={18} />
          <div className="grow small">
            <strong>Prekoračene kategorije:</strong> {overspent.map((c) => c.name).join(", ")}
          </div>
          <button className="btn sm" onClick={() => go("proracun")}>Proračun</button>
        </div>
      )}

      {summary && (
        <section className="card card-pad summary-card" aria-labelledby="sum-title">
          <div className="row between" style={{ marginBottom: 8 }}>
            <h3 id="sum-title" style={{ margin: 0, fontSize: 17, fontWeight: 400 }}>Povzetek meseca {monthLabel(summary.month).toLocaleLowerCase("sl-SI")}</h3>
            <span className="badge"><Bot size={12} /> AI povzetek</span>
          </div>
          <p style={{ margin: 0, color: "var(--text-2)" }}>{summary.sentences.join(" ")}</p>
        </section>
      )}

      {!guideHidden && (
        <section className="card card-pad" aria-labelledby="guide-title">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h3 id="guide-title" style={{ margin: 0, fontSize: 17, fontWeight: 400 }}>Kako preizkusiti prototip</h3>
            <button className="btn ghost icon sm" onClick={hideGuide} aria-label="Skrij vodič">
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-3">
            <div className="path-card">
              <div className="path-num">1</div>
              <div className="grow">
                <strong>Vnos in razporeditev denarja</strong>
                <ol>
                  <li>Dodaj novo transakcijo (npr. 12,50 € v Mercatorju).</li>
                  <li>Odpri Proračun in razporedi »Še za razporeditev«.</li>
                  <li>Ko je razporejen ves denar, je znesek na ledeni kartici 0,00 €.</li>
                </ol>
                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => openTx()}><Plus size={14} /> Nova transakcija</button>
                  <button className="btn sm" onClick={() => go("proracun")}>Proračun <ArrowRight size={14} /></button>
                </div>
              </div>
            </div>
            <div className="path-card">
              <div className="path-num">2</div>
              <div className="grow">
                <strong>Sinhronizacija z banko</strong>
                <ol>
                  <li>Zaženi sinhronizacijo (OTP banka in NLB, simulirano).</li>
                  <li>Če je soglasje poteklo, ga obnovi v mobilni banki (SCA).</li>
                  <li>V Za pregled potrdi nove transakcije; proračun se osveži.</li>
                </ol>
                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => openSync()}><RefreshCw size={14} /> Sinhroniziraj</button>
                  <button className="btn sm" onClick={() => go("za-pregled")}>Za pregled <ArrowRight size={14} /></button>
                </div>
              </div>
            </div>
            <div className="path-card">
              <div className="path-num">3</div>
              <div className="grow">
                <strong>Novo v 1.1: pametne funkcije</strong>
                <ol>
                  <li>Klikni »Vprašaj AI« spodaj levo, npr. »Koliko sem porabil za hrano?«.</li>
                  <li>Preglej zaznane naročnine in napoved stanja za 30 dni.</li>
                  <li>Skeniraj račun iz trgovine ali vklopi 2FA v nastavitvah.</li>
                </ol>
                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => go("narocnine")}><Repeat size={14} /> Naročnine</button>
                  <button className="btn sm" onClick={openScan}><ScanLine size={14} /> Skeniraj</button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
