// Preveri uvoz transakcij iz banke: podvojitve, kategorije po pravilih in začetno stanje. Zagon: npx tsx scripts/bank-sync.check.ts
import assert from "node:assert/strict";
import { accountBalance } from "../src/lib/budget";
import { applySync, type BankConnection } from "../src/lib/banking/client";
import { createEmptyState } from "../src/lib/seed";

const s = createEmptyState("Ana", "ana@example.com");
s.rules.push({ id: "r1", field: "payee", op: "vsebuje", value: "Mercator", categoryId: "c-hrana" });
const conn = { id: "bc-1", provider: "enable", bank_name: "OTP banka", accounts: [] } as unknown as BankConnection;
const mapping = [{ remoteId: "r-1", accountId: "a-otp", iban: "SI56 0400 1234" }];
const txs = [
  { id: "e1", date: "2026-11-20", amount: 120000, payee: "Delodajalec", memo: "Plača" },
  { id: "e2", date: "2026-12-01", amount: -4590, payee: "MERCATOR D.D.", memo: "" },
];

assert.equal(applySync(s, conn, mapping, [{ remoteId: "r-1", balance: 200000, transactions: txs }], ["t1", "t2"]), 2);
const acc = s.accounts.find((a) => a.id === "a-otp")!;
assert.equal(acc.name, "OTP banka ·1234");
assert.equal(accountBalance(s, "a-otp"), 200000, "stanje se ujema z banko");
assert.equal(acc.startDate, "2026-11-20");
assert.equal(s.transactions[1].splits[0].categoryId, "c-hrana", "pravilo razvrsti Mercator");
assert.equal(s.transactions[0].status, "nova");

// Druga sinhronizacija s prekrivanjem: e2 se ne podvoji, začetno stanje ostane.
assert.equal(applySync(s, conn, mapping, [{ remoteId: "r-1", balance: 190000, transactions: [txs[1], { id: "e3", date: "2026-12-05", amount: -10000, payee: "Petrol", memo: "" }] }], ["t3", "t4"]), 1);
assert.equal(s.transactions.length, 3);
assert.equal(accountBalance(s, "a-otp"), 190000);
console.log("bank sync: OK");
