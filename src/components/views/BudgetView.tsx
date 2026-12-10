"use client";

import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Pencil,
  Plus,
  Target,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { Fragment, useState } from "react";
import { assign, categoryHasTransactions, deleteCategory, moveMoney } from "@/lib/actions";
import { computeMonth, goalInfo, type MonthBudget } from "@/lib/budget";
import { addMonths, centsToInput, currentMonth, money, monthLabel, parseAmount, uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Category, State } from "@/lib/types";
import { AmountPill, CategorySelect, Figure, Modal } from "../ui";

export default function BudgetView() {
  const { state, update, notify } = useStore();
  const [month, setMonth] = useState(currentMonth());
  const [showHidden, setShowHidden] = useState(false);
  const [detail, setDetail] = useState<Category | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [addOpen, setAddOpen] = useState<null | "kategorija" | "skupina">(null);
  const b = computeMonth(state, month);
  const prev = computeMonth(state, addMonths(month, -1));

  const heroClass = b.readyToAssign < 0 ? "negative" : b.readyToAssign === 0 ? "zero" : "";

  function setAssigned(catId: string, cents: number) {
    update((d) => assign(d, month, catId, cents));
  }

  function copyLastMonth() {
    update((d) => {
      for (const c of d.categories) {
        if (c.hidden) continue;
        const last = prev.categories[c.id]?.assigned ?? 0;
        if (last) assign(d, month, c.id, last);
      }
    });
    notify("Dodelitve so kopirane iz prejšnjega meseca.");
  }

  function fundGoals() {
    let total = 0;
    update((d) => {
      for (const c of d.categories) {
        const row = b.categories[c.id];
        const g = row ? goalInfo(c, row, month) : null;
        if (g && row.assigned < g.monthly) {
          total += g.monthly - row.assigned;
          assign(d, month, c.id, g.monthly);
        }
      }
    });
    notify(total ? `Ciljem je dodeljenih ${money(total)}.` : "Vsi cilji so ta mesec že pokriti.", total ? "ok" : "info");
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row">
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Prejšnji mesec">
            <ChevronLeft size={18} />
          </button>
          <h2 style={{ margin: 0, fontSize: 22, minWidth: 170, textAlign: "center" }}>{monthLabel(month)}</h2>
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Naslednji mesec">
            <ChevronRight size={18} />
          </button>
          {month !== currentMonth() && (
            <button className="btn ghost sm" onClick={() => setMonth(currentMonth())}>Danes</button>
          )}
        </div>
        <div className="row wrap">
          <button className="btn sm" onClick={() => setMoveOpen(true)}>
            <ArrowLeftRight size={15} /> Prenesi med kategorijami
          </button>
          <button className="btn sm" onClick={fundGoals}>
            <WandSparkles size={15} /> Napolni cilje
          </button>
          <button className="btn sm" onClick={copyLastMonth}>
            <Copy size={15} /> Kot prejšnji mesec
          </button>
        </div>
      </div>

      <div className={`hero ${heroClass}`} style={{ padding: "20px 24px" }}>
        <div className="row wrap between">
          <div>
            <div className="label">Še za razporeditev</div>
            <div className="big" style={{ fontSize: 40, margin: "12px 0 8px" }}><Figure cents={b.readyToAssign} /></div>
            <div className="sub">
              {b.readyToAssign > 0
                ? "Razporedi ta denar po kategorijah spodaj – vpiši znesek v stolpec »Dodeljeno«."
                : b.readyToAssign === 0
                  ? "Vsak evro ima svojo nalogo"
                  : "Dodelil si več, kot imaš na voljo. Zmanjšaj dodelitve."}
            </div>
          </div>
          <div className="row wrap" style={{ gap: 26 }}>
            <HeroStat label="Prejemki" value={b.income} />
            <HeroStat label="Dodeljeno" value={b.assignedTotal} />
            <HeroStat label="Porabljeno" value={-b.activityTotal} />
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Kategorije</h3>
          <div className="row">
            <button className="btn ghost sm" onClick={() => setShowHidden((s) => !s)}>
              {showHidden ? <EyeOff size={15} /> : <Eye size={15} />} <span className="hide-sm">{showHidden ? "Skrij skrite" : "Pokaži skrite"}</span>
            </button>
            <button className="btn sm" onClick={() => setAddOpen("skupina")}>
              <FolderPlus size={15} /> <span className="desktop-only">Skupina</span>
            </button>
            <button className="btn sm primary" onClick={() => setAddOpen("kategorija")}>
              <Plus size={15} /> Kategorija
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Kategorija</th>
                <th className="right">Dodeljeno</th>
                <th className="right desktop-only">Porabljeno</th>
                <th className="right">Na voljo</th>
              </tr>
            </thead>
            <tbody>
              {state.groups.map((g) => {
                const cats = state.categories.filter((c) => c.groupId === g.id && (showHidden || !c.hidden));
                const gAssigned = cats.reduce((s, c) => s + (b.categories[c.id]?.assigned ?? 0), 0);
                const gAvail = cats.reduce((s, c) => s + (b.categories[c.id]?.available ?? 0), 0);
                return (
                  <Fragment key={g.id}>
                    <tr className="group-row">
                      <td>{g.name}</td>
                      <td className="right num">{money(gAssigned)}</td>
                      <td className="desktop-only" />
                      <td className="right num">{money(gAvail)}</td>
                    </tr>
                    {cats.map((c) => (
                      <CategoryRow key={c.id} cat={c} b={b} month={month} onAssign={setAssigned} onOpen={() => setDetail(c)} />
                    ))}
                    {cats.length === 0 && (
                      <tr>
                        <td colSpan={4} className="muted small">V skupini še ni kategorij.</td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {detail && <CategoryDetail cat={state.categories.find((c) => c.id === detail.id) ?? detail} month={month} b={b} prev={prev} onClose={() => setDetail(null)} />}
      {moveOpen && <MoveMoney month={month} b={b} onClose={() => setMoveOpen(false)} />}
      {addOpen && <AddCategory mode={addOpen} state={state} onClose={() => setAddOpen(null)} />}
    </div>
  );
}

function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="label" style={{ fontSize: 12 }}>{label}</div>
      <div className="num" style={{ fontWeight: 500, fontSize: 17 }}>{money(value)}</div>
    </div>
  );
}

function CategoryRow({
  cat,
  b,
  month,
  onAssign,
  onOpen,
}: {
  cat: Category;
  b: MonthBudget;
  month: string;
  onAssign: (id: string, cents: number) => void;
  onOpen: () => void;
}) {
  const row = b.categories[cat.id];
  const [draft, setDraft] = useState<string | null>(null);
  const g = goalInfo(cat, row, month);

  function commit() {
    if (draft === null) return;
    const v = parseAmount(draft || "0");
    if (v !== null && v !== row.assigned) onAssign(cat.id, v);
    setDraft(null);
  }

  return (
    <tr style={cat.hidden ? { opacity: 0.55 } : undefined}>
      <td>
        <button className="btn ghost sm" style={{ padding: "4px 6px", height: "auto", minHeight: 28, whiteSpace: "normal", textAlign: "left", justifyContent: "flex-start", fontWeight: 550, color: "var(--text)" }} onClick={onOpen}>
          {cat.name}
          {cat.hidden && <EyeOff size={13} className="muted" />}
        </button>
        {g && (
          <div style={{ padding: "2px 6px 0", maxWidth: 260 }}>
            <div className="progress" style={{ height: 5 }}><span style={{ width: `${g.progress}%` }} /></div>
            <div className="small muted" style={{ fontSize: 11.5, marginTop: 2 }}>
              <Target size={11} style={{ verticalAlign: -1 }} /> {g.progress} % · {g.underfunded ? `potrebno ${money(g.monthly)}/mesec` : "na dobri poti"}
            </div>
          </div>
        )}
      </td>
      <td className="right">
        <input
          className="input inline"
          inputMode="decimal"
          aria-label={`Dodeljeno za ${cat.name}`}
          value={draft ?? centsToInput(row.assigned)}
          onFocus={(e) => {
            setDraft(row.assigned ? centsToInput(row.assigned) : "");
            requestAnimationFrame(() => e.target.select());
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setDraft(null);
          }}
        />
      </td>
      <td className="right num desktop-only muted">{money(row.activity)}</td>
      <td className="right">
        <button className="btn ghost sm" style={{ padding: 0, height: "auto" }} onClick={onOpen} aria-label={`Na voljo ${money(row.available)} – podrobnosti`}>
          <AmountPill cents={row.available} warn={!!g?.underfunded && row.available >= 0} />
        </button>
      </td>
    </tr>
  );
}

function CategoryDetail({
  cat,
  month,
  b,
  prev,
  onClose,
}: {
  cat: Category;
  month: string;
  b: MonthBudget;
  prev: MonthBudget;
  onClose: () => void;
}) {
  const { state, update, notify } = useStore();
  const row = b.categories[cat.id];
  const g = goalInfo(cat, row, month);
  const [name, setName] = useState(cat.name);
  const [goalAmount, setGoalAmount] = useState(cat.goal ? centsToInput(cat.goal.amount) : "");
  const [goalBy, setGoalBy] = useState(cat.goal?.by ?? addMonths(month, 6));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [target, setTarget] = useState<string | null>(state.categories.find((c) => c.id !== cat.id && !c.hidden)?.id ?? null);
  const txCount = categoryHasTransactions(state, cat.id);

  function quick(cents: number, label: string) {
    update((d) => assign(d, month, cat.id, cents));
    notify(`${cat.name}: ${label}`);
  }

  function saveMeta() {
    const amount = parseAmount(goalAmount);
    update((d) => {
      const c = d.categories.find((x) => x.id === cat.id)!;
      c.name = name.trim() || c.name;
      c.goal = amount && amount > 0 ? { amount, by: goalBy } : undefined;
    });
    notify("Kategorija je shranjena.");
    onClose();
  }

  function toggleHidden() {
    update((d) => {
      const c = d.categories.find((x) => x.id === cat.id)!;
      c.hidden = !c.hidden;
    });
    notify(cat.hidden ? "Kategorija je spet vidna." : "Kategorija je skrita.", "info");
    onClose();
  }

  function remove() {
    if (txCount > 0 && !target) return;
    update((d) => deleteCategory(d, cat.id, target));
    notify(txCount ? `Kategorija izbrisana, ${txCount} transakcij prenesenih.` : "Kategorija je izbrisana.", "info");
    onClose();
  }

  const lastSpent = -(prev.categories[cat.id]?.activity ?? 0);
  const neededToZero = row.available < 0 ? row.assigned - row.available : null;

  return (
    <Modal title={cat.name} onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" onClick={saveMeta}>Shrani</button>
      </>
    }>
      <div className="stack">
        <div className="grid grid-3" style={{ gap: 10 }}>
          <MiniStat label="Dodeljeno" v={row.assigned} />
          <MiniStat label="Porabljeno" v={row.activity} />
          <MiniStat label="Na voljo" v={row.available} colored />
        </div>
        {row.carryIn > 0 && <p className="small muted" style={{ margin: 0 }}>Vključuje {money(row.carryIn)} ostanka iz prejšnjega meseca.</p>}

        <div className="field">
          <span className="label">Hitra dodelitev</span>
          <div className="row wrap">
            {lastSpent > 0 && <button className="btn sm" onClick={() => quick(lastSpent, `dodeljeno ${money(lastSpent)} (poraba prejšnji mesec)`)}>Porabljeno prejšnji mesec · {money(lastSpent)}</button>}
            {(prev.categories[cat.id]?.assigned ?? 0) > 0 && <button className="btn sm" onClick={() => quick(prev.categories[cat.id].assigned, "kot prejšnji mesec")}>Kot prejšnji mesec · {money(prev.categories[cat.id].assigned)}</button>}
            {g && <button className="btn sm" onClick={() => quick(g.monthly, "dodeljeno za cilj")}>Za cilj · {money(g.monthly)}</button>}
            {neededToZero !== null && <button className="btn sm" onClick={() => quick(neededToZero, "prekoračitev pokrita")}>Pokrij prekoračitev · {money(neededToZero)}</button>}
            <button className="btn sm ghost" onClick={() => quick(0, "dodelitev ponastavljena")}>Ponastavi na 0</button>
          </div>
        </div>

        <div className="divider" />

        <div className="field">
          <label htmlFor="cat-name">Ime</label>
          <input id="cat-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="goal-amt"><Target size={13} style={{ verticalAlign: -2 }} /> Ciljni znesek (€)</label>
            <input id="goal-amt" className="input" inputMode="decimal" placeholder="npr. 1.200,00" value={goalAmount} onChange={(e) => setGoalAmount(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="goal-by">Rok</label>
            <input id="goal-by" type="month" className="input" value={goalBy} onChange={(e) => setGoalBy(e.target.value)} />
          </div>
          {g && (
            <div className="full small muted">
              Do roka je še {g.monthsLeft} {g.monthsLeft === 1 ? "mesec" : g.monthsLeft === 2 ? "meseca" : g.monthsLeft < 5 ? "meseci" : "mesecev"}; predlagano mesečno: <strong className="num">{money(g.monthly)}</strong>. Napredek: {g.progress} %.
            </div>
          )}
        </div>

        <div className="divider" />

        <div className="row wrap">
          <button className="btn sm" onClick={toggleHidden}>
            {cat.hidden ? <Eye size={15} /> : <EyeOff size={15} />} {cat.hidden ? "Prikaži" : "Skrij"}
          </button>
          {!confirmDelete ? (
            <button className="btn sm danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={15} /> Izbriši
            </button>
          ) : (
            <div className="banner neg" style={{ width: "100%", flexDirection: "column", alignItems: "stretch" }}>
              {txCount > 0 ? (
                <>
                  <div className="small">Kategorija ima {txCount} transakcij. Izberi, kam jih preneseš:</div>
                  <CategorySelect state={state} value={target} onChange={setTarget} allowNone={false} includeIncome={false} exclude={cat.id} ariaLabel="Ciljna kategorija" />
                </>
              ) : (
                <div className="small">Kategorija nima transakcij. Res izbrišem?</div>
              )}
              <div className="row">
                <button className="btn sm" onClick={() => setConfirmDelete(false)}>Ne</button>
                <button className="btn sm danger" disabled={txCount > 0 && !target} onClick={remove}>Izbriši {txCount > 0 ? "in prenesi" : ""}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function MiniStat({ label, v, colored }: { label: string; v: number; colored?: boolean }) {
  return (
    <div className="card" style={{ padding: 12, boxShadow: "none" }}>
      <div className="small muted">{label}</div>
      <div className={`num ${colored ? (v < 0 ? "neg" : v > 0 ? "pos" : "") : ""}`} style={{ fontWeight: 500, fontSize: 16 }}>{money(v)}</div>
    </div>
  );
}

function MoveMoney({ month, b, onClose }: { month: string; b: MonthBudget; onClose: () => void }) {
  const { state, update, notify } = useStore();
  const over = state.categories.find((c) => (b.categories[c.id]?.available ?? 0) < 0);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(over?.id ?? null);
  const [amount, setAmount] = useState(over ? centsToInput(-b.categories[over.id].available) : "");
  const [error, setError] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const v = parseAmount(amount);
    if (!from || !to || from === to) return setError("Izberi dve različni kategoriji.");
    if (!v || v <= 0) return setError("Vnesi znesek, večji od 0.");
    update((d) => moveMoney(d, month, from, to, v));
    notify(`Preneseno ${money(v)}. Skupni razpoložljivi znesek se ni spremenil.`);
    onClose();
  }

  const opt = (id: string | null) => (id ? ` (na voljo ${money(b.categories[id]?.available ?? 0)})` : "");

  return (
    <Modal title="Prenos med kategorijami" onClose={onClose} icon={<ArrowLeftRight size={20} style={{ color: "var(--accent-strong)" }} />} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="move-form">Prenesi</button>
      </>
    }>
      <form id="move-form" className="stack" onSubmit={save}>
        <div className="field">
          <label htmlFor="mv-amt">Znesek (€)</label>
          <input id="mv-amt" className="input big" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="mv-from">Iz kategorije{opt(from)}</label>
          <CategorySelect id="mv-from" state={state} value={from} onChange={setFrom} allowNone includeIncome={false} />
        </div>
        <div className="field">
          <label htmlFor="mv-to">V kategorijo{opt(to)}</label>
          <CategorySelect id="mv-to" state={state} value={to} onChange={setTo} allowNone includeIncome={false} />
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

function AddCategory({ mode, state, onClose }: { mode: "kategorija" | "skupina"; state: State; onClose: () => void }) {
  const { update, notify } = useStore();
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState(state.groups[0]?.id ?? "");

  function save(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    update((d) => {
      if (mode === "skupina") d.groups.push({ id: uid("g-"), name: n });
      else d.categories.push({ id: uid("c-"), name: n, groupId, hidden: false });
    });
    notify(mode === "skupina" ? `Skupina »${n}« je dodana.` : `Kategorija »${n}« je dodana.`);
    onClose();
  }

  return (
    <Modal title={mode === "skupina" ? "Nova skupina kategorij" : "Nova kategorija"} onClose={onClose} icon={<Pencil size={18} style={{ color: "var(--accent-strong)" }} />} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="cat-form" disabled={!name.trim()}>Dodaj</button>
      </>
    }>
      <form id="cat-form" className="stack" onSubmit={save}>
        <div className="field">
          <label htmlFor="new-name">Ime</label>
          <input id="new-name" className="input" placeholder={mode === "skupina" ? "npr. Hišni ljubljenčki" : "npr. Fitnes"} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        {mode === "kategorija" && (
          <div className="field">
            <label htmlFor="new-group">Skupina</label>
            <select id="new-group" className="select" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {state.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
        )}
      </form>
    </Modal>
  );
}
