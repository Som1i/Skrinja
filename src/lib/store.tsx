"use client";

// Stanje aplikacije. V prototipu so podatki shranjeni v brskalniku (localStorage),
// v različici 1.0 pa jih hrani FastAPI strežnik s SQLite na lastnem strežniku.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { hashPassword } from "./crypto";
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
  login: (username: string, password: string) => Promise<{ ok: boolean; message?: string }>;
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
      const s = saved && saved.version === 1 && saved.user?.passwordHash ? saved : await freshDemo();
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

  const replace = useCallback((next: State) => setState(next), []);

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

  const login = useCallback(
    async (username: string, password: string) => {
      if (!state) return { ok: false, message: "Aplikacija se še nalaga." };
      const now = Date.now();
      if (auth.lockedUntil > now) {
        const min = Math.ceil((auth.lockedUntil - now) / 60_000);
        return { ok: false, message: `Preveč neuspešnih poskusov. Poskusi znova čez ${min} min.` };
      }
      const hash = await hashPassword(password, state.user.salt);
      if (username.trim().toLowerCase() === state.user.username && hash === state.user.passwordHash) {
        setAuth({ loggedIn: true, fails: 0, lockedUntil: 0 });
        return { ok: true };
      }
      const fails = auth.fails + 1;
      if (fails >= MAX_FAILS) {
        setAuth({ loggedIn: false, fails: 0, lockedUntil: now + LOCK_MS });
        return { ok: false, message: "5 neuspešnih poskusov: prijava je zaklenjena za 15 minut." };
      }
      setAuth({ loggedIn: false, fails, lockedUntil: 0 });
      return {
        ok: false,
        message: `Napačno uporabniško ime ali geslo. Preostali poskusi: ${MAX_FAILS - fails}.`,
      };
    },
    [state, auth],
  );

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
        ? { state, ready: true, auth, update, replace, reset, login, logout, changePassword, toasts, notify, dismissToast }
        : null,
    [state, auth, update, replace, reset, login, logout, changePassword, toasts, notify, dismissToast],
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
