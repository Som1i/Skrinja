// Pravila za samodejno razvrščanje (FZ-13).

import type { Rule } from "./types";

const OP_LABEL = { vsebuje: "vsebuje", je: "je enak", zacne: "se začne z" } as const;
const FIELD_LABEL = { payee: "Prejemnik", memo: "Opomba" } as const;

export function ruleLabel(r: Rule): string {
  return `${FIELD_LABEL[r.field]} ${OP_LABEL[r.op]} »${r.value}«`;
}

function norm(s: string): string {
  return s.toLocaleLowerCase("sl-SI").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

export function ruleMatches(r: Rule, tx: { payee: string; memo: string }): boolean {
  const field = norm(r.field === "payee" ? tx.payee : tx.memo);
  const v = norm(r.value);
  if (!v) return false;
  if (r.op === "je") return field === v;
  if (r.op === "zacne") return field.startsWith(v);
  return field.includes(v);
}

/** Vrne kategorijo prvega ujemajočega pravila (vrstni red = prioriteta). */
export function matchCategory(rules: Rule[], tx: { payee: string; memo: string }): string | null {
  for (const r of rules) if (ruleMatches(r, tx)) return r.categoryId;
  return null;
}
