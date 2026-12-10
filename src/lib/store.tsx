"use client";

// Stanje aplikacije. Prijava poteka prek Supabase Auth, podatki vsakega uporabnika pa so
// shranjeni v tabeli »budgets« (en zapis JSON na uporabnika, zaščiten s pravili RLS).

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { sha256 } from "./crypto";
import { migrate } from "./migrate";
import { createEmptyState } from "./seed";
import { supabase, supabaseConfigured } from "./supabase";
import { verifyTotp } from "./totp";
import type { State } from "./types";

const TWO_FA_KEY = "skrinja:2fa-ok"; // v tem zavihku je 2FA že opravljena
const SAVE_DELAY = 600;

interface AuthState {
  loggedIn: boolean;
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
  configured: boolean;
  update: (recipe: (draft: State) => void) => void;
  replace: (next: State) => void;
  reset: () => Promise<void>;
  login: (email: string, password: string) => Promise<LoginResult>;
  register: (name: string, email: string, password: string) => Promise<LoginResult>;
  verifySecondFactor: (code: string) => Promise<LoginResult>;
  cancelSecondFactor: () => void;
  logout: () => void;
  verifyPassword: (password: string) => Promise<boolean>;
  changePassword: (oldPw: string, newPw: string) => Promise<boolean>;
  toasts: Toast[];
  notify: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
}

const Ctx = createContext<Store | null>(null);
let toastSeq = 0;

// Nadomestno stanje, dokler uporabnik ni prijavljen (prijavni zaslon ga ne bere).
const EMPTY = createEmptyState("", "");

const AUTH_MESSAGES: Record<string, string> = {
  "Invalid login credentials": "Napačen e-poštni naslov ali geslo.",
  "Email not confirmed": "E-poštni naslov še ni potrjen. Klikni povezavo v sporočilu, ki si ga prejel.",
  "User already registered": "Uporabnik s tem e-poštnim naslovom že obstaja.",
};
const authMessage = (m: string) => AUTH_MESSAGES[m] ?? (/rate limit/i.test(m) ? "Preveč poskusov. Poskusi znova čez nekaj minut." : m);

