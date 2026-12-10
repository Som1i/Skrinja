"use client";

import { Archive, Download, Info, KeyRound, LogOut, Palette, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { decryptBackup, encryptBackup, type EncryptedBackup } from "@/lib/crypto";
import { exportCsv } from "@/lib/csv";
import { money, today } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { State } from "@/lib/types";
import { ThemeSwitch, useUI } from "../App";
import { Modal, download } from "../ui";
import { AiSettings, NotificationSettingsCard, TwoFactorCard } from "./SettingsExtra";

function summary(s: State) {
  return { count: s.transactions.length, sum: s.transactions.reduce((a, t) => a + t.amount, 0) };
}

export default function SettingsView() {
  const { state, update, notify, reset, logout, changePassword, replace } = useStore();
  const { theme, setTheme } = useUI();
  const [name, setName] = useState(state.user.name);
  const [backupOpen, setBackupOpen] = useState(false);
  const [restoreFile, setRestoreFile] = useState<EncryptedBackup | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pw, setPw] = useState({ old: "", next: "" });
  const fileRef = useRef<HTMLInputElement>(null);

  async function onRestoreFile(f?: File) {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as EncryptedBackup;
      if (parsed.format !== "skrinja-kopija") throw new Error();
      setRestoreFile(parsed);
    } catch {
      notify("To ni veljavna varnostna kopija Skrinje.", "napaka");
    }
  }

  return (
    <div className="stack" style={{ gap: 18, maxWidth: 860 }}>
      <section className="card card-pad stack">
        <div className="row"><Palette size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>Videz</h3></div>
        <div className="row between wrap">
          <div>
            <div style={{ fontWeight: 500 }}>Tema</div>
            <div className="small muted">Privzeto je temna črno-vijolična tema. »Auto« sledi nastavitvi sistema.</div>
          </div>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </div>
        <div className="divider" />
        <div className="row between wrap">
          <label htmlFor="disp-name">
            <div style={{ fontWeight: 500 }}>Prikazno ime</div>
            <div className="small muted">E-pošta: {state.user.username}</div>
          </label>
          <div className="row">
            <input id="disp-name" className="input" style={{ width: 200 }} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim() || name === state.user.name} onClick={() => { update((d) => { d.user.name = name.trim(); }); notify("Ime je shranjeno."); }}>Shrani</button>
          </div>
        </div>
      </section>

      <AiSettings />
      <NotificationSettingsCard />

      <section className="card card-pad stack">
        <div className="row"><Archive size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>Varnostna kopija in izvoz</h3></div>
        <p className="small muted" style={{ margin: 0 }}>
          Kopija vsebuje vse podatke v eni datoteki, šifrirani z AES-256-GCM. Obnova povrne enako stanje, kar se preveri s številom in vsoto transakcij.
        </p>
        <div className="row wrap">
          <button className="btn primary" onClick={() => setBackupOpen(true)}><Download size={16} /> Ustvari šifrirano kopijo</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} /> Obnovi iz kopije</button>
          <input ref={fileRef} type="file" accept=".skrinja,.json,application/json" hidden onChange={(e) => { onRestoreFile(e.target.files?.[0]); e.target.value = ""; }} />
          <button className="btn ghost" onClick={() => { download(`skrinja-transakcije-${today()}.csv`, exportCsv(state.transactions, state), "text/csv;charset=utf-8"); notify("Vse transakcije so izvožene v CSV."); }}>
            <Download size={16} /> Izvozi vse v CSV
          </button>
        </div>
        <div className="small muted">Trenutno: {summary(state).count} transakcij, vsota {money(summary(state).sum)}.</div>
      </section>

      <section className="card card-pad stack">
        <div className="row"><KeyRound size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>Varnost</h3></div>
        <form
          className="form-grid"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.next.length < 8) return notify("Novo geslo mora imeti vsaj 8 znakov.", "napaka");
            const ok = await changePassword(pw.old, pw.next);
            notify(ok ? "Geslo je spremenjeno." : "Trenutno geslo ni pravilno.", ok ? "ok" : "napaka");
            if (ok) setPw({ old: "", next: "" });
          }}
        >
          <div className="field">
            <label htmlFor="pw-old">Trenutno geslo</label>
            <input id="pw-old" type="password" className="input" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="pw-new">Novo geslo (vsaj 8 znakov)</label>
            <input id="pw-new" type="password" className="input" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </div>
          <div className="full row wrap">
            <button className="btn" type="submit" disabled={!pw.old || !pw.next}><ShieldCheck size={16} /> Spremeni geslo</button>
            <button className="btn ghost" type="button" onClick={logout}><LogOut size={16} /> Odjava</button>
          </div>
        </form>
      </section>

      <TwoFactorCard />

      <section className="card card-pad stack">
        <div className="row"><Info size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>O aplikaciji</h3></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18, color: "var(--text-2)" }}>
          <li>Podatki so shranjeni v bazi Supabase (PostgreSQL). Pravila RLS zagotavljajo, da vsak uporabnik bere in spreminja le svoje podatke.</li>
          <li>Povezava z bankami je simulirana (peskovnik ponudnika dostopa). Prava povezava poteka prek licenciranega ponudnika (PSD2).</li>
          <li>Zneski se računajo kot cela števila v centih, zato ni zaokrožitvenih napak.</li>
          <li>Prijavo upravlja Supabase Auth (geslo je shranjeno le zgoščeno). Koda TOTP je prava (RFC 6238) in deluje z aplikacijami za overjanje.</li>
          <li>AI pomočnik in predlogi kategorij so simulirani v brskalniku; v izdaji 1.1 jih poganja lokalni jezikovni model (Ollama). Zneske vedno izračunajo orodja aplikacije.</li>
          <li>Skeniranje računov uporablja vzorčne račune; OCR (Tesseract) v izdaji 1.1 teče na strežniku. Obvestila ntfy se v prototipu ne pošiljajo.</li>
        </ul>
        <div className="row wrap">
          {!confirmReset ? (
            <button className="btn danger" onClick={() => setConfirmReset(true)}><RotateCcw size={16} /> Izbriši vse podatke</button>
          ) : (
            <>
              <span className="small">Izbrisani bodo vsi računi, transakcije in proračun. Tega ni mogoče razveljaviti. Nadaljujem?</span>
              <button className="btn sm" onClick={() => setConfirmReset(false)}>Ne</button>
              <button className="btn sm danger" onClick={async () => { await reset(); setConfirmReset(false); notify("Vsi podatki so izbrisani.", "info"); }}>Izbriši</button>
            </>
          )}
        </div>
      </section>

      {backupOpen && <BackupModal onClose={() => setBackupOpen(false)} />}
      {restoreFile && (
        <RestoreModal
          file={restoreFile}
          onClose={() => setRestoreFile(null)}
          onRestored={(s) => {
            replace(s);
            setRestoreFile(null);
          }}
        />
      )}
    </div>
  );
}

