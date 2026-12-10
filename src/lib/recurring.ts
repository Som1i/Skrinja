// Zaznavanje ponavljajočih se plačil in naročnin (FZ-30) ter napoved stanja (FZ-31).
// Zaznava: isti prejemnik, podoben znesek (±12 %) in reden razmik (tedensko, mesečno, letno).

import { accountBalance } from "./budget";
import { addDays, daysBetween, today } from "./format";
import { INCOME, type State, type Transaction } from "./types";

export type Frequency = "tedensko" | "mesecno" | "letno";

export interface Recurring {
  key: string;
  payee: string;
  amount: number; // zadnji znesek (centi, predznačen)
  frequency: Frequency;
  intervalDays: number;
  lastDate: string;
  nextDate: string;
  annualCost: number; // centi, pozitivno
  txIds: string[];
  categoryId: string | null;
  income: boolean;
  status: "zaznana" | "potrjena" | "zavrnjena";
  increase?: { from: number; to: number }; // povišanje zneska
}

const FREQ: { f: Frequency; min: number; max: number; days: number; perYear: number }[] = [
  { f: "tedensko", min: 6, max: 8, days: 7, perYear: 52 },
  { f: "mesecno", min: 26, max: 35, days: 30, perYear: 12 },
  { f: "letno", min: 350, max: 380, days: 365, perYear: 1 },
];

export const FREQ_LABEL: Record<Frequency, string> = { tedensko: "tedensko", mesecno: "mesečno", letno: "letno" };

/** Normaliziran prejemnik: brez šumnikov, pravnih oblik in številk. */
export function payeeKey(payee: string): string {
  return payee
    .toLocaleLowerCase("sl-SI")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(d\.?\s?o\.?\s?o\.?|d\.?\s?d\.?|s\.?\s?p\.?)\b/g, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function detectIncrease(amounts: number[]): { from: number; to: number } | undefined {
  // amounts: absolutne vrednosti po datumu. Povišanje = zadnji znesek je višji od
  // prejšnjih, ki so bili med seboj enaki (tako nihanje računa za elektriko ni »povišanje«).
  const last = amounts[amounts.length - 1];
  let i = amounts.length - 1;
  while (i > 0 && Math.abs(amounts[i - 1] - last) <= last * 0.01) i--;
  const before = amounts.slice(0, i);
  if (before.length < 2) return undefined; // za »prej je bilo stalno« potrebujemo vsaj 2 plačili
  const lo = Math.min(...before);
  const hi = Math.max(...before);
  if (hi > lo * 1.02) return undefined;
  if (last > hi * 1.03) return { from: Math.round(median(before)), to: last };
  return undefined;
}

export function detectRecurring(state: State): Recurring[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of state.transactions) {
    if (t.transferId || t.status !== "potrjena") continue;
    const key = payeeKey(t.payee);
    if (!key) continue;
    const g = groups.get(key) ?? [];
    g.push(t);
    groups.set(key, g);
  }

  const out: Recurring[] = [];
  for (const [key, txs] of groups) {
    if (txs.length < 2) continue;
    txs.sort((a, b) => a.date.localeCompare(b.date));
    const signs = new Set(txs.map((t) => Math.sign(t.amount)));
    if (signs.size !== 1) continue;
    const abs = txs.map((t) => Math.abs(t.amount));
    // Podoben znesek: največji največ 12 % nad najmanjšim. Izjema je ena podražitev
    // pri vsaj treh plačilih (npr. 12,99 € → 14,99 €), ki jo pokažemo kot opozorilo.
    const increase = detectIncrease(abs);
    const stable = Math.max(...abs) <= Math.min(...abs) * 1.12;
    if (!stable && !(increase && abs.length >= 3 && increase.to <= increase.from * 1.5)) continue;

    const gaps = txs.slice(1).map((t, i) => daysBetween(txs[i].date, t.date));
    const freq = FREQ.find((f) => gaps.every((g) => g >= f.min && g <= f.max));
    if (!freq) continue;

    const last = txs[txs.length - 1];
    const avgGap = Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length);
    let next = addDays(last.date, avgGap);
    const t0 = today();
    while (next < t0) next = addDays(next, avgGap);

    const income = last.amount > 0;
    const cat = last.splits.length === 1 ? last.splits[0].categoryId : null;
    const decision = state.subscriptionDecisions[key];
    out.push({
      key,
      payee: last.payee,
      amount: last.amount,
      frequency: freq.f,
      intervalDays: avgGap,
      lastDate: last.date,
      nextDate: next,
      annualCost: Math.abs(last.amount) * freq.perYear,
      txIds: txs.map((t) => t.id),
      categoryId: income ? INCOME : cat,
      income,
      status: decision ?? "zaznana",
      increase: income ? undefined : increase,
    });
  }
  return out.sort((a, b) => b.annualCost - a.annualCost);
}

