"use client";

import {
  ArrowLeftRight,
  BarChart3,
  FileUp,
  Inbox,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Wallet,
  WandSparkles,
  Bot,
  Repeat,
  TrendingUp,
  Bell,
  ScanLine,
  X,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { collectNew, showBrowserNotification } from "@/lib/notifications";
import { consentDaysLeft } from "@/lib/bank";
import { StoreProvider, useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import LoginView from "./LoginView";
import NotificationsModal from "./NotificationsModal";
import ReceiptScan from "./ReceiptScan";
import SyncModal from "./SyncModal";
import TransactionForm from "./TransactionForm";
import { Logo, Modal, Toasts, initials } from "./ui";
import AccountsView from "./views/AccountsView";
import AssistantView from "./views/AssistantView";
import ForecastView from "./views/ForecastView";
import SubscriptionsView from "./views/SubscriptionsView";
import BanksView from "./views/BanksView";
import BudgetView from "./views/BudgetView";
import DashboardView from "./views/DashboardView";
import ImportView from "./views/ImportView";
import ReportsView from "./views/ReportsView";
import ReviewView from "./views/ReviewView";
import RulesView from "./views/RulesView";
import SettingsView from "./views/SettingsView";
import TransactionsView from "./views/TransactionsView";

export type ViewId =
  | "pregled"
  | "proracun"
  | "transakcije"
  | "za-pregled"
  | "racuni"
  | "banke"
  | "uvoz"
  | "pravila"
  | "porocila"
  | "pomocnik"
  | "narocnine"
  | "napoved"
  | "nastavitve";

const VIEWS: { id: ViewId; label: string; icon: React.ComponentType<{ size?: number }>; section: string }[] = [
  { id: "pregled", label: "Pregled", icon: LayoutDashboard, section: "Proračun" },
  { id: "proracun", label: "Proračun", icon: Wallet, section: "Proračun" },
  { id: "transakcije", label: "Transakcije", icon: ArrowLeftRight, section: "Proračun" },
  { id: "za-pregled", label: "Za pregled", icon: Inbox, section: "Proračun" },
  { id: "porocila", label: "Poročila", icon: BarChart3, section: "Proračun" },
  { id: "pomocnik", label: "AI pomočnik", icon: Bot, section: "Pametno" },
  { id: "narocnine", label: "Naročnine", icon: Repeat, section: "Pametno" },
  { id: "napoved", label: "Napoved stanja", icon: TrendingUp, section: "Pametno" },
  { id: "racuni", label: "Računi", icon: Landmark, section: "Denar" },
  { id: "banke", label: "Bančne povezave", icon: RefreshCw, section: "Denar" },
  { id: "uvoz", label: "Uvoz CSV", icon: FileUp, section: "Denar" },
  { id: "pravila", label: "Pravila", icon: WandSparkles, section: "Denar" },
  { id: "nastavitve", label: "Nastavitve", icon: Settings, section: "Sistem" },
];

export type Theme = "dark" | "light" | "system";

interface UI {
  view: ViewId;
  go: (v: ViewId) => void;
  openTx: (tx?: Transaction | null, preset?: Partial<Transaction>) => void;
  openSync: (connectionId?: string) => void;
  openScan: () => void;
  /** Prikaže izbrane transakcije (npr. upoštevane v odgovoru AI pomočnika). */
  showTransactions: (ids: string[], label: string) => void;
  txFilter: { ids: string[]; label: string } | null;
  clearTxFilter: () => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}

const UICtx = createContext<UI | null>(null);
export const useUI = () => useContext(UICtx)!;

function applyTheme(t: Theme) {
  const resolved = t === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : t;
  document.documentElement.dataset.theme = resolved;
}

function readView(): ViewId {
  if (typeof location === "undefined") return "pregled";
  const h = location.hash.replace("#", "") as ViewId;
  return VIEWS.some((v) => v.id === h) ? h : "pregled";
}

function readTheme(): Theme {
  try {
    return (localStorage.getItem("skrinja:theme") as Theme) || "dark";
  } catch {
    return "dark";
  }
}

export default function App() {
  return (
    <StoreProvider>
      <Gate />
      <Toasts />
    </StoreProvider>
  );
}

function Gate() {
  const { auth } = useStore();
  if (!auth.loggedIn) return <LoginView />;
  return <Shell />;
}

function Shell() {
  const { state, logout, update } = useStore();
  // Shell se izriše šele na odjemalcu (po nalaganju shrambe), zato lahko beremo URL in brskalnik.
  const [view, setView] = useState<ViewId>(readView);
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [txModal, setTxModal] = useState<{ tx: Transaction | null; preset?: Partial<Transaction> } | null>(null);
  const [sync, setSync] = useState<{ connectionId?: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [txFilter, setTxFilter] = useState<{ ids: string[]; label: string } | null>(null);

  // Obvestila (FZ-32): ob vsaki spremembi podatkov preveri, ali je nastal nov dogodek.
  useEffect(() => {
    const fresh = collectNew(state);
    if (!fresh.length) return;
    update((d) => {
      // Učinek se lahko izvede dvakrat, preden se stanje osveži: preveri ključe še enkrat.
      const have = new Set(d.notifications.map((n) => n.key));
      d.notifications = [...fresh.filter((n) => !have.has(n.key)), ...d.notifications].slice(0, 50);
    });
    fresh.forEach(showBrowserNotification);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.transactions, state.connections, state.assignments, state.notificationSettings, state.subscriptionDecisions]);

  useEffect(() => {
    const onHash = () => {
      setView(readView());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!aiOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".overlay") && setAiOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [aiOpen]);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);

  const go = useCallback((v: ViewId) => {
    setView(v);
    setMoreOpen(false);
    setAiOpen(false);
    if (location.hash !== `#${v}`) history.pushState(null, "", `#${v}`);
    window.scrollTo({ top: 0 });
  }, []);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem("skrinja:theme", t);
    } catch {}
    applyTheme(t);
  }, []);

  const openTx = useCallback((tx?: Transaction | null, preset?: Partial<Transaction>) => setTxModal({ tx: tx ?? null, preset }), []);
  const openSync = useCallback((connectionId?: string) => setSync({ connectionId }), []);

  const reviewCount = state.transactions.filter((t) => t.status === "nova").length;
  const expiring = state.connections.filter((c) => consentDaysLeft(c) <= 7).length;
  const resolvedDark = theme === "dark" || (theme === "system" && typeof document !== "undefined" && document.documentElement.dataset.theme === "dark");
  const current = VIEWS.find((v) => v.id === view)!;

  const showTransactions = useCallback(
    (ids: string[], label: string) => {
      setTxFilter({ ids, label });
      go("transakcije");
    },
    [go],
  );
  const unread = state.notifications.filter((n) => !n.read).length;

  const ui: UI = {
    view,
    go,
    openTx,
    openSync,
    openScan: () => setScanOpen(true),
    showTransactions,
    txFilter,
    clearTxFilter: () => setTxFilter(null),
    theme,
    setTheme,
  };

  const MAIN: ViewId[] = ["pregled", "proracun", "transakcije", "za-pregled", "porocila", "racuni"];
  const inMore = !MAIN.includes(view);

  return (
    <UICtx.Provider value={ui}>
      <div className="app">
        <header className="topbar">
          <div className="tb-left">
            <button className="brand" onClick={() => go("pregled")} aria-label="Skrinja – pregled">
              <span className="brand-mark"><Logo size={28} /></span>
              <span className="brand-name">Skrinja</span>
            </button>
          </div>
          <nav className="pillnav" aria-label="Glavna navigacija">
            {MAIN.map((id) => {
              const v = VIEWS.find((x) => x.id === id)!;
              return (
                <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => go(id)} title={v.label}>
                  <v.icon size={16} />
                  <span className="lbl">{v.label}</span>
                  {id === "za-pregled" && reviewCount > 0 && <span className="count">{reviewCount}</span>}
                </button>
              );
            })}
            <button aria-current={inMore ? "page" : undefined} onClick={() => setMoreOpen(true)} title="Več">
              <Menu size={16} />
              <span className="lbl">{inMore ? current.label : "Več"}</span>
              {expiring > 0 && <span className="warn-dot" aria-label="Soglasje za banko poteka" />}
            </button>
          </nav>
          <div className="tb-right">
            <button className="circle-btn primary desktop-only" onClick={() => openTx()} aria-label="Nova transakcija" title="Nova transakcija">
              <Plus />
            </button>
            <button className="circle-btn desktop-only" onClick={() => setScanOpen(true)} aria-label="Skeniraj račun" title="Skeniraj račun">
              <ScanLine />
            </button>
            <button className="circle-btn" onClick={() => setBellOpen(true)} aria-label={`Obvestila${unread ? ` (${unread} neprebranih)` : ""}`} title="Obvestila">
              <Bell />
              {unread > 0 && <span className="bell-dot">{unread > 9 ? "9+" : unread}</span>}
            </button>
            <button className="circle-btn desktop-only" onClick={() => openSync()} aria-label="Sinhroniziraj z bankami" title="Sinhroniziraj z bankami">
              <RefreshCw />
            </button>
            <div className="theme-toggle" role="group" aria-label="Tema prikaza">
              <button aria-pressed={!resolvedDark} onClick={() => setTheme("light")} aria-label="Svetla tema" title="Svetla tema">
                <Sun />
              </button>
              <button aria-pressed={resolvedDark} onClick={() => setTheme("dark")} aria-label="Temna tema" title="Temna tema">
                <Moon />
              </button>
            </div>
            <button className="avatar" onClick={() => setMoreOpen(true)} aria-label={`${state.user.name} – meni`} title={state.user.name}>
              {initials(state.user.name)}
            </button>
          </div>
        </header>

        <main className="content" id="vsebina">
          {view === "pregled" && <DashboardView />}
          {view === "proracun" && <BudgetView />}
          {view === "transakcije" && <TransactionsView />}
          {view === "za-pregled" && <ReviewView />}
          {view === "racuni" && <AccountsView />}
          {view === "banke" && <BanksView />}
          {view === "uvoz" && <ImportView />}
          {view === "pravila" && <RulesView />}
          {view === "porocila" && <ReportsView />}
          {view === "pomocnik" && <AssistantView />}
          {view === "narocnine" && <SubscriptionsView />}
          {view === "napoved" && <ForecastView />}
          {view === "nastavitve" && <SettingsView />}
        </main>

        <nav className="bottom-nav" aria-label="Mobilna navigacija">
          <button aria-current={view === "pregled" ? "page" : undefined} onClick={() => go("pregled")}>
            <LayoutDashboard size={20} />
            Pregled
          </button>
          <button aria-current={view === "proracun" ? "page" : undefined} onClick={() => go("proracun")}>
            <Wallet size={20} />
            Proračun
          </button>
          <button onClick={() => openTx()} aria-label="Nova transakcija">
            <span className="fab">
              <Plus size={22} />
            </span>
          </button>
          <button aria-current={view === "za-pregled" ? "page" : undefined} onClick={() => go("za-pregled")}>
            {reviewCount > 0 && <span className="dot">{reviewCount}</span>}
            <Inbox size={20} />
            Za pregled
          </button>
          <button aria-current={!["pregled", "proracun", "za-pregled"].includes(view) ? "page" : undefined} onClick={() => setMoreOpen(true)}>
            <Menu size={20} />
            Več
          </button>
        </nav>
      </div>

      {view !== "pomocnik" && (
        <>
          {aiOpen && (
            <section className="ai-panel" aria-label="AI pomočnik">
              <div className="ai-panel-head">
                <span className="assistant-avatar"><Bot size={16} /></span>
                <strong className="grow" style={{ fontWeight: 500 }}>AI pomočnik</strong>
                <button className="btn ghost sm" onClick={() => go("pomocnik")}>Zgodovina</button>
                <button className="btn ghost icon sm" onClick={() => setAiOpen(false)} aria-label="Zapri AI pomočnika">
                  <X size={16} />
                </button>
              </div>
              <AssistantView compact />
            </section>
          )}
          <button className="ai-fab" onClick={() => setAiOpen((o) => !o)} aria-expanded={aiOpen} aria-label="AI pomočnik">
            <span className="ai-dot"><Bot size={18} /></span>
            <span className="ai-label">Vprašaj AI</span>
          </button>
        </>
      )}

      {moreOpen && (
        <Modal title="Meni" onClose={() => setMoreOpen(false)}>
          <div className="stack" style={{ gap: 4 }}>
            <div className="row" style={{ gap: 12, padding: "4px 12px 12px" }}>
              <div className="avatar" aria-hidden="true">{initials(state.user.name)}</div>
              <div className="grow">
                <div>{state.user.name}</div>
                <div className="muted small">@{state.user.username}</div>
              </div>
            </div>
            <button className="nav-item mobile-only" onClick={() => { setMoreOpen(false); setScanOpen(true); }}>
              <ScanLine size={18} /> Skeniraj račun
            </button>
            <button className="nav-item mobile-only" onClick={() => { setMoreOpen(false); openSync(); }}>
              <RefreshCw size={18} /> Sinhroniziraj z bankami
            </button>
            {VIEWS.filter((v) => !["pregled", "proracun", "za-pregled"].includes(v.id)).map((v) => (
              <button key={v.id} className="nav-item" aria-current={view === v.id ? "page" : undefined} onClick={() => go(v.id)}>
                <v.icon size={18} /> {v.label}
                {v.id === "banke" && expiring > 0 && <span className="warn-dot" style={{ position: "static", marginLeft: "auto" }} />}
              </button>
            ))}
            <div className="divider" />
            <div className="row between" style={{ padding: "8px 4px" }}>
              <span className="small muted">Tema</span>
              <ThemeSwitch theme={theme} setTheme={setTheme} />
            </div>
            <button className="nav-item" onClick={logout}>
              <LogOut size={18} /> Odjava
            </button>
          </div>
        </Modal>
      )}

      {txModal && <TransactionForm tx={txModal.tx} preset={txModal.preset} onClose={() => setTxModal(null)} />}
      {scanOpen && (
        <ReceiptScan
          onClose={() => setScanOpen(false)}
          onResult={(preset) => {
            setScanOpen(false);
            openTx(null, preset);
          }}
        />
      )}
      {bellOpen && <NotificationsModal onClose={() => setBellOpen(false)} />}
      {sync && <SyncModal connectionId={sync.connectionId} onClose={() => setSync(null)} />}
    </UICtx.Provider>
  );
}

export function ThemeSwitch({ theme, setTheme }: { theme: Theme; setTheme: (t: Theme) => void }) {
  return (
    <div className="seg" role="group" aria-label="Tema">
      <button aria-pressed={theme === "dark"} onClick={() => setTheme("dark")} title="Temna tema">
        <Moon size={14} /> Temna
      </button>
      <button aria-pressed={theme === "light"} onClick={() => setTheme("light")} title="Svetla">
        <Sun size={14} /> Svetla
      </button>
      <button aria-pressed={theme === "system"} onClick={() => setTheme("system")} title="Po sistemu">
        <Sparkles size={14} /> Auto
      </button>
    </div>
  );
}
