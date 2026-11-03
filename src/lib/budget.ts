// Logika ničelnega proračuna (FZ-05, FZ-06, FZ-17). Vse v centih.

import { addMonths, monthDiff, monthOf } from "./format";
import { INCOME, type Category, type State } from "./types";

export interface CategoryMonth {
  assigned: number;
  activity: number; // negativno = poraba
  carryIn: number; // pozitiven ostanek iz prejšnjega meseca
  available: number;
}

export interface MonthBudget {
  month: string;
  readyToAssign: number;
  income: number; // prejemki v tem mesecu
  assignedTotal: number;
  activityTotal: number;
  availableTotal: number;
  categories: Record<string, CategoryMonth>;
}

/** Aktivnost po mesecih in kategorijah. */
function activityIndex(state: State) {
  const byMonth = new Map<string, Map<string | null, number>>();
  for (const tx of state.transactions) {
    if (tx.transferId) continue; // prenos med računi ne vpliva na proračun (FZ-15)
    const m = monthOf(tx.date);
    let cats = byMonth.get(m);
    if (!cats) byMonth.set(m, (cats = new Map()));
    for (const sp of tx.splits) {
      cats.set(sp.categoryId, (cats.get(sp.categoryId) ?? 0) + sp.amount);
    }
  }
  return byMonth;
}

function firstMonth(state: State, fallback: string): string {
  let first = fallback;
  for (const a of state.accounts) if (monthOf(a.startDate) < first) first = monthOf(a.startDate);
  for (const t of state.transactions) if (monthOf(t.date) < first) first = monthOf(t.date);
  for (const m of Object.keys(state.assignments)) if (m < first) first = m;
  return first;
}

/**
 * Izračuna proračun za mesec. Pozitiven ostanek kategorije se prenese v
 * naslednji mesec, prekoračitev pa zmanjša »Še za razporeditev« naslednjega
 * meseca (kot pri metodi ničelnega proračuna).
 */
export function computeMonth(state: State, month: string): MonthBudget {
  const acts = activityIndex(state);
  const start = firstMonth(state, month);
  const cats = state.categories;

  let funds = 0; // začetna stanja + vsi prejemki do vključno meseca
  let assignedSoFar = 0;
  let overspentPrev = 0; // vsota prekoračitev preteklih mesecev (negativno)
  let uncategorized = 0; // nerazvrščeni odlivi zmanjšajo razpoložljivo

  const carry = new Map<string, number>();
  let result: MonthBudget | null = null;

  for (const a of state.accounts) {
    if (monthOf(a.startDate) <= month) funds += a.startBalance;
  }

  for (let m = start; m <= month; m = addMonths(m, 1)) {
    const mActs = acts.get(m) ?? new Map<string | null, number>();
    const mAssign = state.assignments[m] ?? {};
    const income = mActs.get(INCOME) ?? 0;
    funds += income;
    uncategorized += mActs.get(null) ?? 0;

    const rows: Record<string, CategoryMonth> = {};
    let assignedTotal = 0;
    let activityTotal = 0;
    let availableTotal = 0;
    let overspentThis = 0;

    for (const c of cats) {
      const assigned = mAssign[c.id] ?? 0;
      const activity = mActs.get(c.id) ?? 0;
      const carryIn = carry.get(c.id) ?? 0;
      const available = carryIn + assigned + activity;
      rows[c.id] = { assigned, activity, carryIn, available };
      assignedTotal += assigned;
      activityTotal += activity;
      availableTotal += available;
      if (available < 0) overspentThis += available;
      carry.set(c.id, Math.max(0, available));
    }
    assignedSoFar += assignedTotal;

    if (m === month) {
      result = {
        month,
        readyToAssign: funds - assignedSoFar + overspentPrev + uncategorized,
        income,
        assignedTotal,
        activityTotal,
        availableTotal,
        categories: rows,
      };
    }
    overspentPrev += overspentThis;
  }

  return result!;
}

/** Predlagani mesečni znesek za cilj (FZ-17). */
export function goalInfo(cat: Category, row: CategoryMonth, month: string) {
  if (!cat.goal) return null;
  const monthsLeft = Math.max(1, monthDiff(month, cat.goal.by) + 1);
  const haveBefore = row.carryIn;
  const remaining = Math.max(0, cat.goal.amount - haveBefore);
  const monthly = Math.ceil(remaining / monthsLeft);
  const progress = cat.goal.amount > 0
    ? Math.min(100, Math.round((Math.max(0, row.available) / cat.goal.amount) * 100))
    : 0;
  const underfunded = row.assigned < monthly && row.available < cat.goal.amount;
  return { monthsLeft, monthly, progress, underfunded, remaining };
}

export function accountBalance(state: State, accountId: string): number {
  const acc = state.accounts.find((a) => a.id === accountId);
  let sum = acc?.startBalance ?? 0;
  for (const t of state.transactions) if (t.accountId === accountId) sum += t.amount;
  return sum;
}

export function totalBalance(state: State): number {
  return state.accounts.reduce((s, a) => s + accountBalance(state, a.id), 0);
}

/** Poraba po kategorijah v obdobju [from, to] (meseca vključno). */
export function spendingByCategory(state: State, from: string, to: string) {
  const out = new Map<string, number>();
  for (const t of state.transactions) {
    if (t.transferId) continue;
    const m = monthOf(t.date);
    if (m < from || m > to) continue;
    for (const sp of t.splits) {
      if (!sp.categoryId || sp.categoryId === INCOME) continue;
      out.set(sp.categoryId, (out.get(sp.categoryId) ?? 0) + sp.amount);
    }
  }
  return out;
}

export function monthlyFlows(state: State, months: string[]) {
  return months.map((m) => {
    let income = 0;
    let spending = 0;
    for (const t of state.transactions) {
      if (t.transferId || monthOf(t.date) !== m) continue;
      for (const sp of t.splits) {
        if (sp.categoryId === INCOME) income += sp.amount;
        else spending += sp.amount;
      }
    }
    return { month: m, income, spending: -spending };
  });
}

export function netWorthSeries(state: State, months: string[]) {
  return months.map((m) => {
    let sum = 0;
    for (const a of state.accounts) if (monthOf(a.startDate) <= m) sum += a.startBalance;
    for (const t of state.transactions) if (monthOf(t.date) <= m) sum += t.amount;
    return { month: m, value: sum };
  });
}