/** Le odlivi (naročnine in stalni stroški) za stran »Naročnine«. */
export function detectSubscriptions(state: State): Recurring[] {
  return detectRecurring(state).filter((r) => !r.income);
}

// ---------- Napoved stanja (FZ-31) ----------

export interface ForecastEvent {
  date: string;
  payee: string;
  amount: number;
  kind: "ponavljajoce" | "kaj-ce";
}

export interface Forecast {
  start: number;
  days: number;
  points: { date: string; balance: number }[];
  events: ForecastEvent[];
  min: { date: string; balance: number };
  firstNegative: string | null;
  dailyVariable: number; // ocena sprotne porabe na dan (centi, negativno)
  accounts: string[];
}

/**
 * Napoved stanja tekočih računov in gotovine za naslednjih `days` dni.
 * Upošteva zaznana ponavljajoča plačila in prejemke (razen zavrnjenih),
 * po želji še povprečno sprotno porabo zadnjih 60 dni.
 */
export function forecastBalance(
  state: State,
  days = 30,
  opts: { includeVariable?: boolean; extra?: { date: string; amount: number; payee: string }[] } = {},
): Forecast {
  const accs = state.accounts.filter((a) => a.type !== "prihranki");
  const accIds = new Set(accs.map((a) => a.id));
  const start = accs.reduce((s, a) => s + accountBalance(state, a.id), 0);
  const t0 = today();
  const end = addDays(t0, days);

  const recurring = detectRecurring(state).filter((r) => r.status !== "zavrnjena");
  const recurringTx = new Set(recurring.flatMap((r) => r.txIds));
  const events: ForecastEvent[] = [];
  for (const r of recurring) {
    for (let d = r.nextDate; d <= end; d = addDays(d, r.intervalDays)) {
      if (d > t0) events.push({ date: d, payee: r.payee, amount: r.amount, kind: "ponavljajoce" });
    }
  }
  for (const x of opts.extra ?? []) {
    if (x.date > t0 && x.date <= end) events.push({ ...x, kind: "kaj-ce" });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));

  // Sprotna poraba: neponavljajoči odlivi zadnjih 60 dni na računih iz napovedi.
  const from = addDays(t0, -60);
  let variable = 0;
  for (const t of state.transactions) {
    if (t.transferId || t.amount >= 0 || !accIds.has(t.accountId) || recurringTx.has(t.id)) continue;
    if (t.date > from && t.date <= t0) variable += t.amount;
  }
  const dailyVariable = opts.includeVariable ? Math.round(variable / 60) : 0;

  const points = [{ date: t0, balance: start }];
  let bal = start;
  let min = { date: t0, balance: start };
  let firstNegative: string | null = start < 0 ? t0 : null;
  for (let i = 1; i <= days; i++) {
    const d = addDays(t0, i);
    bal += dailyVariable;
    for (const e of events) if (e.date === d) bal += e.amount;
    points.push({ date: d, balance: bal });
    if (bal < min.balance) min = { date: d, balance: bal };
    if (bal < 0 && !firstNegative) firstNegative = d;
  }
  return { start, days, points, events, min, firstNegative, dailyVariable, accounts: accs.map((a) => a.name) };
}
