// Oblikovanje zneskov in datumov v slovenski obliki (FZ-23).

/** 123456 -> "1.234,56 €" */
export function money(cents: number): string {
  // Intl pri zneskih pod 10.000 ne doda ločila tisočic; FZ-23 zahteva 1.234,56 €.
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  const euros = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  const grouped = String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${grouped},${rest} €`;
}

export function moneySigned(cents: number): string {
  return cents > 0 ? `+${money(cents)}` : money(cents);
}

/**
 * Razčleni vnos uporabnika ("12,5", "1.234,56", "-3", "12.50") v cente brez
 * plavajoče vejice. Vrne null, če vnos ni veljaven.
 */
export function parseAmount(input: string): number | null {
  let s = input.trim().replace(/\s|€/g, "").replace("−", "-");
  if (!s) return null;
  let neg = false;
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  // Zadnje ločilo (vejica ali pika) z 1–2 števkama za njim je decimalno.
  const m = s.match(/^(.*?)(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const intPart = m[1].replace(/[.,]/g, "");
  const frac = (m[2] ?? "").padEnd(2, "0");
  if (!/^\d*$/.test(intPart) || (intPart === "" && !m[2])) return null;
  const cents = parseInt(intPart || "0", 10) * 100 + parseInt(frac || "0", 10);
  return neg ? -cents : cents;
}

/** Cent -> "1234,56" za urejanje v polju. */
export function centsToInput(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** "2026-11-03" -> "3. 11. 2026" */
export function date(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}. ${m}. ${y}`;
}

export function dateTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} ob ${hh}:${mm}`;
}

const MONTHS = [
  "januar", "februar", "marec", "april", "maj", "junij",
  "julij", "avgust", "september", "oktober", "november", "december",
];
const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];

/** "2026-11" -> "November 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = MONTHS[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

export function monthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}`;
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function today(): string {
  return toISODate(new Date());
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function currentMonth(): string {
  return monthOf(today());
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

export function monthDiff(from: string, to: string): number {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return toISODate(new Date(y, m - 1, d + n));
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso.slice(0, 10) + "T00:00:00");
  const b = new Date(toIso.slice(0, 10) + "T00:00:00");
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function uid(prefix = ""): string {
  const r = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}${r}`;
}

/** Slovenska množina: plural(n, "transakcija", "transakciji", "transakcije", "transakcij"). */
export function plural(n: number, one: string, two: string, few: string, many: string): string {
  const m = Math.abs(n) % 100;
  if (m === 1) return one;
  if (m === 2) return two;
  if (m === 3 || m === 4) return few;
  return many;
}

export function txWord(n: number): string {
  return plural(n, "transakcija", "transakciji", "transakcije", "transakcij");
}

export function dayWord(n: number): string {
  return plural(n, "dan", "dneva", "dni", "dni");
}
