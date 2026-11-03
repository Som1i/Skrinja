"use client";

import { AlertTriangle, ArrowRight, Inbox, Landmark, PiggyBank, Plus, RefreshCw, Target, TrendingDown, Wallet, X } from "lucide-react";
import { useState } from "react";
import { consentDaysLeft } from "@/lib/bank";
import { accountBalance, computeMonth, goalInfo, spendingByCategory, totalBalance } from "@/lib/budget";
import { currentMonth, date, dayWord, plural, money, monthLabel } from "@/lib/format";
import { useStore } from "@/lib/store";
import { INCOME } from "@/lib/types";
import { useUI } from "../App";
import { Logo, Money, categoryName } from "../ui";

const GUIDE_KEY = "skrinja:guide-hidden";

export default function DashboardView() {
  const { state } = useStore();
  const { go, openTx, openSync } = useUI();
  const month = currentMonth();
  const b = computeMonth(state, month);
  const total = totalBalance(state);
  const review = state.transactions.filter((t) => t.status === "nova");
  const expiring = state.connections.filter((c) => consentDaysLeft(c) <= 7);
  const spent = spendingByCategory(state, month, month);
  const spentTotal = -Array.from(spent.values()).reduce((s, v) => s + v, 0);
  const top = Array.from(spent.entries()).sort((a, b) => a[1] - b[1]).slice(0, 5);
  const recent = [...state.transactions].filter((t) => t.status === "potrjena").sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 6);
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

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 26, letterSpacing: "-0.02em" }}>Živjo, {state.user.name} 👋</h2>
          <p>{monthLabel(month)} · tako stojijo tvoje finance danes.</p>
        </div>
        <button className="btn primary desktop-only" onClick={() => openTx()}>
          <Plus size={17} /> Nova transakcija
        </button>
      </div>

      {expiring.map((c) => {
        const days = consentDaysLeft(c);
        return (
          <div key={c.id} className="banner warn" role="alert">
            <AlertTriangle size={20} />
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
          <div className="grid grid-2">
            <div className="path-card">
              <div className="path-num">1</div>
              <div className="grow">
                <strong>Vnos in razporeditev denarja</strong>
                <ol>
                  <li>Dodaj novo transakcijo (npr. 12,50 € v Mercatorju).</li>
                  <li>Odpri <em>Proračun</em> in razporedi »Še za razporeditev«.</li>
                  <li>Ko je razporejen ves denar, kartica postane zelena.</li>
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
                  <li>V <em>Za pregled</em> potrdi nove transakcije; proračun se osveži.</li>
                </ol>
                <div className="row wrap">
                  <button className="btn sm primary" onClick={() => openSync()}><RefreshCw size={14} /> Sinhroniziraj</button>
                  <button className="btn sm" onClick={() => go("za-pregled")}>Za pregled <ArrowRight size={14} /></button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-main">
        <div className={`hero ${heroClass}`}>
          <div className="hero-deco"><Logo size={190} /></div>
          <div className="label">Še za razporeditev · {monthLabel(month)}</div>
          <div className="big num">{money(b.readyToAssign)}</div>
          <div className="sub">
            {b.readyToAssign > 0
              ? "Ta denar še nima naloge. Razporedi ga po kategorijah."
              : b.readyToAssign === 0
                ? "Vsak evro ima svojo nalogo. Odlično! ✓"
                : "Razporedil si več, kot imaš. Odvzemi denar nekaterim kategorijam."}
          </div>
          <div className="row wrap" style={{ marginTop: 18 }}>
            <button className="btn" style={{ background: "rgba(255,255,255,.14)", borderColor: "rgba(255,255,255,.25)", color: "#fff" }} onClick={() => go("proracun")}>
              <Wallet size={16} /> Razporedi denar
            </button>
          </div>
        </div>

        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div className="card stat">
            <div className="row between"><span className="card-title" style={{ margin: 0 }}>Skupno stanje</span><span className="icon-bubble"><Landmark size={17} /></span></div>
            <div className="value num">{money(total)}</div>
            <div className="small muted">{state.accounts.length} {plural(state.accounts.length, "račun", "računa", "računi", "računov")}</div>
          </div>
          <div className="card stat">
            <div className="row between"><span className="card-title" style={{ margin: 0 }}>Porabljeno ta mesec</span><span className="icon-bubble"><TrendingDown size={17} /></span></div>
            <div className="value num">{money(spentTotal)}</div>
            <div className="small muted">prejemki {money(b.income)}</div>
          </div>
          <button className="card stat" style={{ textAlign: "left", cursor: "pointer", color: "inherit" }} onClick={() => go("za-pregled")}>
            <div className="row between"><span className="card-title" style={{ margin: 0 }}>Za pregled</span><span className="icon-bubble"><Inbox size={17} /></span></div>
            <div className="value">{review.length}</div>
            <div className="small muted">{review.length ? "novih transakcij čaka" : "vse je potrjeno"}</div>
          </button>
          <div className="card stat">
            <div className="row between"><span className="card-title" style={{ margin: 0 }}>Prekoračene kategorije</span><span className="icon-bubble"><AlertTriangle size={17} /></span></div>
            <div className={`value ${overspent.length ? "neg" : ""}`}>{overspent.length}</div>
            <div className="small muted ellipsis">{overspent.length ? overspent.map((c) => c.name).join(", ") : "vse v mejah"}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-main">
        <section className="card">
          <div className="card-head">
            <h3>Zadnje transakcije</h3>
            <button className="btn ghost sm" onClick={() => go("transakcije")}>Vse <ArrowRight size={14} /></button>
          </div>
          <div className="list">
            {recent.map((t) => {
              const income = t.splits.some((s) => s.categoryId === INCOME);
              return (
                <button key={t.id} className="list-item" onClick={() => openTx(t)}>
                  <span className={`tx-icon ${t.amount > 0 ? "in" : ""}`}>{t.payee.slice(0, 2).toUpperCase()}</span>
                  <span className="grow">
                    <span style={{ fontWeight: 600 }} className="ellipsis">{t.payee}</span>
                    <span className="small muted" style={{ display: "block" }}>
                      {date(t.date)} · {t.transferId ? "Prenos" : income ? "Prejemki" : t.splits.length > 1 ? "Razdeljeno" : categoryName(state, t.splits[0]?.categoryId ?? null)}
                    </span>
                  </span>
                  <Money cents={t.amount} colored signed />
                </button>
              );
            })}
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h3>Največ porabe ta mesec</h3>
              <button className="btn ghost sm" onClick={() => go("porocila")}>Poročila <ArrowRight size={14} /></button>
            </div>
            <div className="card-pad bars">
              {top.length === 0 && <p className="muted small" style={{ margin: 0 }}>Ta mesec še ni porabe.</p>}
              {top.map(([id, v], i) => (
                <div key={id} className="bar-row" style={{ gridTemplateColumns: "1fr auto" }}>
                  <div>
                    <div className="row between small" style={{ marginBottom: 5 }}>
                      <span>{categoryName(state, id)}</span>
                    </div>
                    <div className="bar-track">
                      <span style={{ width: `${Math.round((v / top[0][1]) * 100)}%`, background: `var(--chart-${(i % 6) + 1})` }} />
                    </div>
                  </div>
                  <span className="num small" style={{ fontWeight: 600 }}>{money(-v)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h3>Cilji</h3>
              <Target size={17} className="muted" />
            </div>
            <div className="card-pad stack" style={{ gap: 14 }}>
              {goals.map((c) => {
                const g = goalInfo(c, b.categories[c.id], month)!;
                return (
                  <div key={c.id}>
                    <div className="row between small" style={{ marginBottom: 6 }}>
                      <span style={{ fontWeight: 600 }}><PiggyBank size={14} style={{ verticalAlign: -2, marginRight: 6 }} />{c.name}</span>
                      <span className="muted num">{money(Math.max(0, b.categories[c.id].available))} / {money(c.goal!.amount)}</span>
                    </div>
                    <div className="progress"><span style={{ width: `${g.progress}%` }} /></div>
                    <div className="small muted" style={{ marginTop: 4 }}>{g.progress} % · predlagano {money(g.monthly)} na mesec</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h3>Računi</h3>
              <button className="btn ghost sm" onClick={() => go("racuni")}>Upravljaj <ArrowRight size={14} /></button>
            </div>
            <div className="list">
              {state.accounts.map((a) => (
                <div key={a.id} className="list-item">
                  <span className="grow ellipsis">{a.name}</span>
                  <Money cents={accountBalance(state, a.id)} />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
