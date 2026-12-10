"use client";

import { Bot, CheckCheck, Check, Inbox, RefreshCw, WandSparkles } from "lucide-react";
import { useState } from "react";
import { confirmTransactions, reapplyRules, setCategory, upsertRule } from "@/lib/actions";
import { date, money, plural, txWord, uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { useUI } from "../App";
import { CategorySelect, Empty, Modal, Money, categoryName } from "../ui";

const SOURCE = { rocno: "Ročni vnos", csv: "Uvoz CSV", banka: "Banka" } as const;

export default function ReviewView() {
  const { state, update, notify } = useStore();
  const { openSync, go } = useUI();
  const list = state.transactions.filter((t) => t.status === "nova").sort((a, b) => b.date.localeCompare(a.date));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [ruleFor, setRuleFor] = useState<Transaction | null>(null);
  const accName = (id: string) => state.accounts.find((a) => a.id === id)?.name ?? "—";

  const allSelected = list.length > 0 && list.every((t) => selected.has(t.id));
  const uncategorized = list.filter((t) => !t.transferId && t.splits.some((s) => s.categoryId === null));
  const aiOn = state.settings.aiEnabled;
  const suggestionOf = (t: Transaction) =>
    aiOn && t.splits.length === 1 && t.splits[0].categoryId === null && t.suggestedCategoryId ? t.suggestedCategoryId : null;
  const withSuggestion = list.filter((t) => suggestionOf(t));

  function acceptAll() {
    update((d) => {
      for (const t of withSuggestion) setCategory(d, t.id, t.suggestedCategoryId!);
    });
    notify(`${plural(withSuggestion.length, "Sprejet", "Sprejeta", "Sprejeti", "Sprejetih")} ${withSuggestion.length} AI ${plural(withSuggestion.length, "predlog", "predloga", "predlogi", "predlogov")}. Preveri jih in potrdi.`);
  }

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function confirm(ids: string[]) {
    if (!ids.length) return;
    update((d) => confirmTransactions(d, ids));
    setSelected(new Set());
    notify(`${plural(ids.length, "Potrjena", "Potrjeni", "Potrjene", "Potrjenih")} ${ids.length} ${txWord(ids.length)}. Proračun je osvežen.`);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <p style={{ marginTop: 0 }}>
            Nove transakcije iz banke ali uvoza CSV. Preveri kategorijo in potrdi – šele potem so del pregleda.
          </p>
        </div>
        <div className="row wrap">
          <button className="btn sm" onClick={() => openSync()}>
            <RefreshCw size={15} /> Sinhroniziraj
          </button>
          {list.length > 0 && (
            <>
              <button className="btn sm" disabled={!selected.size} onClick={() => confirm(Array.from(selected))}>
                <Check size={15} /> Potrdi izbrane ({selected.size})
              </button>
              <button className="btn sm primary" onClick={() => confirm(list.map((t) => t.id))}>
                <CheckCheck size={15} /> Potrdi vse
              </button>
            </>
          )}
        </div>
      </div>

      {uncategorized.length > 0 && (
        <div className="banner warn">
          <WandSparkles size={18} />
          <div className="small grow">
            {uncategorized.length} {txWord(uncategorized.length)} {plural(uncategorized.length, "nima", "nimata", "nimajo", "nima")} kategorije. Izberi jo ročno ali ustvari pravilo, da se naslednjič razvrsti samodejno.
            {withSuggestion.length > 0 && ` Za ${withSuggestion.length} ima AI predlog.`}
          </div>
          {withSuggestion.length > 1 && (
            <button className="btn sm" onClick={acceptAll}><Bot size={14} /> Sprejmi vse AI predloge</button>
          )}
        </div>
      )}

      <section className="card">
        {list.length === 0 ? (
          <Empty icon={<Inbox size={26} />} title="Vse je pregledano">
            <p className="small">Ni novih transakcij. Zaženi sinhronizacijo ali uvozi CSV.</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              <button className="btn primary" onClick={() => openSync()}><RefreshCw size={15} /> Sinhroniziraj</button>
              <button className="btn" onClick={() => go("uvoz")}>Uvozi CSV</button>
            </div>
          </Empty>
        ) : (
          <>
            <div className="card-head">
              <label className="row small" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(list.map((t) => t.id)))}
                />
                Izberi vse ({list.length})
              </label>
              <span className="small muted">Skupaj <Money cents={list.reduce((s, t) => s + t.amount, 0)} colored /></span>
            </div>
            <div className="list">
              {list.map((t) => {
                const cat = t.splits[0]?.categoryId ?? null;
                const sugg = suggestionOf(t);
                return (
                  <div key={t.id} className="list-item" style={{ flexWrap: "wrap", alignItems: "center" }}>
                    <input type="checkbox" className="checkbox" checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Izberi ${t.payee}`} />
                    <div className="grow" style={{ minWidth: 160 }}>
                      <div style={{ fontWeight: 500 }}>{t.payee}</div>
                      <div className="small muted">
                        {date(t.date)} · {accName(t.accountId)} · {SOURCE[t.source]}
                        {t.memo ? ` · ${t.memo}` : ""}
                      </div>
                    </div>
                    <div style={{ width: 230, maxWidth: "100%" }}>
                      {t.splits.length > 1 ? (
                        <span className="badge accent">Razdeljeno</span>
                      ) : (
                        <CategorySelect
                          state={state}
                          value={cat}
                          ariaLabel={`Kategorija za ${t.payee}`}
                          className={`select${cat === null ? " warn-border" : ""}`}
                          onChange={(v) => update((d) => setCategory(d, t.id, v))}
                        />
                      )}
                      {sugg && (
                        <div className="ai-suggest">
                          <span className="badge accent"><Bot size={12} /> AI predlog</span>
                          <span className="ellipsis grow">{categoryName(state, sugg)}</span>
                          <button className="btn ghost sm" onClick={() => update((d) => setCategory(d, t.id, sugg))}>Sprejmi</button>
                          <button
                            className="btn ghost icon sm"
                            title="Sprejmi in ustvari pravilo"
                            aria-label={`Sprejmi predlog in ustvari pravilo za ${t.payee}`}
                            onClick={() => {
                              update((d) => setCategory(d, t.id, sugg));
                              setRuleFor({ ...t, splits: [{ categoryId: sugg, amount: t.amount }] });
                            }}
                          >
                            <WandSparkles size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                    <div style={{ width: 110, textAlign: "right", fontWeight: 500 }}>
                      <Money cents={t.amount} colored signed />
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button className="btn icon sm" title="Ustvari pravilo" aria-label={`Ustvari pravilo za ${t.payee}`} onClick={() => setRuleFor(t)}>
                        <WandSparkles size={15} />
                      </button>
                      <button className="btn sm primary" onClick={() => confirm([t.id])}>
                        <Check size={15} /> Potrdi
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {ruleFor && (
        <QuickRule
          tx={ruleFor}
          onClose={() => setRuleFor(null)}
          onSave={(value, categoryId) => {
            let n = 0;
            update((d) => {
              upsertRule(d, { id: uid("r-"), field: "payee", op: "vsebuje", value, categoryId });
              n = reapplyRules(d);
            });
            setRuleFor(null);
            notify(`Pravilo dodano: »${value}« → ${categoryName(state, categoryId)}${n ? ` (uporabljeno na ${n} ${plural(n, "transakciji", "transakcijah", "transakcijah", "transakcijah")})` : ""}.`);
          }}
        />
      )}
    </div>
  );
}

function QuickRule({ tx, onClose, onSave }: { tx: Transaction; onClose: () => void; onSave: (value: string, categoryId: string) => void }) {
  const { state } = useStore();
  const [value, setValue] = useState(tx.payee.split(/\s+/)[0]);
  const [cat, setCat] = useState<string | null>(tx.splits[0]?.categoryId ?? state.categories.find((c) => !c.hidden)?.id ?? null);

  return (
    <Modal title="Novo pravilo" onClose={onClose} icon={<WandSparkles size={20} style={{ color: "var(--accent-strong)" }} />} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" disabled={!value.trim() || !cat} onClick={() => cat && onSave(value.trim(), cat)}>Shrani pravilo</button>
      </>
    }>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>
          Ko prejemnik vsebuje spodnje besedilo, se transakcija ob uvozu in sinhronizaciji samodejno razvrsti. Ročna izbira ima vedno prednost.
        </p>
        <div className="field">
          <label htmlFor="qr-val">Prejemnik vsebuje</label>
          <input id="qr-val" className="input" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <span className="hint">Primer: {tx.payee} · {money(tx.amount)}</span>
        </div>
        <div className="field">
          <label htmlFor="qr-cat">Kategorija</label>
          <CategorySelect id="qr-cat" state={state} value={cat} onChange={setCat} allowNone={false} />
        </div>
      </div>
    </Modal>
  );
}
