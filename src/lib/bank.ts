// Simuliran ponudnik dostopa do bank (AISP, npr. Enable Banking) za vmesnikom
// BankProvider (ADR-02). Potek sledi diagramu »Sinhronizacija in razvrščanje
// transakcij« (FZ-08, FZ-09, NFZ-09).

import { today, uid } from "./format";
import { suggestCategory } from "./ai/categorize";
import { matchCategory } from "./rules";
import type { BankConnection, FeedTx, State, Transaction } from "./types";

export type SyncStepId = "soglasje" | "pridobivanje" | "podvojitve" | "pravila" | "shranjevanje";

export const SYNC_STEPS: { id: SyncStepId; label: string }[] = [
  { id: "soglasje", label: "Preverjam soglasje za dostop do banke" },
  { id: "pridobivanje", label: "Pridobivam nove transakcije prek ponudnika dostopa" },
  { id: "podvojitve", label: "Preskakujem že uvožene transakcije (ID banke)" },
  { id: "pravila", label: "Razvrščam po pravilih" },
  { id: "shranjevanje", label: "Shranjujem v seznam »Za pregled«" },
];

export interface SyncProgress {
  step: SyncStepId;
  attempt?: number;
  failedAttempt?: boolean;
}

export interface SyncResult {
  ok: boolean;
  connectionId: string;
  consentExpired?: boolean;
  newTxs: Transaction[];
  usedFeedIds: string[];
  skipped: number;
  attempts: number;
  autoCategorized: number;
  message?: string;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const RANDOM_MERCHANTS: { payee: string; memo: string; min: number; max: number }[] = [
  { payee: "Mercator", memo: "Nakup s kartico", min: 800, max: 6500 },
  { payee: "Spar", memo: "", min: 600, max: 4800 },
  { payee: "Hofer", memo: "", min: 900, max: 5200 },
  { payee: "Petrol", memo: "Gorivo", min: 2500, max: 6500 },
  { payee: "Bolt", memo: "Prevoz", min: 450, max: 1600 },
  { payee: "Wolt", memo: "Dostava hrane", min: 1100, max: 3200 },
  { payee: "Kavarna Rog", memo: "", min: 250, max: 900 },
  { payee: "Müller", memo: "Drogerija", min: 400, max: 2900 },
];

/** Ko je simulirana banka »prazna«, ustvari 1–2 novi transakciji za današnji dan. */
export function generateFeed(accountIds: string[]): FeedTx[] {
  const n = 1 + Math.floor(Math.random() * 2);
  const out: FeedTx[] = [];
  for (let i = 0; i < n; i++) {
    const m = RANDOM_MERCHANTS[Math.floor(Math.random() * RANDOM_MERCHANTS.length)];
    const amount = -(m.min + Math.floor(Math.random() * (m.max - m.min)));
    out.push({
      bankTxId: uid("bank-"),
      bankAccountKey: accountIds[Math.floor(Math.random() * accountIds.length)],
      date: today(),
      amount,
      payee: m.payee,
      memo: m.memo,
    });
  }
  return out;
}

export function consentDaysLeft(c: BankConnection): number {
  const a = new Date(today() + "T00:00:00").getTime();
  const b = new Date(c.consentUntil + "T00:00:00").getTime();
  return Math.round((b - a) / 86_400_000);
}

export async function runSync(
  state: State,
  connectionId: string,
  onProgress: (p: SyncProgress) => void,
  speed = 1,
): Promise<SyncResult> {
  const conn = state.connections.find((c) => c.id === connectionId)!;
  const base = { connectionId, newTxs: [], usedFeedIds: [], skipped: 0, attempts: 0, autoCategorized: 0 };

  // 1. Soglasje veljavno?
  onProgress({ step: "soglasje" });
  await wait(500 * speed);
  if (consentDaysLeft(conn) < 0) {
    return { ...base, ok: false, consentExpired: true, message: "Soglasje za dostop do banke je poteklo." };
  }

  // 2. Pridobi transakcije; ob napaki do 3 poskusi z naraščajočim zamikom (NFZ-09).
  let attempts = 0;
  let ok = false;
  while (attempts < 3 && !ok) {
    attempts += 1;
    onProgress({ step: "pridobivanje", attempt: attempts });
    await wait((attempts === 1 ? 700 : 500 * 2 ** (attempts - 1)) * speed);
    ok = !state.settings.simulateOutage;
    if (!ok) onProgress({ step: "pridobivanje", attempt: attempts, failedAttempt: true });
  }
  if (!ok) {
    return {
      ...base,
      ok: false,
      attempts,
      message: "Banka ni odgovorila (HTTP 503) po 3 poskusih. Podatki niso bili spremenjeni.",
    };
  }

  const accountIds = state.accounts.filter((a) => a.connectionId === connectionId).map((a) => a.id);
  let feed = state.bankFeed.filter((f) => accountIds.includes(f.bankAccountKey));
  if (feed.length === 0) feed = generateFeed(accountIds);

  // 3. Preskoči že uvožene (ujemanje po ID-ju banke).
  onProgress({ step: "podvojitve" });
  await wait(450 * speed);
  const existing = new Set(state.transactions.map((t) => t.externalId).filter(Boolean));
  const fresh = feed.filter((f) => !existing.has(f.bankTxId));
  const skipped = feed.length - fresh.length;

  // 4. Pravilo ustreza prejemniku? Da → kategorija, ne → »brez kategorije«.
  onProgress({ step: "pravila" });
  await wait(450 * speed);
  let autoCategorized = 0;
  const newTxs: Transaction[] = fresh.map((f) => {
    const cat = matchCategory(state.rules, f);
    if (cat) autoCategorized += 1;
    return {
      id: uid("t-"),
      accountId: f.bankAccountKey,
      date: f.date,
      amount: f.amount,
      payee: f.payee,
      memo: f.memo,
      splits: [{ categoryId: cat, amount: f.amount }],
      suggestedCategoryId: cat ? undefined : suggestCategory(state, f)?.categoryId ?? null,
      status: "nova",
      source: "banka",
      externalId: f.bankTxId,
    };
  });

  // 5. Shrani v »Za pregled«.
  onProgress({ step: "shranjevanje" });
  await wait(350 * speed);

  return {
    ...base,
    ok: true,
    newTxs,
    usedFeedIds: feed.map((f) => f.bankTxId),
    skipped,
    attempts,
    autoCategorized,
  };
}

/** Transakcije zadnjih 90 dni ob novi povezavi (FZ-08). */
export function initialImportFeed(accountId: string): FeedTx[] {
  const days = [2, 5, 9, 14, 21, 33, 47, 61, 78];
  return days.map((d, i) => {
    const m = RANDOM_MERCHANTS[i % RANDOM_MERCHANTS.length];
    const dt = new Date();
    dt.setDate(dt.getDate() - d);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    return {
      bankTxId: uid("init-"),
      bankAccountKey: accountId,
      date: iso,
      amount: -(m.min + ((i * 731) % (m.max - m.min))),
      payee: m.payee,
      memo: m.memo,
    };
  });
}
