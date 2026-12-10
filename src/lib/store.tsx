"use client";

// Stanje aplikacije. V prototipu so podatki shranjeni v brskalniku (localStorage),
// v različici 1.0 pa jih hrani FastAPI strežnik s SQLite na lastnem strežniku.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { hashPassword, sha256 } from "./crypto";
import { migrate } from "./migrate";
import { verifyTotp } from "./totp";
import { DEMO_PASSWORD, createDemoState } from "./seed";
import type { State } from "./types";

const DATA_KEY = "skrinja:data:v1";
const AUTH_KEY = "skrinja:auth:v1";
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;

interface AuthState {
  loggedIn: boolean;
  fails: number;
  lockedUntil: number;
  pending2fa?: boolean; // geslo je pravilno, čaka se koda TOTP
}

export interface LoginResult {
  ok: boolean;
  message?: string;
  needCode?: boolean;
}

export interface Toast {
  id: number;
  message: string;
  kind: "ok" | "napaka" | "info";
}

interface Store {
  state: State;
  ready: boolean;
  auth: AuthState;
  update: (recipe: (draft: State) => void) => void;
  replace: (next: State) => void;
  reset: () => Promise<void>;
  login: (username: string, password: string) => Promise<LoginResult>;
  verifySecondFactor: (code: string) => Promise<LoginResult>;
  cancelSecondFactor: () => void;
  logout: () => void;
  changePassword: (oldPw: string, newPw: string) => Promise<boolean>;
  toasts: Toast[];
  notify: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
}

const Ctx = createContext<Store | null>(null);
let toastSeq = 0;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Zasebno okno ali poln pomnilnik – aplikacija deluje naprej v pomnilniku.
  }
}

async function freshDemo(): Promise<State> {
  const s = createDemoState();
  s.user.passwordHash = await hashPassword(DEMO_PASSWORD, s.user.salt);
  return s;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [auth, setAuth] = useState<AuthState>({ loggedIn: false, fails: 0, lockedUntil: 0 });
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = read<State>(DATA_KEY);
      const s = saved && saved.version === 1 && saved.user?.passwordHash ? migrate(saved) : await freshDemo();
      const a = read<AuthState>(AUTH_KEY) ?? { loggedIn: false, fails: 0, lockedUntil: 0 };
      if (!alive) return;
      setState(s);
      setAuth(a);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (state) write(DATA_KEY, state);
  }, [state]);

  useEffect(() => {
    // Šele po nalaganju, sicer bi začetno stanje prepisalo shranjeno prijavo.
    if (state) write(AUTH_KEY, auth);
  }, [auth, state]);

  const update = useCallback((recipe: (draft: State) => void) => {
    setState((prev) => {
      if (!prev) return prev;
      const draft = structuredClone(prev);
      recipe(draft);
      return draft;
    });
  }, []);

  const replace = useCallback((next: State) => setState(migrate(next)), []);

  const reset = useCallback(async () => {
    const s = await freshDemo();
    setState(s);
  }, []);

  const notify = useCallback((message: string, kind: Toast["kind"] = "ok") => {
    const id = ++toastSeq;
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const registerFail = useCallback(
    (now: number, label: string) => {
      const fails = auth.fails + 1;
      if (fails >= MAX_FAILS) {
        setAuth({ loggedIn: false, fails: 0, lockedUntil: now + LOCK_MS });
        return { ok: false, message: "5 neuspešnih poskusov: prijava je zaklenjena za 15 minut." };
      }
      setAuth((a) => ({ ...a, loggedIn: false, fails, lockedUntil: 0 }));
      return { ok: false, message: `${label} Preostali poskusi: ${MAX_FAILS - fails}.` };
    },
    [auth.fails],
  );

  const login = useCallback(
    async (username: string, password: string): Promise<LoginResult> => {
      if (!state) return { ok: false, message: "Aplikacija se še nalaga." };
      const now = Date.now();
      if (auth.lockedUntil > now) {
        const min = Math.ceil((auth.lockedUntil - now) / 60_000);
        return { ok: false, message: `Preveč neuspešnih poskusov. Poskusi znova čez ${min} min.` };
      }
      const hash = await hashPassword(password, state.user.salt);
      if (username.trim().toLowerCase() === state.user.username && hash === state.user.passwordHash) {
        // Z vklopljeno 2FA je potreben še drugi korak (FZ-34).
        if (state.user.totp) {
          setAuth((a) => ({ ...a, pending2fa: true }));
          return { ok: false, needCode: true };
        }
        setAuth({ loggedIn: true, fails: 0, lockedUntil: 0 });
        return { ok: true };
      }
      return registerFail(now, "Napačno uporabniško ime ali geslo.");
    },
    [state, auth, registerFail],
  );

  const verifySecondFactor = useCallback(
    async (code: string): Promise<LoginResult> => {
      if (!state?.user.totp || !auth.pending2fa) return { ok: false, message: "Najprej vnesi geslo." };
      const now = Date.now();
      if (auth.lockedUntil > now) {
        return { ok: false, message: "Preveč neuspešnih poskusov. Prijava je začasno zaklenjena." };
      }
      const clean = code.replace(/\s/g, "");
      if (/^\d{6}$/.test(clean) && (await verifyTotp(state.user.totp.secret, clean))) {
        setAuth({ loggedIn: true, fails: 0, lockedUntil: 0 });
        return { ok: true };
      }
      // Rezervna koda: enkratna, shranjena le kot zgoščena vrednost.
      const h = await sha256(clean.toUpperCase().replace(/-/g, ""));
      if (state.user.totp.backupHashes.includes(h)) {
        update((d) => {
          d.user.totp!.backupHashes = d.user.totp!.backupHashes.filter((x) => x !== h);
        });
        setAuth({ loggedIn: true, fails: 0, lockedUntil: 0 });
        return { ok: true, message: "Uporabljena je bila rezervna koda. Vsako je mogoče uporabiti le enkrat." };
      }
      const r = registerFail(now, "Koda ni pravilna.");
      setAuth((a) => ({ ...a, pending2fa: a.lockedUntil > now ? false : true }));
      return r;
    },
    [state, auth, registerFail, update],
  );

  const cancelSecondFactor = useCallback(() => setAuth((a) => ({ ...a, pending2fa: false })), []);

  const logout = useCallback(() => setAuth({ loggedIn: false, fails: 0, lockedUntil: 0 }), []);

  const changePassword = useCallback(
    async (oldPw: string, newPw: string) => {
      if (!state) return false;
      const oldHash = await hashPassword(oldPw, state.user.salt);
      if (oldHash !== state.user.passwordHash) return false;
      const newHash = await hashPassword(newPw, state.user.salt);
      update((d) => {
        d.user.passwordHash = newHash;
      });
      return true;
    },
    [state, update],
  );

  const value = useMemo<Store | null>(
    () =>
      state
        ? { state, ready: true, auth, update, replace, reset, login, verifySecondFactor, cancelSecondFactor, logout, changePassword, toasts, notify, dismissToast }
        : null,
    [state, auth, update, replace, reset, login, verifySecondFactor, cancelSecondFactor, logout, changePassword, toasts, notify, dismissToast],
  );

  if (!value) {
    return (
      <div className="boot" aria-busy="true">
        <div className="boot-logo" />
      </div>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore zunaj StoreProvider");
  return s;
}
