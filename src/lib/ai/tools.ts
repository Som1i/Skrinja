// Nabor orodij AI pomočnika (poglavje 6.5, ADR-08).
// Model ne računa in ne piše v bazo: vsak znesek v odgovoru izhaja iz rezultata
// enega od teh orodij. Orodja za pisanje vrnejo le predlog, ki ga potrdi uporabnik.

import { computeMonth } from "../budget";
import { addMonths, currentMonth, money, monthLabel, monthOf, today, uid } from "../format";
import { detectSubscriptions, forecastBalance, type Forecast, type Recurring } from "../recurring";
import { INCOME, type ProposedAction, type State, type Transaction } from "../types";

export interface Period {
  from: string; // LLLL-MM
  to: string; // LLLL-MM
  label: string;
}

export interface ToolResult<T> {
  name: string;
  args: Record<string, string | number | null>;
  data: T;
  txIds: string[];
  summary: string;
}

export const TOOL_INFO: { name: string; desc: string; write: boolean }[] = [
  { name: "poraba_po_kategoriji", desc: "Vsota porabe in število transakcij v kategoriji", write: false },
  { name: "stanje_proracuna", desc: "Dodeljeno, porabljeno in ostanek po kategorijah; »Še za razporeditev«", write: false },
  { name: "iskanje_transakcij", desc: "Iskanje transakcij po prejemniku, opombi ali znesku", write: false },
  { name: "primerjava_obdobij", desc: "Razlike v porabi po kategorijah med obdobjema", write: false },
  { name: "seznam_narocnin", desc: "Zaznane naročnine in letni strošek", write: false },
  { name: "napoved_stanja", desc: "Napoved stanja računov", write: false },
  { name: "predlagaj_prenos", desc: "Prenos med kategorijami (s potrditvijo)", write: true },
  { name: "predlagaj_transakcijo", desc: "Nova transakcija (s potrditvijo)", write: true },
];

function inPeriod(t: Transaction, p: Period) {
  const m = monthOf(t.date);
  return m >= p.from && m <= p.to;
}

export function catName(state: State, id: string | null): string {
  if (id === INCOME) return "Prejemki";
  if (!id) return "Brez kategorije";
  return state.categories.find((c) => c.id === id)?.name ?? "Izbrisana kategorija";
}

export function porabaPoKategoriji(state: State, categoryId: string | null, p: Period) {
  const by = new Map<string | null, number>();
  const txIds: string[] = [];
  let count = 0;
  let total = 0;
  for (const t of state.transactions) {
    if (t.transferId || !inPeriod(t, p)) continue;
    let hit = false;
    for (const sp of t.splits) {
      if (sp.categoryId === INCOME) continue;
      by.set(sp.categoryId, (by.get(sp.categoryId) ?? 0) - sp.amount);
      if (categoryId === null || sp.categoryId === categoryId) {
        total -= sp.amount;
        hit = true;
      }
    }
    if (hit) {
      count++;
      txIds.push(t.id);
    }
  }
  const top = Array.from(by.entries())
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const res: ToolResult<{ total: number; count: number; top: [string | null, number][] }> = {
    name: "poraba_po_kategoriji",
    args: { kategorija: categoryId ? catName(state, categoryId) : "vse", obdobje: p.label },
    data: { total, count, top },
    txIds,
    summary: `${count} transakcij, skupaj ${money(total)}`,
  };
  return res;
}

export function stanjeProracuna(state: State, month: string) {
  const b = computeMonth(state, month);
  const overspent = state.categories.filter((c) => (b.categories[c.id]?.available ?? 0) < 0).map((c) => c.id);
  const res: ToolResult<typeof b & { overspent: string[] }> = {
    name: "stanje_proracuna",
    args: { mesec: month },
    data: { ...b, overspent },
    txIds: [],
    summary: `Še za razporeditev ${money(b.readyToAssign)}, na voljo v kategorijah ${money(b.availableTotal)}`,
  };
  return res;
}

export function iskanjeTransakcij(state: State, text: string, p: Period | null, amount: number | null) {
  const needle = text.toLocaleLowerCase("sl-SI");
  const list = state.transactions
    .filter((t) => (!p || inPeriod(t, p)) && (!needle || t.payee.toLocaleLowerCase("sl-SI").includes(needle) || t.memo.toLocaleLowerCase("sl-SI").includes(needle)))
    .filter((t) => amount === null || Math.abs(t.amount) === Math.abs(amount))
    .sort((a, b) => b.date.localeCompare(a.date));
  const sum = list.reduce((s, t) => s + t.amount, 0);
  const res: ToolResult<{ list: Transaction[]; sum: number }> = {
    name: "iskanje_transakcij",
    args: { besedilo: text || null, od: p?.from ?? null, do: p?.to ?? null, znesek: amount },
    data: { list, sum },
    txIds: list.map((t) => t.id),
    summary: `${list.length} zadetkov, vsota ${money(sum)}`,
  };
  return res;
}

