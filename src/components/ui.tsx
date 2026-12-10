"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { money } from "@/lib/format";
import { useStore } from "@/lib/store";
import { INCOME, type State } from "@/lib/types";

/** Znak Skrinje: polna skrinja z zaobljenim pokrovom, režo in ključavnico. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M6 30c0-13 9-21 26-21s26 8 26 21v15c0 6-4 10-10 10H16C10 55 6 51 6 45z" />
      <rect x="6" y="28" width="52" height="5" fill="var(--logo-cut, #050507)" />
      <rect x="26" y="24" width="12" height="15" rx="4" fill="var(--logo-cut, #050507)" />
      <rect x="30" y="29" width="4" height="6" rx="2" fill="currentColor" />
    </svg>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  icon,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  icon?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>("[autofocus], input, select, textarea, button:not(.modal-x)");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && el) {
        const items = Array.from(
          el.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])"),
        ).filter((x) => !x.hasAttribute("disabled"));
        if (!items.length) return;
        const a = items[0];
        const b = items[items.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          b.focus();
        } else if (!e.shiftKey && document.activeElement === b) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          {icon}
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn ghost icon sm modal-x" onClick={onClose} aria-label="Zapri">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function AmountPill({ cents, warn }: { cents: number; warn?: boolean }) {
  const cls = cents < 0 ? "neg" : warn ? "warn" : cents > 0 ? "pos" : "zero";
  return <span className={`amount-pill num ${cls}`}>{money(cents)}</span>;
}

export function Money({ cents, colored, signed }: { cents: number; colored?: boolean; signed?: boolean }) {
  const cls = colored ? (cents < 0 ? "neg" : cents > 0 ? "pos" : "muted") : "";
  return <span className={`num ${cls}`}>{signed && cents > 0 ? "+" : ""}{money(cents)}</span>;
}

/** Podpis: znesek z utišanimi centi, npr. 1.364<span>,00 €</span>. */
export function Figure({ cents, signed, className = "" }: { cents: number; signed?: boolean; className?: string }) {
  const s = money(cents);
  const i = s.lastIndexOf(",");
  return (
    <span className={`figure ${className}`}>
      {signed && cents > 0 ? "+" : ""}
      {s.slice(0, i)}
      <span className="cents">{s.slice(i)}</span>
    </span>
  );
}

export function Empty({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.kind === "ok" ? <CheckCircle2 size={18} /> : t.kind === "napaka" ? <AlertTriangle size={18} /> : <Info size={18} />}
          <span className="grow">{t.message}</span>
          <button className="btn ghost icon sm" onClick={() => dismissToast(t.id)} aria-label="Zapri obvestilo">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function CategorySelect({
  state,
  value,
  onChange,
  id,
  allowNone = true,
  includeIncome = true,
  exclude,
  ariaLabel,
  className = "select",
}: {
  state: State;
  value: string | null;
  onChange: (v: string | null) => void;
  id?: string;
  allowNone?: boolean;
  includeIncome?: boolean;
  exclude?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      className={className}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      {allowNone && <option value="">— Brez kategorije —</option>}
      {includeIncome && <option value={INCOME}>Prejemki (Še za razporeditev)</option>}
      {state.groups.map((g) => (
        <optgroup key={g.id} label={g.name}>
          {state.categories
            .filter((c) => c.groupId === g.id && !c.hidden && c.id !== exclude)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

export function categoryName(state: State, id: string | null): string {
  if (id === INCOME) return "Prejemki";
  if (!id) return "Brez kategorije";
  return state.categories.find((c) => c.id === id)?.name ?? "Izbrisana kategorija";
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />
  );
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

const BANK_COLORS: Record<string, string> = {
  "OTP banka": "#3f7a4a",
  NLB: "#2b4a7e",
  "Delavska hranilnica": "#8a5a1e",
  "Intesa Sanpaolo": "#2b6b66",
};

export function BankBadge({ bank }: { bank: string }) {
  const short = bank === "OTP banka" ? "OTP" : bank === "Delavska hranilnica" ? "DH" : bank === "Intesa Sanpaolo" ? "IS" : bank;
  return (
    <span className="bank-logo" style={{ background: BANK_COLORS[bank] ?? "var(--surface-3)" }} aria-hidden="true">
      {short}
    </span>
  );
}

export function download(filename: string, content: string, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
