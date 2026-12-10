// Demo podatki za prototip. Datumi so relativni na današnji dan, da je
// prototip vedno »svež«, ne glede na to, kdaj ga nekdo odpre.

import { DEFAULT_NOTIFICATIONS } from "./migrate";
import { addDays, addMonths, currentMonth, today } from "./format";
import { INCOME, type Category, type FeedTx, type State, type Transaction } from "./types";

export const DEMO_USERNAME = "demo";
export const DEMO_PASSWORD = "skrinja";
export const DEMO_SALT = "c2tyaW5qYS1kZW1vLXNvbA==";

const G = {
  stalni: "g-stalni",
  vsak: "g-vsakdanji",
  cilji: "g-cilji",
  prosti: "g-prosti",
};

const groups = [
  { id: G.stalni, name: "Stalni stroški" },
  { id: G.vsak, name: "Vsakdanji stroški" },
  { id: G.cilji, name: "Prihranki in cilji" },
  { id: G.prosti, name: "Prosti čas" },
];

function categories(month: string): Category[] {
  return [
    { id: "c-najemnina", name: "Najemnina", groupId: G.stalni, hidden: false },
    { id: "c-elektrika", name: "Elektrika in voda", groupId: G.stalni, hidden: false },
    { id: "c-telefon", name: "Telefon in internet", groupId: G.stalni, hidden: false },
    { id: "c-narocnine", name: "Naročnine", groupId: G.stalni, hidden: false },
    { id: "c-hrana", name: "Hrana in trgovina", groupId: G.vsak, hidden: false },
    { id: "c-prevoz", name: "Prevoz in gorivo", groupId: G.vsak, hidden: false },
    { id: "c-zdravje", name: "Zdravje in drogerija", groupId: G.vsak, hidden: false },
    { id: "c-restavracije", name: "Restavracije in kava", groupId: G.vsak, hidden: false },
    { id: "c-rezerva", name: "Rezerva za nepredvideno", groupId: G.cilji, hidden: false, goal: { amount: 150000, by: addMonths(month, 8) } },
    { id: "c-potovanje", name: "Potovanje", groupId: G.cilji, hidden: false, goal: { amount: 120000, by: addMonths(month, 7) } },
    { id: "c-darila", name: "Darila", groupId: G.cilji, hidden: false, goal: { amount: 25000, by: addMonths(month, 1) } },
    { id: "c-zabava", name: "Zabava in hobiji", groupId: G.prosti, hidden: false },
    { id: "c-oblacila", name: "Oblačila", groupId: G.prosti, hidden: false },
  ];
}

let seq = 0;
function tx(
  accountId: string,
  date: string,
  amount: number,
  payee: string,
  categoryId: string | null,
  extra: Partial<Transaction> = {},
): Transaction {
  seq += 1;
  return {
    id: `t-seed-${seq}`,
    accountId,
    date,
    amount,
    payee,
    memo: "",
    splits: categoryId === undefined ? [] : [{ categoryId, amount }],
    status: "potrjena",
    source: "rocno",
    ...extra,
  };
}

