"use client";

import { ArrowLeft, Eye, EyeOff, Landmark, Lock, Server, ShieldCheck, UserPlus, Wallet } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Logo } from "./ui";

export default function LoginView() {
  const { login, register, auth, configured } = useStore();
  const [mode, setMode] = useState<"prijava" | "registracija">("prijava");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setInfo(null);
    if (mode === "registracija" && password.length < 8) return setError("Geslo mora imeti vsaj 8 znakov.");
    setBusy(true);
    const r = mode === "prijava" ? await login(email, password) : await register(name, email, password);
    setBusy(false);
    if (!r.ok && !r.needCode) return setError(r.message ?? "Prijava ni uspela.");
    setError(null);
    if (r.message) {
      setInfo(r.message);
      setMode("prijava");
      setPassword("");
    }
  }

  if (auth.pending2fa) return <CodeStep />;

  return (
    <div className="auth-shell">
      <div className="auth-window">
      <section className="auth-art" aria-hidden="true">
        <div className="row" style={{ gap: 10, ["--logo-cut" as string]: "#cfe4f7" }}>
          <Logo size={30} />
          <div style={{ fontWeight: 500, fontSize: 20 }}>Skrinja</div>
        </div>
        <div>
          <h2>Vsak evro dobi svojo nalogo</h2>
          <p>
            Osebni proračun po metodi ničelnega proračuna, s samodejnim uvozom transakcij iz slovenskih bank. Podatki
            ostanejo na tvojem strežniku.
          </p>
        </div>
        <div className="auth-feats">
          <div className="auth-feat">
            <Wallet size={20} />
            <span>Ničelni proračun: razporedi ves denar po kategorijah</span>
          </div>
          <div className="auth-feat">
            <Landmark size={20} />
            <span>Uvoz izpiskov CSV iz OTP banke, NLB in drugih bank</span>
          </div>
          <div className="auth-feat">
            <Server size={20} />
            <span>Zasebna baza: vsak uporabnik vidi le svoje podatke</span>
          </div>
        </div>
      </section>

      <section className="auth-form">
        <form className="auth-card" onSubmit={submit} noValidate>
          <Logo size={40} />
          <h1>{mode === "prijava" ? "Prijava v Skrinjo" : "Nov račun"}</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            {mode === "prijava" ? "Do podatkov je dostop le po prijavi." : "Podatki so shranjeni v tvojem zasebnem prostoru v bazi."}
          </p>

          {!configured && (
            <div className="banner warn" role="alert" style={{ margin: "16px 0" }}>
              <div className="small">Povezava z bazo ni nastavljena (manjkata NEXT_PUBLIC_SUPABASE_URL in NEXT_PUBLIC_SUPABASE_ANON_KEY).</div>
            </div>
          )}
          {info && (
            <div className="banner info" role="status" style={{ margin: "16px 0" }}>
              <div className="small">{info}</div>
            </div>
          )}

          <div className="stack" style={{ gap: 16, marginTop: 24 }}>
            {mode === "registracija" && (
              <div className="field">
                <label htmlFor="n">Ime</label>
                <input id="n" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
            )}
            <div className="field">
              <label htmlFor="u">E-poštni naslov</label>
              <input id="u" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
            </div>
            <div className="field">
              <label htmlFor="p">Geslo</label>
              <div style={{ position: "relative" }}>
                <input
                  id="p"
                  className="input"
                  type={show ? "text" : "password"}
                  autoComplete={mode === "prijava" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ paddingRight: 44 }}
                  required
                />
                <button
                  type="button"
                  className="btn ghost icon sm"
                  style={{ position: "absolute", right: 6, top: 8 }}
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Skrij geslo" : "Pokaži geslo"}
                >
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {error && (
              <div className="error-text" role="alert">
                {error}
              </div>
            )}
            <button className="btn primary lg block" disabled={busy || !email || !password || (mode === "registracija" && !name.trim())} type="submit">
              {mode === "prijava" ? <Lock size={17} /> : <UserPlus size={17} />}
              {busy ? "Preverjam …" : mode === "prijava" ? "Prijava" : "Ustvari račun"}
            </button>
            <button
              type="button"
              className="btn ghost block"
              onClick={() => {
                setMode(mode === "prijava" ? "registracija" : "prijava");
                setError(null);
                setInfo(null);
              }}
            >
              {mode === "prijava" ? "Nimaš računa? Ustvari ga" : "Že imaš račun? Prijavi se"}
            </button>
          </div>
        </form>
      </section>
      </div>
    </div>
  );
}

function CodeStep() {
  const { verifySecondFactor, cancelSecondFactor, notify } = useStore();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await verifySecondFactor(code);
    setBusy(false);
    if (!r.ok) setError(r.message ?? "Koda ni pravilna.");
    else if (r.message) notify(r.message, "info");
  }

  return (
    <div className="auth-shell">
      <div className="auth-window single">
      <section className="auth-form">
        <form className="auth-card" onSubmit={submit} noValidate>
          <span className="round-btn" style={{ width: 48, height: 48, borderRadius: 24 }}><ShieldCheck size={22} /></span>
          <h1>Dvofaktorska prijava</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            {backup ? "Vnesi eno od rezervnih kod (oblika XXXX-XXXX). Vsako lahko uporabiš le enkrat." : "Vnesi 6-mestno kodo iz aplikacije za overjanje (npr. Aegis ali Google Authenticator)."}
          </p>
          <div className="stack" style={{ gap: 14 }}>
            <div className="field">
              <label htmlFor="otp">{backup ? "Rezervna koda" : "Koda"}</label>
              <input
                id="otp"
                className="input otp"
                inputMode={backup ? "text" : "numeric"}
                autoComplete="one-time-code"
                maxLength={backup ? 9 : 6}
                value={code}
                onChange={(e) => { setCode(backup ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, "")); setError(null); }}
                autoFocus
              />
            </div>
            {error && <div className="error-text" role="alert">{error}</div>}
            <button className="btn primary lg block" disabled={busy || (backup ? code.length < 8 : code.length !== 6)} type="submit">
              <Lock size={17} /> {busy ? "Preverjam …" : "Potrdi"}
            </button>
            <div className="row between">
              <button type="button" className="btn ghost sm" onClick={cancelSecondFactor}><ArrowLeft size={14} /> Nazaj</button>
              <button type="button" className="btn ghost sm" onClick={() => { setBackup((b) => !b); setCode(""); setError(null); }}>
                {backup ? "Uporabi kodo iz aplikacije" : "Uporabi rezervno kodo"}
              </button>
            </div>
          </div>
        </form>
      </section>
      </div>
    </div>
  );
}
