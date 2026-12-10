// Spremembe stanja. Vsaka funkcija prejme osnutek (kopijo) stanja in ga spremeni.

import { fakeEncryptedToken } from "./crypto";
import { addDays, today, uid } from "./format";
import { matchCategory } from "./rules";
import type { SyncResult } from "./bank";
import type { Account, BankName, FeedTx, Rule, State, Transaction } from "./types";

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

export function applySync(d: State, r: SyncResult) {
  const conn = d.connections.find((c) => c.id === r.connectionId)!;
  const now = new Date().toISOString();
  if (r.ok) {
    d.transactions.push(...r.newTxs);
    const used = new Set(r.usedFeedIds);
    d.bankFeed = d.bankFeed.filter((f) => !used.has(f.bankTxId));
    conn.lastSync = now;
    conn.status = "aktivna";
  } else {
    conn.status = r.consentExpired ? "potekla" : "napaka";
  }
  d.syncLog.unshift({
    id: uid("s-"),
    time: now,
    connectionId: conn.id,
    bank: conn.bank,
    result: r.ok ? "uspeh" : r.consentExpired ? "opozorilo" : "napaka",
    newCount: r.newTxs.length,
    skipped: r.skipped,
    attempts: r.attempts,
    message: r.message,
  });
  // Dnevnik se samodejno briše po 90 dneh (FZ-24).
  const cutoff = Date.now() - 90 * 86_400_000;
  d.syncLog = d.syncLog.filter((e) => new Date(e.time).getTime() >= cutoff);
}

export function renewConsent(d: State, connectionId: string) {
  const c = d.connections.find((x) => x.id === connectionId)!;
  c.consentUntil = addDays(today(), 180);
  c.consentId = uid("cns-");
  c.tokenEncrypted = fakeEncryptedToken();
  c.status = "aktivna";
}

export function connectBank(
  d: State,
  bank: BankName,
  accountName: string,
  iban: string,
  feed: (accountId: string) => FeedTx[],
): { connectionId: string; accountId: string } {
  const connectionId = uid("bc-");
  d.connections.push({
    id: connectionId,
    bank,
    status: "aktivna",
    consentId: uid("cns-"),
    consentUntil: addDays(today(), 180),
    tokenEncrypted: fakeEncryptedToken(),
  });
  const accountId = addAccount(d, {
    name: accountName,
    type: "tekoci",
    iban,
    startBalance: 0,
    startDate: addDays(today(), -91),
    source: "banka",
    connectionId,
  });
  d.bankFeed.push(...feed(accountId));
  return { connectionId, accountId };
}

/** Preklic povezave izbriše žetone; uporabnik izbere, ali obdrži transakcije (FZ-25). */
export function revokeConnection(d: State, connectionId: string, keepTransactions: boolean) {
  const accIds = d.accounts.filter((a) => a.connectionId === connectionId).map((a) => a.id);
  d.connections = d.connections.filter((c) => c.id !== connectionId);
  d.bankFeed = d.bankFeed.filter((f) => !accIds.includes(f.bankAccountKey));
  if (keepTransactions) {
    for (const a of d.accounts) {
      if (a.connectionId === connectionId) {
        a.source = "rocno";
        delete a.connectionId;
      }
    }
  } else {
    d.transactions = d.transactions.filter((t) => !accIds.includes(t.accountId));
    d.accounts = d.accounts.filter((a) => !accIds.includes(a.id));
  }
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
