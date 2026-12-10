// Uvoz transakcij iz CSV (FZ-07) in izvoz (FZ-20).

import { stableHash } from "./crypto";
import { addDays, addMonths, currentMonth, date as fmtDate, parseAmount, today } from "./format";
import { suggestCategory } from "./ai/categorize";
import { matchCategory } from "./rules";
import { INCOME, type Category, type State, type Transaction } from "./types";

export type CsvProfile = "otp" | "nlb" | "splosno";

export const PROFILES: { id: CsvProfile; label: string; hint: string }[] = [
  { id: "otp", label: "OTP banka", hint: "Izvoz prometa iz spletne banke OTP (podpičje, ločena stolpca Breme in Dobro)" },
  { id: "nlb", label: "NLB", hint: "Izvoz prometa iz NLB Klik (podpičje, en stolpec Znesek s predznakom)" },
  { id: "splosno", label: "Splošno", hint: "Poljubna datoteka CSV; stolpce preslikaš sam" },
];

export interface Mapping {
  date: number;
  payee: number;
  memo: number; // -1 = ni
  amount: number; // -1, če sta ločena stolpca
  debit: number;
  credit: number;
  ref: number;
}

export function detectDelimiter(text: string): string {
  const line = text.split(/\r?\n/)[0] ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, line.split(d).length] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][0];
}

/** Preprost razčlenjevalnik CSV z narekovaji. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** "03.11.2026", "3. 11. 2026", "2026-11-03" -> "2026-11-03" */
export function parseDate(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

function findCol(header: string[], ...names: string[]): number {
  const h = header.map((x) => x.trim().toLowerCase());
  for (const n of names) {
    const i = h.findIndex((x) => x.includes(n));
    if (i >= 0) return i;
  }
  return -1;
}

export function guessMapping(header: string[], profile: CsvProfile): Mapping {
  if (profile === "otp") {
    return {
      date: findCol(header, "datum knjiženja", "datum"),
      payee: findCol(header, "prejemnik", "plačnik"),
      memo: findCol(header, "namen"),
      amount: -1,
      debit: findCol(header, "breme"),
      credit: findCol(header, "dobro"),
      ref: findCol(header, "referenca"),
    };
  }
  if (profile === "nlb") {
    return {
      date: findCol(header, "datum"),
      payee: findCol(header, "opis"),
      memo: findCol(header, "namen", "sklic"),
      amount: findCol(header, "znesek"),
      debit: -1,
      credit: -1,
      ref: findCol(header, "id transakcije", "id"),
    };
  }
  const amount = findCol(header, "znesek", "amount");
  return {
    date: findCol(header, "datum", "date"),
    payee: findCol(header, "prejemnik", "opis", "payee", "description"),
    memo: findCol(header, "namen", "opomba", "memo"),
    amount,
    debit: amount >= 0 ? -1 : findCol(header, "breme", "debit"),
    credit: amount >= 0 ? -1 : findCol(header, "dobro", "credit"),
    ref: findCol(header, "referenca", "id"),
  };
}

export interface ImportReport {
  imported: Transaction[];
  skipped: number;
  errors: { line: number; reason: string }[];
  autoCategorized: number;
}

export function buildImport(
  rows: string[][],
  mapping: Mapping,
  accountId: string,
  state: State,
): ImportReport {
  const existing = new Set(state.transactions.map((t) => t.externalId).filter(Boolean));
  const seen = new Set<string>();
  const imported: Transaction[] = [];
  const errors: ImportReport["errors"] = [];
  let skipped = 0;
  let autoCategorized = 0;

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const iso = parseDate(r[mapping.date] ?? "");
    if (!iso) {
      errors.push({ line, reason: `Neveljaven datum »${r[mapping.date] ?? ""}«` });
      return;
    }
    let amount: number | null;
    if (mapping.amount >= 0) amount = parseAmount(r[mapping.amount] ?? "");
    else {
      const d = parseAmount(r[mapping.debit] ?? "") ?? 0;
      const c = parseAmount(r[mapping.credit] ?? "") ?? 0;
      amount = (r[mapping.debit] ?? "").trim() || (r[mapping.credit] ?? "").trim() ? c - Math.abs(d) : null;
    }
    if (amount === null) {
      errors.push({ line, reason: "Manjka ali neveljaven znesek" });
      return;
    }
    const payee = (r[mapping.payee] ?? "").trim() || "Neznan prejemnik";
    const memo = mapping.memo >= 0 ? (r[mapping.memo] ?? "").trim() : "";
    const ref = mapping.ref >= 0 ? (r[mapping.ref] ?? "").trim() : "";
    const externalId = "csv-" + stableHash([accountId, iso, amount, payee, memo, ref].join("|"));
    if (existing.has(externalId) || seen.has(externalId)) {
      skipped += 1;
      return;
    }
    seen.add(externalId);
    const cat = matchCategory(state.rules, { payee, memo });
    if (cat) autoCategorized += 1;
    imported.push({
      id: "t-" + externalId.slice(4, 14) + i,
      accountId,
      date: iso,
      amount,
      payee,
      memo,
      splits: [{ categoryId: cat, amount }],
      suggestedCategoryId: cat ? undefined : suggestCategory(state, { payee, memo, amount })?.categoryId ?? null,
      status: "nova",
      source: "csv",
      externalId,
    });
  });

  return { imported, skipped, errors, autoCategorized };
}