export function createDemoState(): State {
  seq = 0;
  const M = currentMonth();
  const M1 = addMonths(M, -1);
  const M2 = addMonths(M, -2);
  const start = `${M2}-01`;
  const t = today();

  const accounts: State["accounts"] = [
    { id: "a-otp", name: "OTP tekoči račun", type: "tekoci", iban: "SI56 0400 1004 8123 456", startBalance: 84250, startDate: start, source: "banka", connectionId: "bc-otp" },
    { id: "a-nlb", name: "NLB Osebni račun", type: "tekoci", iban: "SI56 0201 0025 9876 543", startBalance: 31220, startDate: start, source: "banka", connectionId: "bc-nlb" },
    { id: "a-gotovina", name: "Denarnica", type: "gotovina", startBalance: 6500, startDate: start, source: "rocno" },
    { id: "a-prihranki", name: "Varčevalni račun", type: "prihranki", startBalance: 120000, startDate: start, source: "rocno" },
  ];

  const txs: Transaction[] = [];
  const bank = (id: string, extra: Partial<Transaction> = {}): Partial<Transaction> => ({
    source: "banka",
    externalId: id,
    ...extra,
  });

  // Vzorec meseca, ki se ponovi za zadnje tri mesece.
  [M2, M1, M].forEach((m, i) => {
    const k = m;
    const push = (acc: string, d: number, amount: number, payee: string, cat: string | null, extra: Partial<Transaction> = {}) => {
      const iso = `${m}-${String(d).padStart(2, "0")}`;
      if (iso > t) return; // ne ustvarjamo prihodnjih transakcij
      txs.push(tx(acc, iso, amount, payee, cat, extra));
    };

    // Netflix se v tekočem mesecu podraži (opozorilo na strani Naročnine, FZ-30).
    // Spremenljivi stroški se med meseci razlikujejo, stalni (naročnine, najemnina) ne.
    const v = (cents: number) => Math.round(cents * [1, 1.27, 0.81][i]);
    push("a-otp", 1, 72000 + i * 4500, "e-Študentski servis", INCOME, bank(`otp-${k}-1`, { memo: "Izplačilo za delo" }));
    push("a-nlb", 2, 25000, "Starši – žepnina", INCOME, bank(`nlb-${k}-1`));
    push("a-otp", 3, -32000, "Najemnina – Kovač", "c-najemnina", bank(`otp-${k}-2`, { memo: "Najemnina sobe" }));
    push("a-otp", 4, v(-4790), "Mercator", "c-hrana", bank(`otp-${k}-3`));
    push("a-otp", 5, i === 2 ? -1499 : -1299, "Netflix", "c-narocnine", bank(`otp-${k}-4`));
    push("a-otp", 5, -1099, "Spotify", "c-narocnine", bank(`otp-${k}-5`));
    push("a-nlb", 7, -2490, "Telekom Slovenije", "c-telefon", bank(`nlb-${k}-2`));
    push("a-otp", 8, v(-5520), "Petrol", "c-prevoz", bank(`otp-${k}-6`, { memo: "Gorivo" }));
    push("a-gotovina", 9, v(-380), "Kavarna Rog", "c-restavracije");
    push("a-otp", 11, v(-3215), "Lidl", "c-hrana", bank(`otp-${k}-7`));
    push("a-otp", 12, v(-1870), "dm drogerie", "c-zdravje", bank(`otp-${k}-8`));
    push("a-otp", 14, -6340 - i * 410, "Elektro energija", "c-elektrika", bank(`otp-${k}-9`));
    push("a-otp", 15, v(-2890), "Spar", "c-hrana", bank(`otp-${k}-10`));
    push("a-gotovina", 16, v(-1200), "Kino Komuna", "c-zabava");
    push("a-otp", 18, v(-4560), "Hofer", "c-hrana", bank(`otp-${k}-11`));
    push("a-nlb", 20, -2100, "LPP Urbana", "c-prevoz", bank(`nlb-${k}-3`, { memo: "Mesečna vozovnica" }));
    push("a-otp", 22, v(-1650), "Pizzerija Foculus", "c-restavracije", bank(`otp-${k}-12`));
    push("a-otp", 24, -3999 - i * 1000, "Zara", "c-oblacila", bank(`otp-${k}-13`));
    push("a-otp", 26, v(-3870), "Mercator", "c-hrana", bank(`otp-${k}-14`));
    push("a-otp", 28, v(-2400), "Lekarna Ljubljana", "c-zdravje", bank(`otp-${k}-15`));
  });

  // Prenos med lastnima računoma (FZ-15).
  const trDate = `${M1}-10`;
  if (trDate <= t) {
    txs.push(
      { id: "t-tr-1a", accountId: "a-otp", date: trDate, amount: -10000, payee: "Prenos: Varčevalni račun", memo: "Mesečno varčevanje", splits: [], status: "potrjena", source: "rocno", transferId: "t-tr-1b" },
      { id: "t-tr-1b", accountId: "a-prihranki", date: trDate, amount: 10000, payee: "Prenos: OTP tekoči račun", memo: "Mesečno varčevanje", splits: [], status: "potrjena", source: "rocno", transferId: "t-tr-1a" },
    );
  }

  // Razdeljena transakcija (FZ-14).
  const splitDate = `${M1}-19`;
  if (splitDate <= t) {
    txs.push({
      id: "t-split-1", accountId: "a-otp", date: splitDate, amount: -8640, payee: "Interspar",
      memo: "Večji nakup", status: "potrjena", source: "banka", externalId: `otp-${M1}-split`,
      splits: [
        { categoryId: "c-hrana", amount: -5890 },
        { categoryId: "c-zdravje", amount: -1250 },
        { categoryId: "c-darila", amount: -1500 },
      ],
    });
  }

  // Nekaj transakcij čaka na pregled (FZ-12).
  txs.push(
    { ...tx("a-otp", t, -2180, "Tuš", "c-hrana", bank(`otp-${M}-rev1`)), status: "nova" },
    // Brez ujemajočega pravila → AI predlog kategorije (FZ-28).
    { ...tx("a-otp", t, -1590, "Bolt", null, bank(`otp-${M}-rev2`, { memo: "Prevoz" })), status: "nova", suggestedCategoryId: "c-prevoz" },
  );

  // Dodelitve po mesecih.
  const base: Record<string, number> = {
    "c-najemnina": 32000, "c-elektrika": 7000, "c-telefon": 2500, "c-narocnine": 2400,
    "c-hrana": 22000, "c-prevoz": 8000, "c-zdravje": 4500, "c-restavracije": 3000,
    "c-rezerva": 10000, "c-potovanje": 12000, "c-darila": 3000, "c-zabava": 2500, "c-oblacila": 4000,
  };
  const assignments: State["assignments"] = {
    // Ob začetku je del prihrankov namenjen rezervi in potovanju.
    [M2]: { ...base, "c-rezerva": 110000, "c-potovanje": 52000 },
    [M1]: { ...base, "c-oblacila": 5000, "c-potovanje": 15000 },
    [M]: { "c-najemnina": 32000, "c-elektrika": 7000, "c-telefon": 2500, "c-narocnine": 2400, "c-hrana": 20000, "c-prevoz": 8000, "c-zdravje": 4500, "c-restavracije": 3000, "c-zabava": 2500 },
  };

  const cats = categories(M);

  const rules: State["rules"] = [
    { id: "r-1", field: "payee", op: "vsebuje", value: "Mercator", categoryId: "c-hrana" },
    { id: "r-2", field: "payee", op: "vsebuje", value: "Spar", categoryId: "c-hrana" },
    { id: "r-3", field: "payee", op: "vsebuje", value: "Lidl", categoryId: "c-hrana" },
    { id: "r-4", field: "payee", op: "vsebuje", value: "Hofer", categoryId: "c-hrana" },
    { id: "r-5", field: "payee", op: "vsebuje", value: "Tuš", categoryId: "c-hrana" },
    { id: "r-6", field: "payee", op: "vsebuje", value: "Petrol", categoryId: "c-prevoz" },
    { id: "r-7", field: "payee", op: "vsebuje", value: "Netflix", categoryId: "c-narocnine" },
    { id: "r-8", field: "payee", op: "vsebuje", value: "Spotify", categoryId: "c-narocnine" },
    { id: "r-9", field: "payee", op: "vsebuje", value: "Študentski servis", categoryId: INCOME },
    { id: "r-10", field: "payee", op: "vsebuje", value: "Telekom", categoryId: "c-telefon" },
    { id: "r-11", field: "payee", op: "vsebuje", value: "Lekarna", categoryId: "c-zdravje" },
  ];

  const connections: State["connections"] = [
    { id: "bc-otp", bank: "OTP banka", status: "aktivna", consentId: "cns-7f3a91", consentUntil: addDays(t, 142), lastSync: new Date(Date.now() - 26 * 3600_000).toISOString(), tokenEncrypted: "gcm:Qm9n…3vXA" },
    // Soglasje kmalu poteče → opozorilo (FZ-10).
    { id: "bc-nlb", bank: "NLB", status: "aktivna", consentId: "cns-2c81de", consentUntil: addDays(t, 5), lastSync: new Date(Date.now() - 30 * 3600_000).toISOString(), tokenEncrypted: "gcm:x8Lk…p0Qe" },
  ];

  const syncLog: State["syncLog"] = [
    { id: "s-1", time: new Date(Date.now() - 26 * 3600_000).toISOString(), connectionId: "bc-otp", bank: "OTP banka", result: "uspeh", newCount: 3, skipped: 0, attempts: 1 },
    { id: "s-2", time: new Date(Date.now() - 30 * 3600_000).toISOString(), connectionId: "bc-nlb", bank: "NLB", result: "uspeh", newCount: 1, skipped: 0, attempts: 1 },
    { id: "s-3", time: new Date(Date.now() - 50 * 3600_000).toISOString(), connectionId: "bc-otp", bank: "OTP banka", result: "napaka", newCount: 0, skipped: 0, attempts: 3, message: "Banka ni odgovorila (HTTP 503) po 3 poskusih." },
  ];

  // Transakcije, ki »čakajo« pri banki in se pojavijo ob prvi sinhronizaciji.
  const bankFeed: FeedTx[] = [
    // Že uvožena (1. v mesecu) → sinhronizacija jo preskoči (ujemanje po ID-ju banke).
    { bankTxId: `otp-${M}-1`, bankAccountKey: "a-otp", date: `${M}-01`, amount: 81000, payee: "e-Študentski servis", memo: "Izplačilo za delo" },
    { bankTxId: `otp-${M}-f1`, bankAccountKey: "a-otp", date: t, amount: -2745, payee: "Mercator Center", memo: "Nakup s kartico" },
    { bankTxId: `otp-${M}-f2`, bankAccountKey: "a-otp", date: t, amount: -4100, payee: "Petrol d.d.", memo: "Gorivo" },
    { bankTxId: `otp-${M}-f3`, bankAccountKey: "a-otp", date: t, amount: -1499, payee: "Steam", memo: "Igra" },
    { bankTxId: `otp-${M}-f4`, bankAccountKey: "a-otp", date: t, amount: -890, payee: "Kavarna Cacao", memo: "" },
    { bankTxId: `nlb-${M}-f1`, bankAccountKey: "a-nlb", date: t, amount: -2490, payee: "Telekom Slovenije", memo: "Račun za mobilno telefonijo" },
    { bankTxId: `nlb-${M}-f2`, bankAccountKey: "a-nlb", date: t, amount: 5000, payee: "Babica Marija", memo: "Za rojstni dan" },
  ];

  return {
    version: 1,
    user: { username: DEMO_USERNAME, name: "Luka", salt: DEMO_SALT, passwordHash: "" },
    accounts,
    groups,
    categories: cats,
    transactions: txs,
    assignments,
    rules,
    connections,
    syncLog,
    bankFeed,
    settings: { simulateOutage: false, aiEnabled: true, monthlySummary: true },
    conversations: [],
    actionLog: [],
    subscriptionDecisions: {},
    notificationSettings: structuredClone(DEFAULT_NOTIFICATIONS),
    notifications: [],
  };
}
