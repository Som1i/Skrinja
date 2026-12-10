// Mesečni povzetek v naravnem jeziku (FZ-33). Številke izhajajo iz istih funkcij kot
// poročila (monthlyFlows, spendingByCategory), zato se z njimi vedno ujemajo.

import { computeMonth, monthlyFlows, spendingByCategory } from "../budget";
import { addMonths, money, monthLabel } from "../format";
import type { State } from "../types";
import { catName } from "./tools";

export interface MonthlySummary {
  month: string;
  income: number;
  spending: number;
  saved: number;
  higher: { categoryId: string; spent: number; usual: number }[];
  overspent: string[];
  sentences: string[];
}

export function monthlySummary(state: State, month: string): MonthlySummary {
  const [flow] = monthlyFlows(state, [month]);
  const saved = flow.income - flow.spending;
  const now = spendingByCategory(state, month, month);
  const prev = [addMonths(month, -1), addMonths(month, -2)].map((m) => spendingByCategory(state, m, m));
  const higher: MonthlySummary["higher"] = [];
  for (const [id, v] of now) {
    const spent = -v;
    const hist = prev.map((p) => -(p.get(id) ?? 0)).filter((x) => x > 0);
    if (!hist.length) continue;
    const usual = Math.round(hist.reduce((s, x) => s + x, 0) / hist.length);
    if (spent > usual * 1.15 && spent - usual >= 1000) higher.push({ categoryId: id, spent, usual });
  }
  higher.sort((a, b) => b.spent - b.usual - (a.spent - a.usual));
  const b = computeMonth(state, month);
  const overspent = state.categories.filter((c) => (b.categories[c.id]?.available ?? 0) < 0).map((c) => c.id);

  const sentences = [
    `${monthLabel(month)}: prejemki ${money(flow.income)}, poraba ${money(flow.spending)}.`,
    saved >= 0 ? `Prihranil si ${money(saved)}.` : `Porabil si ${money(-saved)} več, kot si prejel.`,
  ];
  if (higher.length) {
    sentences.push(
      `Več kot običajno si porabil za ${higher
        .slice(0, 3)
        .map((h) => `»${catName(state, h.categoryId)}« (${money(h.spent)}, običajno ${money(h.usual)})`)
        .join(", ")}.`,
    );
  } else sentences.push("Nobena kategorija ni bila opazno višja od povprečja prejšnjih dveh mesecev.");
  if (overspent.length) sentences.push(`Prekoračene kategorije: ${overspent.map((id) => `»${catName(state, id)}«`).join(", ")}. Za naslednji mesec jim dodeli več.`);
  return { month, income: flow.income, spending: flow.spending, saved, higher, overspent, sentences };
}
