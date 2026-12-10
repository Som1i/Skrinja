// Spremembe stanja. Vsaka funkcija prejme osnutek (kopijo) stanja in ga spremeni.

import { today, uid } from "./format";
import { matchCategory } from "./rules";
import type { Account, Rule, State, Transaction } from "./types";

export function addTransfer(d: State, fromId: string, toId: string, amount: number, date: string, memo: string) {
  const from = d.accounts.find((a) => a.id === fromId)!;
  const to = d.accounts.find((a) => a.id === toId)!;
  const a = uid("t-");
  const b = uid("t-");
  const abs = Math.abs(amount);
  d.transactions.push(
    { id: a, accountId: fromId, date, amount: -abs, payee: `Prenos: ${to.name}`, memo, splits: [], status: "potrjena", source: "rocno", transferId: b },
    { id: b, accountId: toId, date, amount: abs, payee: `Prenos: ${from.name}`, memo, splits: [], status: "potrjena", source: "rocno", transferId: a },
  );
}

export function upsertTransaction(d: State, tx: Transaction) {
  const i = d.transactions.findIndex((t) => t.id === tx.id);
  if (i >= 0) d.transactions[i] = tx;
  else d.transactions.push(tx);
}

export function deleteTransaction(d: State, id: string) {
  const tx = d.transactions.find((t) => t.id === id);
  d.transactions = d.transactions.filter((t) => t.id !== id && (!tx?.transferId || t.id !== tx.transferId));
}

export function confirmTransactions(d: State, ids: string[]) {
  const set = new Set(ids);
  for (const t of d.transactions) if (set.has(t.id)) t.status = "potrjena";
}

export function setCategory(d: State, txId: string, categoryId: string | null) {
  const t = d.transactions.find((x) => x.id === txId);
  if (!t) return;
  t.splits = [{ categoryId, amount: t.amount }];
  t.manualCategory = true;
}

export function assign(d: State, month: string, categoryId: string, cents: number) {
  d.assignments[month] ??= {};
  d.assignments[month][categoryId] = cents;
}

/** Prenos med kategorijami ne spremeni skupnega razpoložljivega zneska (FZ-06). */
export function moveMoney(d: State, month: string, fromId: string, toId: string, cents: number) {
  d.assignments[month] ??= {};
  const m = d.assignments[month];
  m[fromId] = (m[fromId] ?? 0) - cents;
  m[toId] = (m[toId] ?? 0) + cents;
}

export function deleteCategory(d: State, id: string, targetId: string | null) {
  for (const t of d.transactions) {
    for (const s of t.splits) if (s.categoryId === id) s.categoryId = targetId;
  }
  for (const m of Object.values(d.assignments)) {
    if (m[id] !== undefined) {
      if (targetId) m[targetId] = (m[targetId] ?? 0) + m[id];
      delete m[id];
    }
  }
  d.rules = d.rules.filter((r) => r.categoryId !== id);
  d.categories = d.categories.filter((c) => c.id !== id);
}

export function categoryHasTransactions(s: State, id: string): number {
  return s.transactions.filter((t) => t.splits.some((sp) => sp.categoryId === id)).length;
}

export function addAccount(d: State, acc: Omit<Account, "id">): string {
  const id = uid("a-");
  d.accounts.push({ ...acc, id });
  return id;
}

export function upsertRule(d: State, rule: Rule) {
  const i = d.rules.findIndex((r) => r.id === rule.id);
  if (i >= 0) d.rules[i] = rule;
  else d.rules.push(rule);
}

/** Uporabi pravila na nepotrjenih transakcijah brez ročne izbire. */
export function reapplyRules(d: State): number {
  let n = 0;
  for (const t of d.transactions) {
    if (t.status !== "nova" || t.manualCategory || t.transferId || t.splits.length !== 1) continue;
    const cat = matchCategory(d.rules, t);
    if (cat && t.splits[0].categoryId !== cat) {
      t.splits[0].categoryId = cat;
      n++;
    }
  }
  return n;
}

// ---------- AI pomočnik: potrditev in razveljavitev predlaganih dejanj (FZ-27) ----------

function findAction(d: State, actionId: string) {
  for (const c of d.conversations) {
    for (const m of c.messages) if (m.action?.id === actionId) return m.action;
  }
  return null;
}

/** Izvede predlagano dejanje šele po kliku »Potrdi« in ga zapiše v dnevnik. */
export function confirmAction(d: State, actionId: string): boolean {
  const a = findAction(d, actionId);
  if (!a || a.status !== "caka") return false;
  const p = a.params;
  if (a.kind === "prenos") {
    moveMoney(d, p.month!, p.fromCategoryId!, p.toCategoryId!, p.amount);
  } else {
    const id = uid("t-");
    d.transactions.push({
      id,
      accountId: p.accountId!,
      date: p.date ?? today(),
      amount: p.amount,
      payee: p.payee ?? "Nakup",
      memo: "Dodano prek AI pomočnika",
      splits: [{ categoryId: p.categoryId ?? null, amount: p.amount }],
      status: "potrjena",
      source: "rocno",
      manualCategory: true,
    });
    a.createdTxId = id;
  }
  a.status = "potrjeno";
  a.decidedAt = new Date().toISOString();
  d.actionLog.unshift({ id: uid("dn-"), time: a.decidedAt, label: a.label, actionId });
  return true;
}

export function rejectAction(d: State, actionId: string) {
  const a = findAction(d, actionId);
  if (!a || a.status !== "caka") return;
  a.status = "zavrnjeno";
  a.decidedAt = new Date().toISOString();
}

export function undoAction(d: State, actionId: string): boolean {
  const a = findAction(d, actionId);
  if (!a || a.status !== "potrjeno") return false;
  const p = a.params;
  if (a.kind === "prenos") moveMoney(d, p.month!, p.toCategoryId!, p.fromCategoryId!, p.amount);
  else if (a.createdTxId) deleteTransaction(d, a.createdTxId);
  a.status = "razveljavljeno";
  const log = d.actionLog.find((l) => l.actionId === actionId);
  if (log) log.undone = true;
  return true;
}
