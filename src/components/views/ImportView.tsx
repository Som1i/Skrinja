"use client";

import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileUp, Inbox, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { PROFILES, buildImport, guessMapping, parseCsv, sampleCsv, type CsvProfile, type ImportReport, type Mapping } from "@/lib/csv";
import { useStore } from "@/lib/store";
import { useUI } from "../App";
import { Modal, download } from "../ui";

const FIELDS: { key: keyof Mapping; label: string; optional?: boolean }[] = [
  { key: "date", label: "Datum" },
  { key: "payee", label: "Prejemnik / opis" },
  { key: "amount", label: "Znesek (s predznakom)", optional: true },
  { key: "debit", label: "Breme (odliv)", optional: true },
  { key: "credit", label: "Dobro (priliv)", optional: true },
  { key: "memo", label: "Namen / opomba", optional: true },
  { key: "ref", label: "Referenca / ID", optional: true },
];

export default function ImportView() {
  const { state, update, notify } = useStore();
  const { go } = useUI();
  const [profile, setProfile] = useState<CsvProfile>("otp");
  const [accountId, setAccountId] = useState(state.accounts.find((a) => a.name.startsWith("OTP"))?.id ?? state.accounts[0]?.id ?? "");
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function load(text: string, name: string, p = profile) {
    const parsed = parseCsv(text);
    if (parsed.length < 2) {
      notify("Datoteka nima vrstic s podatki.", "napaka");
      return;
    }
    setRows(parsed);
    setMapping(guessMapping(parsed[0], p));
    setFileName(name);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    // Slovenske banke pogosto izvažajo v Windows-1250; poskusimo UTF-8, sicer cp1250.
    const buf = await f.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.includes("�")) text = new TextDecoder("windows-1250").decode(buf);
    load(text, f.name);
  }

  function useSample() {
    load(sampleCsv(profile), `vzorec-${profile}.csv`);
  }

  function changeProfile(p: CsvProfile) {
    setProfile(p);
    if (p === "nlb") setAccountId(state.accounts.find((a) => a.name.startsWith("NLB"))?.id ?? accountId);
    if (p === "otp") setAccountId(state.accounts.find((a) => a.name.startsWith("OTP"))?.id ?? accountId);
    if (rows) setMapping(guessMapping(rows[0], p));
  }

  const valid = !!mapping && mapping.date >= 0 && mapping.payee >= 0 && (mapping.amount >= 0 || mapping.debit >= 0 || mapping.credit >= 0);

  function runImport() {
    if (!rows || !mapping || !valid) return;
    const r = buildImport(rows, mapping, accountId, state);
    update((d) => {
      d.transactions.push(...r.imported);
    });
    setReport(r);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <p style={{ margin: 0, maxWidth: 640 }}>
          Uvozi izvoz prometa iz spletne banke, kadar neposredna povezava ni na voljo. Ponoven uvoz iste datoteke ne ustvari
          podvojenih transakcij.
        </p>
      </div>

      <div className="grid grid-main">
        <section className="card card-pad stack">
          <div className="field">
            <span className="label">1. Profil banke</span>
            <div className="seg" role="group" aria-label="Profil banke" style={{ alignSelf: "flex-start" }}>
              {PROFILES.map((p) => (
                <button key={p.id} aria-pressed={profile === p.id} onClick={() => changeProfile(p.id)}>{p.label}</button>
              ))}
            </div>
            <span className="hint">{PROFILES.find((p) => p.id === profile)?.hint}</span>
          </div>

          <div className="field">
            <label htmlFor="imp-acc">2. Račun v Skrinji</label>
            <select id="imp-acc" className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>

          <div className="field">
            <span className="label">3. Datoteka CSV</span>
            <div
              className={`drop ${over ? "over" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                onFile(e.dataTransfer.files[0]);
              }}
            >
              <Upload size={26} style={{ color: "var(--accent-strong)" }} />
              <div style={{ fontWeight: 600, marginTop: 8 }}>{fileName ?? "Povleci datoteko sem ali klikni za izbiro"}</div>
              <div className="small muted">CSV, ločen s podpičjem ali vejico · UTF-8 ali Windows-1250</div>
              <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <div className="row wrap">
              <button className="btn sm" onClick={useSample}><FileSpreadsheet size={14} /> Uporabi vzorčno datoteko ({PROFILES.find((p) => p.id === profile)?.label})</button>
              <button className="btn sm ghost" onClick={() => download(`vzorec-${profile}.csv`, "﻿" + sampleCsv(profile), "text/csv;charset=utf-8")}><Download size={14} /> Prenesi vzorec</button>
            </div>
          </div>
        </section>

        <section className="card card-pad stack">
          <div className="field">
            <span className="label">4. Preslikava stolpcev</span>
            {!rows || !mapping ? (
              <p className="small muted" style={{ margin: 0 }}>Najprej izberi datoteko.</p>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {FIELDS.map((f) => (
                  <div key={f.key} className="row">
                    <label htmlFor={`map-${f.key}`} className="small grow">{f.label}{!f.optional && " *"}</label>
                    <select
                      id={`map-${f.key}`}
                      className="select"
                      style={{ width: 190, height: 34 }}
                      value={mapping[f.key]}
                      onChange={(e) => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}
                    >
                      <option value={-1}>— ni —</option>
                      {rows[0].map((h, i) => <option key={i} value={i}>{h || `Stolpec ${i + 1}`}</option>)}
                    </select>
                  </div>
                ))}
                {!valid && <div className="error-text">Določi vsaj datum, prejemnika in znesek (ali breme/dobro).</div>}
              </div>
            )}
          </div>
          <button className="btn primary lg" disabled={!valid} onClick={runImport}>
            <FileUp size={18} /> Uvozi {rows ? rows.length - 1 : ""} vrstic
          </button>
        </section>
      </div>

      {rows && (
        <section className="card">
          <div className="card-head">
            <h3>Predogled · {fileName}</h3>
            <span className="small muted">{rows.length - 1} vrstic</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>{rows[0].map((h, i) => <th key={i}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.slice(1, 7).map((r, i) => (
                  <tr key={i}>{r.map((c, j) => <td key={j} className="small">{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {report && (
        <Modal title="Poročilo uvoza" onClose={() => setReport(null)} footer={
          <>
            <button className="btn ghost" onClick={() => setReport(null)}>Zapri</button>
            {report.imported.length > 0 && (
              <button className="btn primary" onClick={() => { setReport(null); go("za-pregled"); }}>
                <Inbox size={16} /> Preglej uvožene
              </button>
            )}
          </>
        }>
          <div className="stack">
            <div className="grid grid-3" style={{ gap: 10 }}>
              <div className="card stat" style={{ padding: 14 }}><div className="small muted">Uvoženo</div><div className="value pos">{report.imported.length}</div></div>
              <div className="card stat" style={{ padding: 14 }}><div className="small muted">Preskočeno</div><div className="value">{report.skipped}</div></div>
              <div className="card stat" style={{ padding: 14 }}><div className="small muted">Napake</div><div className={`value ${report.errors.length ? "neg" : ""}`}>{report.errors.length}</div></div>
            </div>
            {report.skipped > 0 && (
              <div className="banner info"><CheckCircle2 size={18} /><div className="small">{report.skipped} vrstic je že bilo uvoženih, zato niso podvojene.</div></div>
            )}
            {report.imported.length > 0 && (
              <p className="small muted" style={{ margin: 0 }}>{report.autoCategorized} od {report.imported.length} je samodejno razvrščenih s pravili. Vse čakajo v seznamu »Za pregled«.</p>
            )}
            {report.errors.length > 0 && (
              <div className="banner neg" style={{ alignItems: "flex-start" }}>
                <AlertTriangle size={18} />
                <ul className="small" style={{ margin: 0, paddingLeft: 16 }}>
                  {report.errors.slice(0, 6).map((e) => <li key={e.line}>Vrstica {e.line}: {e.reason}</li>)}
                </ul>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
