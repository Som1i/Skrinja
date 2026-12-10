"use client";

import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, ScanLine, Split as SplitIcon, Trash2, WandSparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import { addTransfer, deleteTransaction, upsertTransaction } from "@/lib/actions";
import { centsToInput, money, parseAmount, today, uid } from "@/lib/format";
import { matchCategory } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { INCOME, type Transaction } from "@/lib/types";
import { CategorySelect, Modal, categoryName } from "./ui";

type Kind = "odliv" | "priliv" | "prenos";

interface SplitRow {
  key: string;
  categoryId: string | null;
  amount: string;
}

export default function TransactionForm({
  tx,
  preset,
  onClose,
}: {
  tx: Transaction | null;
  preset?: Partial<Transaction>;
  onClose: () => void;
}) {
  const { state, update, notify } = useStore();
  const editing = !!tx;
  const base = tx ?? preset ?? {};
  const isTransfer = !!base.transferId;

  const firstAccount = state.accounts[0]?.id ?? "";
  const [kind, setKind] = useState<Kind>(isTransfer ? "prenos" : (base.amount ?? -1) > 0 ? "priliv" : "odliv");
  const [amount, setAmount] = useState(base.amount ? centsToInput(Math.abs(base.amount)) : "");
  const [payee, setPayee] = useState(base.payee ?? "");
  const [accountId, setAccountId] = useState(base.accountId ?? firstAccount);
  const [toAccountId, setToAccountId] = useState(state.accounts.find((a) => a.id !== (base.accountId ?? firstAccount))?.id ?? "");
  const [date, setDate] = useState(base.date ?? today());
  const [memo, setMemo] = useState(base.memo ?? "");
  const initialCat = base.splits?.[0]?.categoryId ?? null;
  const [categoryId, setCategoryId] = useState<string | null>(initialCat);
  const [manualCat, setManualCat] = useState(!!tx?.manualCategory || !!initialCat);
  const [splitMode, setSplitMode] = useState((base.splits?.length ?? 0) > 1);
  const [splits, setSplits] = useState<SplitRow[]>(
    (base.splits?.length ?? 0) > 1
      ? base.splits!.map((s) => ({ key: uid(), categoryId: s.categoryId, amount: centsToInput(Math.abs(s.amount)) }))
      : [
          { key: uid(), categoryId: initialCat, amount: "" },
          { key: uid(), categoryId: null, amount: "" },
        ],
  );
  const [error, setError] = useState<string | null>(null);

  const payees = useMemo(
    () => Array.from(new Set(state.transactions.filter((t) => !t.transferId).map((t) => t.payee))).sort((a, b) => a.localeCompare(b, "sl")),
    [state.transactions],
  );

  const cents = parseAmount(amount);
  const signed = cents === null ? null : kind === "odliv" ? -Math.abs(cents) : Math.abs(cents);
  const ruleCat = payee ? matchCategory(state.rules, { payee, memo }) : null;

  // Predlog kategorije iz pravila ali zadnje transakcije istega prejemnika.
  function onPayee(v: string) {
    setPayee(v);
    if (manualCat) return;
    const fromRule = matchCategory(state.rules, { payee: v, memo });
    const last = [...state.transactions].reverse().find((t) => t.payee === v && t.splits.length === 1);
    const suggestion = fromRule ?? last?.splits[0].categoryId ?? null;
    setCategoryId(suggestion);
    if (suggestion === INCOME) setKind("priliv");
  }

  const splitTotal = splits.reduce((s, r) => s + Math.abs(parseAmount(r.amount) ?? 0), 0);
  const splitRemaining = cents === null ? 0 : Math.abs(cents) - splitTotal;

  function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (signed === null || signed === 0) return setError("Vnesi znesek, večji od 0.");
    if (!accountId) return setError("Najprej dodaj račun.");

    if (kind === "prenos") {
      if (!toAccountId || toAccountId === accountId) return setError("Izberi dva različna računa.");
      update((d) => {
        if (tx) deleteTransaction(d, tx.id);
        addTransfer(d, accountId, toAccountId, Math.abs(signed), date, memo);
      });
      notify("Prenos med računoma je shranjen. Proračun se ni spremenil.");
      return onClose();
    }

    if (!payee.trim()) return setError("Vpiši prejemnika ali plačnika.");

    let txSplits: Transaction["splits"];
    if (splitMode) {
      if (splitRemaining !== 0) return setError(`Vsota delov se mora ujemati z zneskom (razlika ${money(splitRemaining)}).`);
      const sign = signed < 0 ? -1 : 1;
      txSplits = splits
        .filter((r) => (parseAmount(r.amount) ?? 0) !== 0)
        .map((r) => ({ categoryId: r.categoryId, amount: sign * Math.abs(parseAmount(r.amount) ?? 0) }));
    } else {
      txSplits = [{ categoryId, amount: signed }];
    }

    const next: Transaction = {
      id: tx?.id ?? uid("t-"),
      accountId,
      date,
      amount: signed,
      payee: payee.trim(),
      memo: memo.trim(),
      splits: txSplits,
      status: tx?.status ?? "potrjena",
      source: tx?.source ?? "rocno",
      externalId: tx?.externalId,
      manualCategory: manualCat || splitMode,
      receipt: tx?.receipt ?? preset?.receipt,
    };
    update((d) => {
      if (tx?.transferId) deleteTransaction(d, tx.id);
      upsertTransaction(d, next);
    });
    notify(editing ? "Transakcija je posodobljena." : `Shranjeno: ${payee.trim()} ${money(signed)}`);
    onClose();
  }

  function remove() {
    if (!tx) return;
    update((d) => deleteTransaction(d, tx.id));
    notify("Transakcija je izbrisana. Stanje računa in proračun sta posodobljena.", "info");
    onClose();
  }

  return (
    <Modal
      title={editing ? "Uredi transakcijo" : "Nova transakcija"}
      onClose={onClose}
      footer={
        <>
          {editing && (
            <button type="button" className="btn danger" onClick={remove} style={{ marginRight: "auto" }}>
              <Trash2 size={16} /> Izbriši
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>
            Prekliči
          </button>
          <button type="submit" form="tx-form" className="btn primary">
            Shrani <span className="kbd on-primary">Enter</span>
          </button>
        </>
      }
    >
      <form id="tx-form" onSubmit={save} className="stack" style={{ gap: 16 }}>
        {base.receipt && (
          <div className="banner info">
            <ScanLine size={18} />
            <div className="small grow">
              Podatki so prebrani s skeniranega računa. Preveri jih in po potrebi popravi pred shranjevanjem.
              {base.receipt.image ? " Slika bo shranjena kot priloga." : " Slika ne bo shranjena."}
            </div>
          </div>
        )}
        <div className="seg" role="group" aria-label="Vrsta transakcije" style={{ alignSelf: "flex-start" }}>
          <button type="button" aria-pressed={kind === "odliv"} onClick={() => setKind("odliv")}>
            <ArrowUpRight size={14} /> Odliv
          </button>
          <button type="button" aria-pressed={kind === "priliv"} onClick={() => { setKind("priliv"); if (!manualCat) setCategoryId(INCOME); }}>
            <ArrowDownLeft size={14} /> Priliv
          </button>
          <button type="button" aria-pressed={kind === "prenos"} onClick={() => setKind("prenos")}>
            <ArrowLeftRight size={14} /> Prenos
          </button>
        </div>

        <div className="field">
          <label htmlFor="tx-amount">Znesek (€)</label>
          <input
            id="tx-amount"
            className={`input big ${kind === "odliv" ? "neg" : "pos"}`}
            inputMode="decimal"
            placeholder="0,00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            autoFocus
          />
        </div>

        {kind === "prenos" ? (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="tx-from">Z računa</label>
              <select id="tx-from" className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="tx-to">Na račun</label>
              <select id="tx-to" className="select" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                {state.accounts.filter((a) => a.id !== accountId).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <p className="small muted full" style={{ margin: 0 }}>
              Prenos med lastnima računoma ustvari par povezanih transakcij in se ne šteje kot poraba ali prejemek.
            </p>
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="tx-payee">{kind === "priliv" ? "Plačnik" : "Prejemnik"}</label>
              <input id="tx-payee" className="input" list="payees" placeholder="npr. Mercator" value={payee} onChange={(e) => onPayee(e.target.value)} autoComplete="off" />
              <datalist id="payees">
                {payees.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            {!splitMode ? (
              <div className="field">
                <div className="row between">
                  <label htmlFor="tx-cat">Kategorija</label>
                  {ruleCat && !manualCat && (
                    <span className="badge accent">
                      <WandSparkles size={12} /> Pravilo: {categoryName(state, ruleCat)}
                    </span>
                  )}
                </div>
                <div className="row">
                  <CategorySelect
                    id="tx-cat"
                    state={state}
                    value={categoryId}
                    onChange={(v) => {
                      setCategoryId(v);
                      setManualCat(true);
                    }}
                  />
                  {kind === "odliv" && (
                    <button type="button" className="btn icon" title="Razdeli med več kategorij" aria-label="Razdeli med več kategorij" onClick={() => setSplitMode(true)}>
                      <SplitIcon size={16} />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="field">
                <div className="row between">
                  <span className="label">Razdelitev med kategorije</span>
                  <button type="button" className="btn ghost sm" onClick={() => setSplitMode(false)}>
                    Prekliči delitev
                  </button>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {splits.map((r, i) => (
                    <div className="row" key={r.key}>
                      <CategorySelect
                        state={state}
                        value={r.categoryId}
                        ariaLabel={`Kategorija dela ${i + 1}`}
                        onChange={(v) => setSplits((s) => s.map((x) => (x.key === r.key ? { ...x, categoryId: v } : x)))}
                      />
                      <input
                        className="input"
                        style={{ width: 120, textAlign: "right" }}
                        inputMode="decimal"
                        placeholder="0,00"
                        aria-label={`Znesek dela ${i + 1}`}
                        value={r.amount}
                        onChange={(e) => setSplits((s) => s.map((x) => (x.key === r.key ? { ...x, amount: e.target.value } : x)))}
                      />
                      <button
                        type="button"
                        className="btn ghost icon sm"
                        aria-label="Odstrani del"
                        disabled={splits.length <= 2}
                        onClick={() => setSplits((s) => s.filter((x) => x.key !== r.key))}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="row between">
                  <button type="button" className="btn ghost sm" onClick={() => setSplits((s) => [...s, { key: uid(), categoryId: null, amount: "" }])}>
                    <Plus size={14} /> Dodaj del
                  </button>
                  <span className={`small num ${splitRemaining === 0 ? "pos" : "warn-text"}`}>
                    {splitRemaining === 0 ? "Vsota se ujema" : `Še za razdelitev: ${money(splitRemaining)}`}
                  </span>
                </div>
              </div>
            )}

            <div className="form-grid">
              <div className="field">
                <label htmlFor="tx-acc">Račun</label>
                <select id="tx-acc" className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {state.accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="tx-date">Datum</label>
                <input id="tx-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="tx-memo">Opomba</label>
          <input id="tx-memo" className="input" placeholder="neobvezno" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>

        {kind === "prenos" && (
          <div className="field">
            <label htmlFor="tx-date2">Datum</label>
            <input id="tx-date2" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        )}

        {error && <div className="error-text" role="alert">{error}</div>}
        <button type="submit" className="sr-only">Shrani</button>
      </form>
    </Modal>
  );
}
