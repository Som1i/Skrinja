"use client";

import { AlertTriangle, ArrowRight, ArrowUpRight, Bot, Plus, RefreshCw, Repeat, ScanLine, X } from "lucide-react";
import { useState } from "react";
import { consentDaysLeft } from "@/lib/bank";
import { monthlySummary } from "@/lib/ai/summary";
import { accountBalance, computeMonth, goalInfo, monthlyFlows, spendingByCategory, totalBalance } from "@/lib/budget";
import { addMonths, currentMonth, date, dayWord, plural, money, monthLabel, monthShort } from "@/lib/format";
import { useStore } from "@/lib/store";
import { INCOME } from "@/lib/types";
import { useUI } from "../App";
import { Figure, categoryName } from "../ui";

const GUIDE_KEY = "skrinja:guide-hidden";

export default function DashboardView() {
  const { state } = useStore();
  const { go, openTx, openSync, openScan } = useUI();
  const summary = state.settings.monthlySummary && state.settings.aiEnabled ? monthlySummary(state, addMonths(currentMonth(), -1)) : null;
  const month = currentMonth();
  const b = computeMonth(state, month);
  const total = totalBalance(state);
  const review = state.transactions.filter((t) => t.status === "nova");
  const expiring = state.connections.filter((c) => consentDaysLeft(c) <= 7);
  const spent = spendingByCategory(state, month, month);
  const spentTotal = -Array.from(spent.values()).reduce((s, v) => s + v, 0);
  const top = Array.from(spent.entries()).sort((a, b) => a[1] - b[1]).slice(0, 5);
  const [txKind, setTxKind] = useState<"vse" | "prejemki" | "odhodki">("vse");
  const recent = [...state.transactions]
    .filter((t) => t.status === "potrjena" && (txKind === "vse" || (txKind === "prejemki" ? t.amount > 0 : t.amount < 0)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 8);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
  const flows = monthlyFlows(state, months);
  const flowMax = Math.max(1, ...flows.map((f) => Math.max(f.spending, f.income)));
  const axisTop = Math.ceil(flowMax / 50000) * 50000;
  const avgSpend = Math.round(flows.slice(0, 5).reduce((s, f) => s + f.spending, 0) / 5);
  const groupAlloc = state.groups
    .map((g) => ({
      id: g.id,
      name: g.name,
      value: state.categories.filter((c) => c.groupId === g.id).reduce((s, c) => s + Math.max(0, b.categories[c.id]?.assigned ?? 0), 0),
    }))
    .filter((g) => g.value > 0);
  const allocTotal = groupAlloc.reduce((s, g) => s + g.value, 0) + Math.max(0, b.readyToAssign);
  const INK = [0.85, 0.62, 0.44, 0.3, 0.2, 0.14];
  const accounts = state.accounts.map((a) => ({ a, bal: accountBalance(state, a.id) })).sort((x, y) => y.bal - x.bal);
  const goals = state.categories.filter((c) => c.goal && !c.hidden);
  const overspent = state.categories.filter((c) => (b.categories[c.id]?.available ?? 0) < 0);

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

  const heroClass = b.readyToAssign < 0 ? "negative" : b.readyToAssign === 0 ? "zero" : "";
  const nAcc = state.accounts.length;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em" }}>{monthLabel(month)}</h2>
          <p>Pregled proračuna · {nAcc} {plural(nAcc, "račun", "računa", "računi", "računov")}</p>
        </div>
        <button className="btn primary desktop-only" onClick={() => openTx()}>
          <Plus size={16} /> Nova transakcija
        </button>
      </div>

      {expiring.map((c) => {
        const days = consentDaysLeft(c);
        return (
          <div key={c.id} className="banner warn" role="alert">
            <AlertTriangle size={18} />
            <div className="grow small">
              <strong>Soglasje za {c.bank} {days < 0 ? "je poteklo" : `poteče čez ${days} ${dayWord(days)}`}</strong> ({date(c.consentUntil)}).
              Obnovi ga, da se transakcije še naprej uvažajo samodejno.
            </div>
            <button className="btn sm" onClick={() => go("banke")}>Obnovi</button>
          </div>
        );
      })}

      {!guideHidden && (
        <section className="card card-pad" aria-labelledby="guide-title">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h3 id="guide-title" style={{ margin: 0, fontSize: 15 }}>Kako preizkusiti prototip</h3>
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
                  <li>Ko je razporejen ves denar, je znesek na kartici 0,00 €.</li>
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
                  <li>Vprašaj AI pomočnika, npr. »Koliko sem porabil za hrano?«.</li>
                  <li>Preglej zaznane naročnine in napoved stanja za 30 dni.</li>
                  <li>Skeniraj račun iz trgovine ali vklopi 2FA v nastavitvah.</li>
                </ol>
                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => go("pomocnik")}><Bot size={14} /> AI pomočnik</button>
                  <button className="btn sm" onClick={() => go("narocnine")}><Repeat size={14} /> Naročnine</button>
                  <button className="btn sm" onClick={openScan}><ScanLine size={14} /> Skeniraj</button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="bento">
        <section className={`hero b-hero ${heroClass}`} aria-labelledby="hero-title">
          <div className="tile-head">
            <span id="hero-title" className="label">Še za razporeditev</span>
            <button className="round-btn" onClick={() => go("proracun")} aria-label="Razporedi denar v proračunu">
              <ArrowUpRight size={16} />
            </button>
          </div>
          <div className="big"><Figure cents={b.readyToAssign} /></div>
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="hero-chip">{monthLabel(month)}</span>
            <span className="hero-chip num">prejemki {money(b.income)}</span>
          </div>
          <div className="sub" style={{ marginTop: 12 }}>
            {b.readyToAssign > 0
              ? "Ta denar še nima naloge. Razporedi ga po kategorijah."
              : b.readyToAssign === 0
                ? "Vsak evro ima svojo nalogo."
                : "Razporedil si več, kot imaš. Odvzemi denar nekaterim kategorijam."}
          </div>
          {allocTotal > 0 && (
            <div className="alloc" style={{ marginTop: "auto", paddingTop: 24 }}>
              <div className="alloc-bar" role="img" aria-label="Razporejeno po skupinah kategorij">
                {groupAlloc.map((g, i) => (
                  <span key={g.id} style={{ width: `${(g.value / allocTotal) * 100}%`, background: `rgba(13,26,38,${INK[i % INK.length]})` }} />
                ))}
                {b.readyToAssign > 0 && <span className="free" style={{ width: `${(b.readyToAssign / allocTotal) * 100}%` }} />}
              </div>
              <div className="alloc-legend">
                {groupAlloc.map((g, i) => (
                  <div key={g.id}>
                    <i style={{ background: `rgba(13,26,38,${INK[i % INK.length]})` }} />
                    <span className="ellipsis">{g.name}</span>
                    <span className="num">{money(g.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card tile b-stat">
          <div className="tile-head">
            <h3>Skupno stanje</h3>
            <button className="round-btn" onClick={() => go("racuni")} aria-label="Odpri račune"><ArrowUpRight size={16} /></button>
          </div>
          <Figure cents={total} />
          <span className="meta">na {nAcc} {plural(nAcc, "računu", "računih", "računih", "računih")}</span>
        </section>

        <section className="card tile b-tx" aria-labelledby="tx-title">
          <div className="tile-head">
            <h3 id="tx-title">Zadnje transakcije</h3>
            <button className="round-btn" onClick={() => go("transakcije")} aria-label="Vse transakcije"><ArrowUpRight size={16} /></button>
          </div>
          <div className="pills" role="group" aria-label="Vrsta transakcij" style={{ alignSelf: "flex-start", marginTop: 12 }}>
            {(["vse", "prejemki", "odhodki"] as const).map((k) => (
              <button key={k} aria-pressed={txKind === k} onClick={() => setTxKind(k)}>
                {k === "vse" ? "Vse" : k === "prejemki" ? "Prejemki" : "Odhodki"}
              </button>
            ))}
          </div>
          <div className="tx-list">
            {recent.length === 0 && <p className="muted small" style={{ margin: 8 }}>Ni transakcij.</p>}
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
                  <span className={`num small ${t.amount > 0 ? "pos" : ""}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card tile b-stat">
          <div className="tile-head">
            <h3>Porabljeno ta mesec</h3>
            <button className="round-btn" onClick={() => go("porocila")} aria-label="Odpri poročila"><ArrowUpRight size={16} /></button>
          </div>
          <Figure cents={spentTotal} />
          <span className="meta">povprečje zadnjih 5 mesecev {money(avgSpend)}</span>
        </section>

        <section className="card tile b-chart" aria-labelledby="chart-title">
          <div className="tile-head">
            <h3 id="chart-title">Poraba po mesecih</h3>
            <span className="meta">zadnjih 6 mesecev</span>
          </div>
          <div className="month-chart" role="img" aria-label={flows.map((f) => `${monthShort(f.month)} ${money(f.spending)}`).join(", ")}>
            <div className="axis">
              <span>{Math.round(axisTop / 100000)}k</span>
              <span>{Math.round(axisTop / 200000)}k</span>
              <span>0</span>
            </div>
            <div className="cols">
              {flows.map((f) => (
                <div key={f.month} className={`col${f.month === month ? " current" : ""}`} title={`${monthLabel(f.month)}: ${money(f.spending)}`}>
                  <div className="stackbar">
                    <span style={{ height: `${Math.max(2, (f.spending / axisTop) * 180)}px` }} />
                  </div>
                  <span className="lbl">{monthShort(f.month)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <button className="card tile b-stat" style={{ textAlign: "left", cursor: "pointer", color: "inherit" }} onClick={() => go("za-pregled")}>
          <div className="tile-head">
            <h3>Za pregled</h3>
            <span className="round-btn" aria-hidden="true"><ArrowUpRight size={16} /></span>
          </div>
          <span className="figure tile-figure">{review.length}</span>
          <span className="meta">{review.length ? "novih transakcij čaka na potrditev" : "vse je potrjeno"}</span>
        </button>

        <section className="card tile b-stat">
          <div className="tile-head">
            <h3>Prekoračene kategorije</h3>
            <button className="round-btn" onClick={() => go("proracun")} aria-label="Odpri proračun"><ArrowUpRight size={16} /></button>
          </div>
          <span className={`figure tile-figure ${overspent.length ? "neg" : ""}`}>{overspent.length}</span>
          <span className="meta ellipsis">{overspent.length ? overspent.map((c) => c.name).join(", ") : "vse v mejah"}</span>
        </section>
      </div>

      {summary && (
        <section className="card card-pad summary-card" aria-labelledby="sum-title">
          <div className="row between" style={{ marginBottom: 8 }}>
            <h3 id="sum-title" style={{ margin: 0, fontSize: 15 }}>Povzetek meseca {monthLabel(summary.month).toLocaleLowerCase("sl-SI")}</h3>
            <span className="badge"><Bot size={12} /> AI povzetek</span>
          </div>
          <p style={{ margin: 0 }}>{summary.sentences.join(" ")}</p>
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn ghost sm" onClick={() => go("porocila")}>Primerjaj s poročili <ArrowRight size={14} /></button>
          </div>
        </section>
      )}

      <div className="bento">
        <section className="card tile b-third">
          <div className="tile-head">
            <h3>Največ porabe ta mesec</h3>
            <button className="round-btn" onClick={() => go("porocila")} aria-label="Poročila"><ArrowUpRight size={16} /></button>
          </div>
          <div className="bars" style={{ marginTop: 12 }}>
            {top.length === 0 && <p className="muted small" style={{ margin: 0 }}>Ta mesec še ni porabe.</p>}
            {top.map(([id, v], i) => (
              <div key={id} className="bar-row" style={{ gridTemplateColumns: "1fr auto" }}>
                <div>
                  <div className="small" style={{ marginBottom: 4 }}>{categoryName(state, id)}</div>
                  <div className="bar-track">
                    <span style={{ width: `${Math.round((v / top[0][1]) * 100)}%`, background: i === 0 ? "var(--accent)" : "var(--chart-4)" }} />
                  </div>
                </div>
                <span className="num small">{money(-v)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card tile b-third">
          <div className="tile-head">
            <h3>Cilji</h3>
            <button className="round-btn" onClick={() => go("proracun")} aria-label="Cilji v proračunu"><ArrowUpRight size={16} /></button>
          </div>
          <div className="stack" style={{ gap: 16, marginTop: 12 }}>
            {goals.map((c) => {
              const g = goalInfo(c, b.categories[c.id], month)!;
              return (
                <div key={c.id}>
                  <div className="row between small" style={{ marginBottom: 8 }}>
                    <span>{c.name}</span>
                    <span className="num muted">{money(Math.max(0, b.categories[c.id].available))} / {money(c.goal!.amount)}</span>
                  </div>
                  <div className="progress"><span style={{ width: `${g.progress}%` }} /></div>
                  <div className="small muted" style={{ marginTop: 4 }}>{g.progress} % · predlagano {money(g.monthly)} na mesec</div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card tile b-third">
          <div className="tile-head">
            <h3>Računi</h3>
            <button className="round-btn" onClick={() => go("racuni")} aria-label="Upravljaj račune"><ArrowUpRight size={16} /></button>
          </div>
          {accounts[0] && (
            <div className="bank-card" style={{ marginTop: 12 }}>
              <div className="row between">
                <span className="bc-name">{accounts[0].a.name}</span>
                <span className="chip-ic" aria-hidden="true" />
              </div>
              <Figure cents={accounts[0].bal} />
            </div>
          )}
          <div style={{ marginTop: 8 }}>
            {accounts.slice(1).map(({ a, bal }) => (
              <div key={a.id} className="acc-mini">
                <span className="ellipsis">{a.name}</span>
                <span className={`num ${bal < 0 ? "neg" : ""}`}>{money(bal)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
