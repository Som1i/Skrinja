// Brskalnik: klici API-ja za banke in uvoz sinhroniziranih transakcij v stanje.

import { suggestCategory } from "../ai/categorize";
import { today, uid } from "../format";
import { matchCategory } from "../rules";
import { supabase } from "../supabase";
import type { State, Transaction } from "../types";
import type { Bank, ProviderId, RemoteTx } from "./providers";

export type { Bank, ProviderId };

export const PROVIDER_LABEL: Record<ProviderId, string> = { enable: "Enable Banking", gocardless: "GoCardless" };

export interface BankConnection {
  id: string;
  provider: ProviderId;
  bank_name: string;
  bank_id: string;
  status: "caka" | "aktivna" | "potekla" | "napaka";
  valid_until: string | null;
  last_sync: string | null;
  last_error: string | null;
  accounts: { remoteId: string; accountId: string | null; iban?: string; name?: string }[];
  created_at: string;
}

export interface SyncedAccount {
  remoteId: string;
  balance: number | null;
  transactions: RemoteTx[];
}

export async function bankApi<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/bank", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ action, ...body }),
  });
  const out = await res.json().catch(() => ({ error: `Napaka strežnika (HTTP ${res.status}).` }));
  if (!res.ok) throw new Error(out.error ?? `Napaka strežnika (HTTP ${res.status}).`);
  return out as T;
}

export async function listConnections(): Promise<BankConnection[]> {
  const { data, error } = await supabase.from("bank_connections").select("*").order("created_at");
  if (error) throw error;
  return data as BankConnection[];
}

/** ID-ji novih računov za povezane bančne račune (ustvarjeni zunaj posodobitve stanja). */
export function planAccounts(conn: BankConnection) {
  return conn.accounts.map((a) => ({ ...a, accountId: a.accountId ?? uid("a-") }));
}

export function accountName(conn: BankConnection, a: { iban?: string; name?: string }) {
  const tail = a.iban ? ` ·${a.iban.replace(/\s/g, "").slice(-4)}` : "";
  return `${conn.bank_name}${a.name ? ` – ${a.name}` : ""}${tail}`;
}

/**
 * Doda nove transakcije v »Za pregled« (FZ-08, FZ-09). Podvojitve prepozna po ID-ju banke.
 * Ob prvi sinhronizaciji računa nastavi začetno stanje tako, da se stanje ujema z banko.
 * `ids` so vnaprej ustvarjeni ID-ji transakcij, ker se lahko posodobitev stanja izvede dvakrat.
 */
export function applySync(d: State, conn: BankConnection, mapping: BankConnection["accounts"], synced: SyncedAccount[], ids: string[]): number {
  let n = 0;
  const existing = new Set(d.transactions.map((t) => t.externalId).filter(Boolean));
  for (const s of synced) {
    const map = mapping.find((m) => m.remoteId === s.remoteId);
    if (!map?.accountId) continue;
    let acc = d.accounts.find((a) => a.id === map.accountId);
    const firstSync = !acc;
    if (!acc) {
      acc = { id: map.accountId, name: accountName(conn, map), type: "tekoci", iban: map.iban, startBalance: 0, startDate: today() };
      d.accounts.push(acc);
    }
    const fresh: Transaction[] = [];
    for (const t of s.transactions) {
      const externalId = `${conn.provider}:${t.id}`;
      if (existing.has(externalId)) continue;
      existing.add(externalId);
      const cat = matchCategory(d.rules, t);
      fresh.push({
        id: ids[n++] ?? uid("t-"),
        accountId: acc.id,
        date: t.date,
        amount: t.amount,
        payee: t.payee,
        memo: t.memo,
        splits: [{ categoryId: cat, amount: t.amount }],
        suggestedCategoryId: cat ? undefined : (suggestCategory(d, t)?.categoryId ?? null),
        status: "nova",
        source: "banka",
        externalId,
      });
    }
    d.transactions.push(...fresh);
    if (firstSync && s.balance != null) {
      // Začetno stanje = trenutno stanje v banki minus vse uvožene transakcije.
      acc.startBalance = s.balance - fresh.reduce((sum, t) => sum + t.amount, 0);
      acc.startDate = fresh.reduce((min, t) => (t.date < min ? t.date : min), today());
    }
  }
  return n;
}