/** Naloži podatke uporabnika ali ustvari prazen zapis ob prvi prijavi. */
async function loadState(session: Session): Promise<State> {
  const { data, error } = await supabase.from("budgets").select("data").eq("user_id", session.user.id).maybeSingle();
  if (error) throw error;
  if (data?.data) return migrate(data.data as State);
  const name = (session.user.user_metadata?.name as string | undefined) ?? session.user.email?.split("@")[0] ?? "";
  const fresh = createEmptyState(name, session.user.email ?? "");
  const ins = await supabase.from("budgets").insert({ user_id: session.user.id, data: fresh });
  if (ins.error) throw ins.error;
  return fresh;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [auth, setAuth] = useState<AuthState>({ loggedIn: false });
  const [booting, setBooting] = useState(supabaseConfigured);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const userId = useRef<string | null>(null);
  const loadedRef = useRef(false); // ne shranjuj takoj po nalaganju

  const notify = useCallback((message: string, kind: Toast["kind"] = "ok") => {
    const id = ++toastSeq;
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  /** Po uspešnem geslu: naloži podatke in po potrebi zahtevaj 2FA. */
  const enter = useCallback(async (session: Session): Promise<LoginResult> => {
    const s = await loadState(session);
    userId.current = session.user.id;
    loadedRef.current = false;
    setState(s);
    if (s.user.totp && sessionStorage.getItem(TWO_FA_KEY) !== session.user.id) {
      setAuth({ loggedIn: false, pending2fa: true });
      return { ok: false, needCode: true };
    }
    setAuth({ loggedIn: true });
    return { ok: true };
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      try {
        if (alive && data.session) await enter(data.session);
      } catch {
        if (alive) notify("Podatkov ni bilo mogoče naložiti. Preveri povezavo.", "napaka");
      } finally {
        if (alive) setBooting(false);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        userId.current = null;
        setState(null);
        setAuth({ loggedIn: false });
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [enter, notify]);

  // Shranjevanje v Supabase z zamikom, da ne pošiljamo vsakega pritiska tipke.
  useEffect(() => {
    if (!state || !userId.current) return;
    if (!loadedRef.current) {
      loadedRef.current = true;
      return;
    }
    const id = userId.current;
    const t = setTimeout(async () => {
      const { error } = await supabase.from("budgets").upsert({ user_id: id, data: state, updated_at: new Date().toISOString() });
      if (error) notify("Spremembe niso shranjene. Preveri povezavo.", "napaka");
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [state, notify]);

  const update = useCallback((recipe: (draft: State) => void) => {
    setState((prev) => {
      if (!prev) return prev;
      const draft = structuredClone(prev);
      recipe(draft);
      return draft;
    });
  }, []);

  // Obnovljena varnostna kopija obdrži identiteto prijavljenega uporabnika.
  const replace = useCallback(
    (next: State) => setState((prev) => ({ ...migrate(next), user: { ...next.user, username: prev?.user.username ?? next.user.username } })),
    [],
  );

  const reset = useCallback(async () => {
    setState((prev) => createEmptyState(prev?.user.name ?? "", prev?.user.username ?? ""));
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<LoginResult> => {
      if (!supabaseConfigured) return { ok: false, message: "Povezava z bazo ni nastavljena." };
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session) return { ok: false, message: authMessage(error?.message ?? "Prijava ni uspela.") };
      try {
        return await enter(data.session);
      } catch {
        return { ok: false, message: "Podatkov ni bilo mogoče naložiti." };
      }
    },
    [enter],
  );

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<LoginResult> => {
      if (!supabaseConfigured) return { ok: false, message: "Povezava z bazo ni nastavljena." };
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } });
      if (error) return { ok: false, message: authMessage(error.message) };
      if (!data.session) return { ok: true, message: "Račun je ustvarjen. Potrdi e-poštni naslov s povezavo v sporočilu, nato se prijavi." };
      try {
        return await enter(data.session);
      } catch {
        return { ok: false, message: "Podatkov ni bilo mogoče naložiti." };
      }
    },
    [enter],
  );

  const verifySecondFactor = useCallback(
    async (code: string): Promise<LoginResult> => {
      if (!state?.user.totp || !auth.pending2fa) return { ok: false, message: "Najprej vnesi geslo." };
      const pass = () => {
        sessionStorage.setItem(TWO_FA_KEY, userId.current ?? "");
        setAuth({ loggedIn: true });
      };
      const clean = code.replace(/\s/g, "");
      if (/^\d{6}$/.test(clean) && (await verifyTotp(state.user.totp.secret, clean))) {
        pass();
        return { ok: true };
      }
      // Rezervna koda: enkratna, shranjena le kot zgoščena vrednost.
      const h = await sha256(clean.toUpperCase().replace(/-/g, ""));
      if (state.user.totp.backupHashes.includes(h)) {
        update((d) => {
          d.user.totp!.backupHashes = d.user.totp!.backupHashes.filter((x) => x !== h);
        });
        pass();
        return { ok: true, message: "Uporabljena je bila rezervna koda. Vsako je mogoče uporabiti le enkrat." };
      }
      return { ok: false, message: "Koda ni pravilna." };
    },
    [state, auth, update],
  );

  const logout = useCallback(() => {
    sessionStorage.removeItem(TWO_FA_KEY);
    void supabase.auth.signOut();
  }, []);

  const cancelSecondFactor = logout;

  const verifyPassword = useCallback(
    async (password: string) => {
      if (!state) return false;
      const { error } = await supabase.auth.signInWithPassword({ email: state.user.username, password });
      return !error;
    },
    [state],
  );

  const changePassword = useCallback(
    async (oldPw: string, newPw: string) => {
      if (!(await verifyPassword(oldPw))) return false;
      const { error } = await supabase.auth.updateUser({ password: newPw });
      return !error;
    },
    [verifyPassword],
  );

  const value = useMemo<Store>(
    () => ({
      state: state ?? EMPTY,
      ready: !booting,
      auth,
      configured: supabaseConfigured,
      update,
      replace,
      reset,
      login,
      register,
      verifySecondFactor,
      cancelSecondFactor,
      logout,
      verifyPassword,
      changePassword,
      toasts,
      notify,
      dismissToast,
    }),
    [state, booting, auth, update, replace, reset, login, register, verifySecondFactor, cancelSecondFactor, logout, verifyPassword, changePassword, toasts, notify, dismissToast],
  );

  if (booting) {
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
