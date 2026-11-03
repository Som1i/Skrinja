"use client";

import { Eye, EyeOff, KeyRound, Landmark, Lock, Server, Wallet } from "lucide-react";
import { useState } from "react";
import { DEMO_PASSWORD, DEMO_USERNAME } from "@/lib/seed";
import { useStore } from "@/lib/store";
import { Logo } from "./ui";

export default function LoginView() {
  const { login } = useStore();
  const [username, setUsername] = useState(DEMO_USERNAME);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await login(username, password);
    setBusy(false);
    if (!r.ok) setError(r.message ?? "Prijava ni uspela.");
  }

  return (
    <div className="auth">
      <section className="auth-art" aria-hidden="true">
        <div className="row" style={{ gap: 12 }}>
          <div className="brand-mark" style={{ width: 42, height: 42 }}>
            <Logo size={24} />
          </div>
          <div style={{ fontWeight: 700, fontSize: 20 }}>Skrinja</div>
        </div>
        <div>
          <h2>Vsak evro dobi svojo nalogo.</h2>
          <p>
            Osebni proračun po metodi ničelnega proračuna, s samodejnim uvozom transakcij iz slovenskih bank. Podatki
            ostanejo na tvojem strežniku.
          </p>
          <div className="auth-feats">
            <div className="auth-feat">
              <Wallet size={20} />
              <span>Ničelni proračun: razporedi ves denar po kategorijah</span>
            </div>
            <div className="auth-feat">
              <Landmark size={20} />
              <span>OTP banka in NLB prek PSD2 ali uvoz CSV</span>
            </div>
            <div className="auth-feat">
              <Server size={20} />
              <span>Lokalno gostovanje, brez naročnine in brez oblaka</span>
            </div>
          </div>
        </div>
        <div style={{ opacity: 0.6, fontSize: 13 }}>Prototip · Timotej Somer · 2026</div>
      </section>

      <section className="auth-form">
        <form className="auth-card" onSubmit={submit} noValidate>
          <div className="brand-mark" style={{ width: 48, height: 48, borderRadius: 14 }}>
            <Logo size={26} />
          </div>
          <h1>Prijava v Skrinjo</h1>
          <p className="muted" style={{ marginTop: 0 }}>Do podatkov je dostop le po prijavi.</p>

          <div className="banner info" style={{ margin: "18px 0" }}>
            <KeyRound size={18} />
            <div className="small">
              <strong>Demo dostop:</strong> uporabnik <span className="kbd">{DEMO_USERNAME}</span>, geslo{" "}
              <span className="kbd">{DEMO_PASSWORD}</span>
            </div>
          </div>

          <div className="stack" style={{ gap: 14 }}>
            <div className="field">
              <label htmlFor="u">Uporabniško ime</label>
              <input id="u" className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="p">Geslo</label>
              <div style={{ position: "relative" }}>
                <input
                  id="p"
                  className="input"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                  style={{ paddingRight: 44 }}
                />
                <button
                  type="button"
                  className="btn ghost icon sm"
                  style={{ position: "absolute", right: 4, top: 4 }}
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
            <button className="btn primary lg block" disabled={busy} type="submit">
              <Lock size={17} /> {busy ? "Preverjam …" : "Prijava"}
            </button>
            <p className="muted small" style={{ margin: 0 }}>
              Po 5 neuspešnih poskusih se prijava zaklene za 15 minut. Geslo je shranjeno le kot zgoščena vrednost.
            </p>
          </div>
        </form>
      </section>
    </div>
  );
}