function BackupModal({ onClose }: { onClose: () => void }) {
  const { state, notify } = useStore();
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (pass.length < 6) return;
    setBusy(true);
    const enc = await encryptBackup(JSON.stringify(state), pass);
    download(`skrinja-kopija-${today()}.skrinja`, JSON.stringify(enc, null, 2), "application/json");
    setBusy(false);
    const s = summary(state);
    notify(`Kopija ustvarjena (${s.count} transakcij, vsota ${money(s.sum)}).`);
    onClose();
  }

  return (
    <Modal title="Šifrirana varnostna kopija" onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="bk-form" disabled={pass.length < 6 || busy}><Download size={16} /> {busy ? "Šifriram …" : "Prenesi kopijo"}</button>
      </>
    }>
      <form id="bk-form" className="stack" onSubmit={create}>
        <div className="field">
          <label htmlFor="bk-pass">Geslo za kopijo (vsaj 6 znakov)</label>
          <input id="bk-pass" type="password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="new-password" />
          <span className="hint">Brez tega gesla kopije ni mogoče obnoviti. Shrani jo na ločen disk ali NAS.</span>
        </div>
      </form>
    </Modal>
  );
}

function RestoreModal({ file, onClose, onRestored }: { file: EncryptedBackup; onClose: () => void; onRestored: (s: State) => void }) {
  const { notify } = useStore();
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const json = await decryptBackup(file, pass);
      const s = JSON.parse(json) as State;
      if (s.version !== 1 || !Array.isArray(s.transactions)) throw new Error("format");
      const sum = summary(s);
      onRestored(s);
      notify(`Obnovljeno in preverjeno: ${sum.count} transakcij, vsota ${money(sum.sum)}.`);
    } catch {
      setError("Napačno geslo ali poškodovana datoteka.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Obnovi iz kopije" onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="rs-form" disabled={!pass || busy}><Upload size={16} /> {busy ? "Dešifriram …" : "Obnovi"}</button>
      </>
    }>
      <form id="rs-form" className="stack" onSubmit={restore}>
        <div className="banner warn"><Info size={18} /><div className="small">Obnova zamenja vse trenutne podatke s podatki iz kopije ({new Date(file.created).toLocaleString("sl-SI")}).</div></div>
        <div className="field">
          <label htmlFor="rs-pass">Geslo kopije</label>
          <input id="rs-pass" type="password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}
