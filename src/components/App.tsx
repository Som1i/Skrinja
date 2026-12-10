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
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);

  const go = useCallback((v: ViewId) => {
    setView(v);
    setMoreOpen(false);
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

  const sections = Array.from(new Set(VIEWS.map((v) => v.section)));

  return (
    <UICtx.Provider value={ui}>
      <div className="app">
        <aside className="sidebar" aria-label="Glavna navigacija">
          <div className="brand">
            <div className="brand-mark">
              <Logo size={21} />
            </div>
            <div>
              <div className="brand-name">Skrinja</div>
              <div className="brand-sub">Osebni proračun</div>
            </div>
          </div>
          <button className="btn primary block" onClick={() => openTx()} style={{ marginBottom: 6 }}>
            <Plus size={17} /> Nova transakcija
          </button>
          {sections.map((s) => (
            <nav key={s} aria-label={s}>
              <div className="nav-label">{s}</div>
              {VIEWS.filter((v) => v.section === s).map((v) => (
                <button key={v.id} className="nav-item" aria-current={view === v.id ? "page" : undefined} onClick={() => go(v.id)}>
                  <v.icon size={18} />
                  {v.label}
                  {v.id === "za-pregled" && reviewCount > 0 && <span className="nav-count">{reviewCount}</span>}
                  {v.id === "banke" && expiring > 0 && <span className="nav-count warn">!</span>}
                </button>
              ))}
            </nav>
          ))}
          <div className="sidebar-foot">
            <ThemeSwitch theme={theme} setTheme={setTheme} />
            <div className="user-chip">
              <div className="avatar">{initials(state.user.name)}</div>
              <div className="grow">
                <div style={{ fontWeight: 500, fontSize: 13.5 }}>{state.user.name}</div>
                <div className="muted small">@{state.user.username}</div>
              </div>
              <button className="btn ghost icon sm" onClick={logout} aria-label="Odjava" title="Odjava">
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="brand-mark mobile-only" style={{ width: 32, height: 32, borderRadius: 10 }}>
              <Logo size={18} />
            </div>
            <h1>{current.label}</h1>
            <div className="spacer" />
            <button className="btn icon sm" onClick={() => setScanOpen(true)} aria-label="Skeniraj račun" title="Skeniraj račun">
              <ScanLine size={16} />
            </button>
            <button className="btn icon sm bell" onClick={() => setBellOpen(true)} aria-label={`Obvestila${unread ? ` (${unread} neprebranih)` : ""}`} title="Obvestila">
              <Bell size={16} />
              {unread > 0 && <span className="bell-dot">{unread > 9 ? "9+" : unread}</span>}
            </button>
            <button className="btn sm" onClick={() => openSync()} title="Sinhroniziraj z bankami">
              <RefreshCw size={15} />
              <span className="desktop-only">Sinhroniziraj</span>
            </button>
            <div className="theme-toggle" role="group" aria-label="Tema prikaza">
              <button aria-pressed={!resolvedDark} onClick={() => setTheme("light")} title="Svetla tema">
                <Sun size={15} /> <span className="desktop-only">Svetla</span>
              </button>
              <button aria-pressed={resolvedDark} onClick={() => setTheme("dark")} title="Temna tema">
                <Moon size={15} /> <span className="desktop-only">Temna</span>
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
        </div>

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
              <Plus size={24} />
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

      {moreOpen && (
        <Modal title="Meni" onClose={() => setMoreOpen(false)}>
          <div className="stack" style={{ gap: 4 }}>
            {VIEWS.filter((v) => !["pregled", "proracun", "za-pregled"].includes(v.id)).map((v) => (
              <button key={v.id} className="nav-item" aria-current={view === v.id ? "page" : undefined} onClick={() => go(v.id)}>
                <v.icon size={18} /> {v.label}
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
      <button aria-pressed={theme === "dark"} onClick={() => setTheme("dark")} title="Temna">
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