// ---- Vzorčne datoteke (za preizkus brez prave spletne banke) ----

function d(iso: string) {
  const [y, m, dd] = iso.split("-");
  return `${dd}.${m}.${y}`;
}

function amt(c: number) {
  return `${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, "0")}`;
}

export function sampleCsv(profile: CsvProfile): string {
  const prev = addMonths(currentMonth(), -1);
  const t = today();
  const rows = [
    { date: `${prev}-02`, payee: "Mercator d.d.", memo: "Nakup s kartico", amount: -2347, ref: "SI00 1001" },
    { date: `${prev}-06`, payee: "Hofer trgovina d.o.o.", memo: "Nakup", amount: -3812, ref: "SI00 1002" },
    { date: `${prev}-09`, payee: "Petrol d.d.", memo: "Gorivo", amount: -5000, ref: "SI00 1003" },
    { date: `${prev}-13`, payee: "Wolt", memo: "Dostava", amount: -1890, ref: "SI00 1004" },
    { date: `${prev}-17`, payee: "Elektro energija d.o.o.", memo: "Račun za elektriko", amount: -5821, ref: "SI12 2026-10" },
    { date: `${prev}-21`, payee: "Študentski servis", memo: "Izplačilo", amount: 41200, ref: "SI00 1006" },
    { date: `${prev}-25`, payee: "Müller", memo: "Drogerija", amount: -1299, ref: "SI00 1007" },
    { date: addDays(t, -1), payee: "Kino Komuna", memo: "Vstopnice", amount: -1400, ref: "SI00 1008" },
  ];
  if (profile === "nlb") {
    const lines = ["Datum;Opis;Namen;Znesek;Valuta;ID transakcije"];
    rows.forEach((r, i) => lines.push(`${d(r.date)};${r.payee};${r.memo};${r.amount < 0 ? "-" : ""}${amt(r.amount)};EUR;NLB-${4410 + i}`));
    return lines.join("\r\n");
  }
  if (profile === "otp") {
    const lines = ["Datum knjiženja;Datum valute;Prejemnik / plačnik;Namen;Breme;Dobro;Referenca"];
    rows.forEach((r) =>
      lines.push(`${d(r.date)};${d(r.date)};${r.payee};${r.memo};${r.amount < 0 ? amt(r.amount) : ""};${r.amount > 0 ? amt(r.amount) : ""};${r.ref}`),
    );
    return lines.join("\r\n");
  }
  const lines = ["date,description,amount,note"];
  rows.forEach((r) => lines.push(`${r.date},"${r.payee}",${(r.amount / 100).toFixed(2)},"${r.memo}"`));
  return lines.join("\r\n");
}

// ---- Izvoz v CSV (FZ-20) ----

export function exportCsv(
  txs: Transaction[],
  state: { accounts: State["accounts"]; categories: Category[] },
): string {
  const accName = new Map(state.accounts.map((a) => [a.id, a.name]));
  const catName = new Map(state.categories.map((c) => [c.id, c.name]));
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = ["Datum;Račun;Prejemnik;Kategorija;Opomba;Znesek"];
  for (const t of txs) {
    const cat = t.transferId
      ? "Prenos"
      : t.splits
          .map((s) => (s.categoryId === INCOME ? "Prejemki" : s.categoryId ? catName.get(s.categoryId) ?? "" : "Brez kategorije"))
          .join(" + ");
    lines.push([fmtDate(t.date), q(accName.get(t.accountId) ?? ""), q(t.payee), q(cat), q(t.memo), amt(t.amount).replace(/^/, t.amount < 0 ? "-" : "")].join(";"));
  }
  // BOM, da Excel pravilno prikaže šumnike.
  return "﻿" + lines.join("\r\n");
}
