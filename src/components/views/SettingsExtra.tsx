"use client";

// Nastavitve, dodane v izdaji 1.1: AI funkcije, obvestila in dvofaktorska prijava.

import { Bell, Bot, Copy, Download, KeyRound, Send, ShieldCheck, ShieldOff, Undo2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { undoAction } from "@/lib/actions";
import { hashPassword } from "@/lib/crypto";
import { dateTime, money, parseAmount, centsToInput, uid } from "@/lib/format";
import { TYPE_LABEL } from "@/lib/notifications";
import { useStore } from "@/lib/store";
import { generateBackupCodes, generateSecret, hashBackupCodes, otpauthUri, verifyTotp } from "@/lib/totp";
import type { NotificationType } from "@/lib/types";
import { Modal, Switch, download } from "../ui";

export function AiSettings() {
  const { state, update, notify } = useStore();
  const log = state.actionLog.slice(0, 6);
  return (
    <section className="card card-pad stack">
      <div className="row"><Bot size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>AI funkcije</h3></div>
      <div className="row between wrap">
        <div>
          <div style={{ fontWeight: 500 }}>AI pomočnik in predlogi kategorij</div>
          <div className="small muted">Neobvezen profil »ai«: lokalni jezikovni model prek Ollama. Podatki ne zapustijo strežnika; zunanji AI ponudniki niso podprti.</div>
        </div>
        <Switch checked={state.settings.aiEnabled} onChange={(v) => update((d) => { d.settings.aiEnabled = v; })} label="AI funkcije" />
      </div>
      <div className="divider" />
      <div className="row between wrap">
        <div>
          <div style={{ fontWeight: 500 }}>Mesečni povzetek</div>
          <div className="small muted">Kratek povzetek preteklega meseca na pregledu. Številke se ujemajo s poročili.</div>
        </div>
        <Switch checked={state.settings.monthlySummary} onChange={(v) => update((d) => { d.settings.monthlySummary = v; })} label="Mesečni povzetek" />
      </div>
      {log.length > 0 && (
        <>
          <div className="divider" />
          <div style={{ fontWeight: 500 }}>Dnevnik dejanj pomočnika</div>
          <div className="stack" style={{ gap: 6 }}>
            {log.map((l) => (
              <div key={l.id} className="row between small" style={{ gap: 8 }}>
                <span className={l.undone ? "muted" : ""} style={{ textDecoration: l.undone ? "line-through" : undefined }}>
                  {dateTime(l.time)} · {l.label}
                </span>
                {!l.undone && (
                  <button className="btn ghost sm" onClick={() => { update((d) => { undoAction(d, l.actionId); }); notify("Dejanje je razveljavljeno.", "info"); }}>
                    <Undo2 size={13} /> Razveljavi
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const TYPES: NotificationType[] = ["prekoracitev", "soglasje", "velika", "narocnina"];

export function NotificationSettingsCard() {
  const { state, update, notify } = useStore();
  const ns = state.notificationSettings;
  const [perm, setPerm] = useState<NotificationPermission | "ni-podprto">("default");
  const [threshold, setThreshold] = useState(centsToInput(ns.largeThreshold));

  useEffect(() => {
    // Dovoljenje brskalnika je znano šele na odjemalcu.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPerm(typeof Notification === "undefined" ? "ni-podprto" : Notification.permission);
  }, []);

  const set = (fn: (n: typeof ns) => void) => update((d) => fn(d.notificationSettings));

  function test() {
    const body = ns.privateMode ? "Odpri Skrinjo in preveri proračun." : `Kategorija »Restavracije in kava« je prekoračena za ${money(1250)}.`;
    update((d) => {
      d.notifications.unshift({ id: uid("ob-"), key: uid("test-"), type: "prekoracitev", time: new Date().toISOString(), title: "Testno obvestilo", body, channel: ns.channel, read: false });
    });
    if (ns.channel === "webpush" && perm === "granted") new Notification("Testno obvestilo", { body, icon: "/icon.svg" });
    notify(ns.channel === "ntfy" ? `Testno obvestilo pripravljeno za ${ns.ntfyUrl} (v prototipu se ne pošlje).` : perm === "granted" ? "Testno obvestilo je poslano." : "Obvestilo je v aplikaciji. Za prikaz na napravi dovoli obvestila.", "info");
  }

  return (
    <section className="card card-pad stack">
      <div className="row"><Bell size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>Obvestila</h3></div>
      <div className="row between wrap">
        <div>
          <div style={{ fontWeight: 500 }}>Pošiljaj obvestila</div>
          <div className="small muted">Ob prekoračitvi kategorije, izteku soglasja banke, veliki transakciji in podražitvi naročnine.</div>
        </div>
        <Switch checked={ns.enabled} onChange={(v) => set((n) => { n.enabled = v; })} label="Pošiljaj obvestila" />
      </div>
      {ns.enabled && (
        <>
          <div className="divider" />
          <div className="row between wrap" style={{ gap: 12 }}>
            <div style={{ fontWeight: 500 }}>Kanal</div>
            <div className="seg" role="group" aria-label="Kanal obvestil">
              <button aria-pressed={ns.channel === "webpush"} onClick={() => set((n) => { n.channel = "webpush"; })}>Web Push (PWA)</button>
              <button aria-pressed={ns.channel === "ntfy"} onClick={() => set((n) => { n.channel = "ntfy"; })}>Lasten ntfy</button>
            </div>
          </div>
          {ns.channel === "webpush" ? (
            <div className="row between wrap small">
              <span className="muted">
                Dovoljenje brskalnika: {perm === "granted" ? "dovoljeno" : perm === "denied" ? "zavrnjeno (spremeni v nastavitvah brskalnika)" : perm === "ni-podprto" ? "brskalnik ne podpira obvestil" : "še ni podano"}
              </span>
              {perm === "default" && (
                <button className="btn sm" onClick={async () => setPerm(await Notification.requestPermission())}>Dovoli obvestila</button>
              )}
            </div>
          ) : (
            <div className="field">
              <label htmlFor="ntfy">Naslov teme ntfy</label>
              <input id="ntfy" className="input" value={ns.ntfyUrl} onChange={(e) => set((n) => { n.ntfyUrl = e.target.value; })} />
              <span className="hint">Strežnik ntfy gostiš sam. V prototipu se zahteva ne pošlje.</span>
            </div>
          )}
          <div className="divider" />
          <div className="stack" style={{ gap: 10 }}>
            {TYPES.map((t) => (
              <div key={t} className="row between">
                <span>{TYPE_LABEL[t]}</span>
                <Switch checked={ns.types[t]} onChange={(v) => set((n) => { n.types[t] = v; })} label={TYPE_LABEL[t]} />
              </div>
            ))}
            <div className="row between wrap" style={{ gap: 10 }}>
              <label htmlFor="thr">Velika transakcija od</label>
              <div className="row" style={{ gap: 6 }}>
                <input id="thr" className="input num" style={{ width: 110 }} inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)}
                  onBlur={() => { const c = parseAmount(threshold); if (c && c > 0) set((n) => { n.largeThreshold = Math.abs(c); }); else setThreshold(centsToInput(ns.largeThreshold)); }} />
                <span className="muted">€</span>
              </div>
            </div>
          </div>
          <div className="divider" />
          <div className="row between wrap">
            <div>
              <div style={{ fontWeight: 500 }}>Zasebni način</div>
              <div className="small muted">Obvestilo na zaklenjenem zaslonu ne vsebuje zneskov.</div>
            </div>
            <Switch checked={ns.privateMode} onChange={(v) => set((n) => { n.privateMode = v; })} label="Zasebni način" />
          </div>
          <div>
            <button className="btn" onClick={test}><Send size={15} /> Pošlji testno obvestilo</button>
          </div>
        </>
      )}
    </section>
  );
}

export function TwoFactorCard() {
  const { state, update, notify } = useStore();
  const [setup, setSetup] = useState(false);
  const [disable, setDisable] = useState(false);
  const totp = state.user.totp;
  return (
    <section className="card card-pad stack">
      <div className="row"><ShieldCheck size={18} className="muted" /><h3 style={{ margin: 0, fontSize: 15 }}>Dvofaktorska prijava (TOTP)</h3></div>
      <div className="row between wrap">
        <div>
          <div style={{ fontWeight: 500 }}>{totp ? "Vklopljena" : "Izklopljena"}</div>
          <div className="small muted">
            {totp
              ? `Od ${dateTime(totp.enabledAt)} · preostalih rezervnih kod: ${totp.backupHashes.length}`
              : "Ob prijavi poleg gesla zahteva še kodo iz aplikacije za overjanje."}
          </div>
        </div>
        {totp ? (
          <button className="btn danger" onClick={() => setDisable(true)}><ShieldOff size={16} /> Izklopi</button>
        ) : (
          <button className="btn primary" onClick={() => setSetup(true)}><KeyRound size={16} /> Vklopi 2FA</button>
        )}
      </div>
      {setup && <TotpSetup onClose={() => setSetup(false)} />}
      {disable && (
        <DisableTotp
          onClose={() => setDisable(false)}
          onDone={() => {
            update((d) => { delete d.user.totp; });
            setDisable(false);
            notify("Dvofaktorska prijava je izklopljena.", "info");
          }}
          salt={state.user.salt}
          hash={state.user.passwordHash}
        />
      )}
    </section>
  );
}

function TotpSetup({ onClose }: { onClose: () => void }) {
  const { state, update, notify } = useStore();
  const [secret] = useState(generateSecret);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const uri = otpauthUri(secret, state.user.username);

  useEffect(() => {
    QRCode.toDataURL(uri, { margin: 1, width: 200, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(null));
  }, [uri]);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!(await verifyTotp(secret, code))) return setError("Koda ni pravilna. Preveri, ali je ura na telefonu točna.");
    const backup = generateBackupCodes();
    const hashes = await hashBackupCodes(backup);
    update((d) => {
      d.user.totp = { secret, backupHashes: hashes, enabledAt: new Date().toISOString() };
    });
    setCodes(backup);
    notify("Dvofaktorska prijava je vklopljena.");
  }

  if (codes) {
    return (
      <Modal title="Rezervne kode" onClose={onClose} footer={
        <>
          <button className="btn" onClick={() => download("skrinja-rezervne-kode.txt", `Skrinja – rezervne kode za @${state.user.username}\nVsako kodo lahko uporabiš le enkrat.\n\n${codes.join("\n")}\n`)}><Download size={15} /> Prenesi</button>
          <button className="btn primary" onClick={onClose}>Shranil sem jih</button>
        </>
      }>
        <p className="small" style={{ marginTop: 0 }}>Shrani teh 10 kod na varno mesto. Z njimi se prijaviš, če izgubiš telefon. Prikazane so samo zdaj; v bazi so shranjene le kot zgoščene vrednosti.</p>
        <div className="codes mono">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      </Modal>
    );
  }

  return (
    <Modal title="Vklop dvofaktorske prijave" onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" type="submit" form="totp-form" disabled={code.length !== 6}>Potrdi in vklopi</button>
      </>
    }>
      <form id="totp-form" className="stack" onSubmit={confirm}>
        <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li>V aplikaciji za overjanje (Aegis, Google Authenticator …) skeniraj kodo QR.</li>
          <li>Vpiši 6-mestno kodo, ki jo prikaže aplikacija.</li>
        </ol>
        <div className="totp-qr">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} width={200} height={200} alt="Koda QR za aplikacijo za overjanje" />
          ) : (
            <div className="muted small">Ustvarjam kodo QR …</div>
          )}
        </div>
        <div className="field">
          <label htmlFor="totp-secret">Ali vpiši ključ ročno</label>
          <div className="row" style={{ gap: 6 }}>
            <input id="totp-secret" className="input mono" readOnly value={secret.match(/.{1,4}/g)!.join(" ")} />
            <button type="button" className="btn icon" aria-label="Kopiraj ključ" onClick={() => navigator.clipboard?.writeText(secret).then(() => notify("Ključ je kopiran.", "info"))}><Copy size={15} /></button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="totp-code">Potrditvena koda</label>
          <input id="totp-code" className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setError(null); }} />
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

function DisableTotp({ onClose, onDone, salt, hash }: { onClose: () => void; onDone: () => void; salt: string; hash: string }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Izklop dvofaktorske prijave" onClose={onClose} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn danger" type="submit" form="dis-form" disabled={!pw}>Izklopi</button>
      </>
    }>
      <form id="dis-form" className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if ((await hashPassword(pw, salt)) !== hash) return setError("Geslo ni pravilno.");
        onDone();
      }}>
        <p className="small" style={{ margin: 0 }}>Za izklop potrdi trenutno geslo. Rezervne kode bodo izbrisane.</p>
        <div className="field">
          <label htmlFor="dis-pw">Trenutno geslo</label>
          <input id="dis-pw" type="password" className="input" autoComplete="current-password" value={pw} onChange={(e) => { setPw(e.target.value); setError(null); }} autoFocus />
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}