export function primerjavaObdobij(state: State, a: Period, b: Period) {
  const pa = porabaPoKategoriji(state, null, a);
  const pb = porabaPoKategoriji(state, null, b);
  const ma = new Map(pa.data.top);
  const mb = new Map(pb.data.top);
  const keys = new Set([...ma.keys(), ...mb.keys()]);
  const diffs = Array.from(keys)
    .map((k) => ({ categoryId: k, a: ma.get(k) ?? 0, b: mb.get(k) ?? 0, diff: (mb.get(k) ?? 0) - (ma.get(k) ?? 0) }))
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
  const res: ToolResult<{ totalA: number; totalB: number; diffs: typeof diffs }> = {
    name: "primerjava_obdobij",
    args: { obdobje1: a.label, obdobje2: b.label },
    data: { totalA: pa.data.total, totalB: pb.data.total, diffs },
    txIds: [...pa.txIds, ...pb.txIds],
    summary: `${money(pa.data.total)} → ${money(pb.data.total)}`,
  };
  return res;
}

export function seznamNarocnin(state: State) {
  const list = detectSubscriptions(state).filter((s) => s.status !== "zavrnjena");
  const annual = list.reduce((s, r) => s + r.annualCost, 0);
  const res: ToolResult<{ list: Recurring[]; annual: number }> = {
    name: "seznam_narocnin",
    args: {},
    data: { list, annual },
    txIds: list.flatMap((r) => r.txIds),
    summary: `${list.length} ponavljajočih plačil, ${money(annual)} na leto`,
  };
  return res;
}

export function napovedStanja(state: State, days: number) {
  const f = forecastBalance(state, days, { includeVariable: true });
  const res: ToolResult<Forecast> = {
    name: "napoved_stanja",
    args: { dni: days },
    data: f,
    txIds: [],
    summary: `danes ${money(f.start)}, čez ${days} dni ${money(f.points[f.points.length - 1].balance)}`,
  };
  return res;
}

export function predlagajPrenos(state: State, fromId: string, toId: string, cents: number) {
  const month = currentMonth();
  const avail = computeMonth(state, month).categories[fromId]?.available ?? 0;
  const action: ProposedAction = {
    id: uid("pd-"),
    kind: "prenos",
    label: `Prenesi ${money(cents)} iz »${catName(state, fromId)}« v »${catName(state, toId)}« (${monthLabel(month).toLocaleLowerCase("sl-SI")})`,
    params: { month, fromCategoryId: fromId, toCategoryId: toId, amount: cents },
    status: "caka",
  };
  const res: ToolResult<{ action: ProposedAction; availableFrom: number }> = {
    name: "predlagaj_prenos",
    args: { iz: catName(state, fromId), v: catName(state, toId), znesek: money(cents) },
    data: { action, availableFrom: avail },
    txIds: [],
    summary: "predlog pripravljen, čaka na potrditev",
  };
  return res;
}

export function predlagajTransakcijo(
  state: State,
  p: { amount: number; payee: string; categoryId: string | null; accountId: string; date?: string },
) {
  const acc = state.accounts.find((a) => a.id === p.accountId);
  const action: ProposedAction = {
    id: uid("pd-"),
    kind: "transakcija",
    label: `${p.amount < 0 ? "Odliv" : "Priliv"} ${money(Math.abs(p.amount))} · ${p.payee} · ${catName(state, p.categoryId)} · ${acc?.name ?? "—"}`,
    params: { amount: p.amount, payee: p.payee, categoryId: p.categoryId, accountId: p.accountId, date: p.date ?? today() },
    status: "caka",
  };
  const res: ToolResult<{ action: ProposedAction }> = {
    name: "predlagaj_transakcijo",
    args: { datum: action.params.date!, znesek: money(p.amount), prejemnik: p.payee, kategorija: catName(state, p.categoryId), racun: acc?.name ?? null },
    data: { action },
    txIds: [],
    summary: "predlog pripravljen, čaka na potrditev",
  };
  return res;
}

export function monthPeriod(month: string): Period {
  return { from: month, to: month, label: monthLabel(month).toLocaleLowerCase("sl-SI") };
}

export function lastMonths(n: number): Period {
  const to = currentMonth();
  const from = addMonths(to, -(n - 1));
  return { from, to, label: `zadnji ${n} meseci` };
}
