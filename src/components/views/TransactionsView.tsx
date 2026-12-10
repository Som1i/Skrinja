"use client";

import { ArrowLeftRight, Download, Filter, Paperclip, Plus, Search, Split, X } from "lucide-react";
import { useMemo, useState } from "react";
import { exportCsv } from "@/lib/csv";
import { addMonths, currentMonth, date, monthLabel, monthOf, txWord } from "@/lib/format";
import { useStore } from "@/lib/store";
import { INCOME, type Transaction } from "@/lib/types";
import { useUI } from "../App";
import { Empty, Money, categoryName, download } from "../ui";

const SOURCE_LABEL = { rocno: "Ročno", csv: "CSV", banka: "Banka" } as const;

export default function TransactionsView() {
  const { state, notify } = useStore();
  const { openTx, txFilter, clearTxFilter } = useUI();
  const idSet = useMemo(() => (txFilter ? new Set(txFilter.ids) : null), [txFilter]);
  const [q, setQ] = useState("");
  const [account, setAccount] = useState("vsi");
  const [period, setPeriod] = useState("vse");
  const [category, setCategory] = useState("vse");

  const months = useMemo(() => {
    const set = new Set(state.transactions.map((t) => monthOf(t.date)));
    return Array.from(set).sort().reverse();
  }, [state.transactions]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.transactions
      .filter((t) => !idSet || idSet.has(t.id))
      .filter((t) => account === "vsi" || t.accountId === account)
      .filter((t) => period === "vse" || monthOf(t.date) === period)
      .filter((t) =>
        category === "vse"
          ? true
          : category === "brez"
            ? !t.transferId && t.splits.some((s) => s.categoryId === null)
            : category === "prenosi"
              ? !!t.transferId
              : t.splits.some((s) => s.categoryId === category),
      )
      .filter((t) => !needle || t.payee.toLowerCase().includes(needle) || t.memo.toLowerCase().includes(needle))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [state.transactions, q, account, period, category, idSet]);

  const sum = list.reduce((s, t) => s + t.amount, 0);
  const accName = (id: string) => state.accounts.find((a) => a.id === id)?.name ?? "—";

  function exportList() {
    const name = `skrinja-transakcije-${period === "vse" ? "vse" : period}.csv`;
    download(name, exportCsv(list, state), "text/csv;charset=utf-8");
    notify(`Izvoženih ${list.length} transakcij v ${name}.`);
  }

  function catLabel(t: Transaction) {
    if (t.transferId) return <span className="badge"><ArrowLeftRight size={12} /> Prenos</span>;
    if (t.splits.length > 1) return <span className="badge accent"><Split size={12} /> Razdeljeno ({t.splits.length})</span>;
    const id = t.splits[0]?.categoryId ?? null;
    if (id === INCOME) return <span className="badge pos">Prejemki</span>;
    if (!id) return <span className="badge warn">Brez kategorije</span>;
    return <span>{categoryName(state, id)}</span>;
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      {txFilter && (
        <div className="banner info">
          <Filter size={18} />
          <div className="small grow">{txFilter.label}: prikazanih je {txFilter.ids.length} {txWord(txFilter.ids.length)}.</div>
          <button className="btn sm" onClick={clearTxFilter}><X size={14} /> Pokaži vse</button>
        </div>
      )}
      <div className="card card-pad">
        <div className="row wrap" style={{ gap: 10 }}>
          <div style={{ position: "relative", flex: "1 1 220px" }}>
            <Search size={16} className="muted" style={{ position: "absolute", left: 12, top: 12 }} />
            <input className="input" style={{ paddingLeft: 36 }} placeholder="Išči prejemnika ali opombo …" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Iskanje" />
          </div>
          <select className="select" style={{ flex: "0 1 190px" }} value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Račun">
            <option value="vsi">Vsi računi</option>
            {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select className="select" style={{ flex: "0 1 170px" }} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Obdobje">
            <option value="vse">Vse obdobje</option>
            {(months.length ? months : [currentMonth(), addMonths(currentMonth(), -1)]).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select className="select" style={{ flex: "0 1 200px" }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Kategorija">
            <option value="vse">Vse kategorije</option>
            <option value="brez">Brez kategorije</option>
            <option value="prenosi">Prenosi</option>
            <option value={INCOME}>Prejemki</option>
            {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn" onClick={exportList} disabled={!list.length}>
            <Download size={16} /> Izvozi CSV
          </button>
          <button className="btn primary" onClick={() => openTx()}>
            <Plus size={16} /> Nova
          </button>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h3>{list.length} {txWord(list.length)}</h3>
          <span className="small muted">Skupaj <Money cents={sum} colored /></span>
        </div>
        {list.length === 0 ? (
          <Empty icon={<Search size={24} />} title="Ni zadetkov">
            <p className="small">Spremeni filtre ali dodaj novo transakcijo.</p>
          </Empty>
        ) : (
          <>
            <div className="table-wrap desktop-only">
              <table className="table">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th>Prejemnik</th>
                    <th>Kategorija</th>
                    <th>Račun</th>
                    <th>Vir</th>
                    <th className="right">Znesek</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id} className="clickable" onClick={() => openTx(t)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openTx(t)}>
                      <td className="num muted">{date(t.date)}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{t.payee}{t.receipt && <Paperclip size={13} className="muted" style={{ marginLeft: 6, verticalAlign: -1 }} aria-label="Priloga: račun" />}</div>
                        {t.memo && <div className="small muted">{t.memo}</div>}
                      </td>
                      <td>{catLabel(t)}</td>
                      <td className="muted">{accName(t.accountId)}</td>
                      <td>
                        <span className="badge">{SOURCE_LABEL[t.source]}</span>{" "}
                        {t.status === "nova" && <span className="badge accent">Nova</span>}
                      </td>
                      <td className="right" style={{ fontWeight: 500 }}><Money cents={t.amount} colored signed /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="list mobile-only" style={{ flexDirection: "column" }}>
              {list.map((t) => (
                <button key={t.id} className="list-item" onClick={() => openTx(t)}>
                  <span className={`tx-icon ${t.amount > 0 ? "in" : ""}`}>{t.payee.slice(0, 2).toUpperCase()}</span>
                  <span className="grow">
                    <span style={{ fontWeight: 500, display: "block" }} className="ellipsis">{t.payee}</span>
                    <span className="small muted">{date(t.date)} · {catLabel(t)}</span>
                  </span>
                  <Money cents={t.amount} colored signed />
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
