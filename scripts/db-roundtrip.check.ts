// Preveri, da preslikava stanje → vrstice → stanje ne izgubi podatkov. Zagon: npx tsx scripts/db-roundtrip.check.ts
import assert from "node:assert/strict";
import { fromRows, snapshotOf, toRows } from "../src/lib/db";
import { createEmptyState } from "../src/lib/seed";
import { INCOME } from "../src/lib/types";

const s = createEmptyState("Ana", "ana@example.com");
s.user.totp = { secret: "JBSWY3DPEHPK3PXP", backupHashes: ["h1", "h2"], enabledAt: "2026-12-01T10:00:00.000Z" };
s.accounts.push({ id: "a1", name: "Tekoči", type: "tekoci", iban: "SI56 1", startBalance: 10000, startDate: "2026-11-01" });
s.categories[0].goal = { amount: 50000, by: "2027-06" };
s.transactions.push(
  { id: "t1", accountId: "a1", date: "2026-12-02", amount: 80000, payee: "Plača", memo: "", splits: [{ categoryId: INCOME, amount: 80000 }], status: "potrjena", source: "rocno" },
  { id: "t2", accountId: "a1", date: "2026-12-03", amount: -3000, payee: "Spar", memo: "m", splits: [{ categoryId: "c-hrana", amount: -2000 }, { categoryId: null, amount: -1000 }], status: "nova", source: "csv", externalId: "csv-x", receipt: { text: "SKUPAJ 30,00", time: "2026-12-03T08:00:00.000Z" } },
  { id: "t3", accountId: "zbrisan", date: "2026-12-03", amount: -1, payee: "x", memo: "", splits: [], status: "potrjena", source: "rocno" },
);
s.assignments = { "2026-12": { "c-hrana": 20000, "c-ne-obstaja": 5 } };
s.rules.push({ id: "r1", field: "payee", op: "vsebuje", value: "Plača", categoryId: INCOME }, { id: "r2", field: "payee", op: "je", value: "Spar", categoryId: "c-hrana" });
s.conversations.push({ id: "p1", title: "Hrana", created: "2026-12-05T09:00:00.000Z", updated: "2026-12-05T09:01:00.000Z", messages: [{ id: "m1", role: "uporabnik", text: "Koliko?", time: "2026-12-05T09:00:00.000Z" }] });
s.subscriptionDecisions = { netflix: "potrjena" };

const rows = toRows(s, "u1");
assert.equal(rows.transactions.length, 2, "transakcija na neobstoječem računu se izpusti");
assert.equal(rows.budget_assignments.length, 1, "dodelitev neobstoječi kategoriji se izpusti");
assert.deepEqual(rows.transaction_splits.find((r) => r.transaction_id === "t1"), { user_id: "u1", transaction_id: "t1", position: 0, category_id: null, is_income: true, amount: 80000 });

const back = fromRows(rows as never, "ana@example.com");
const expected = { ...s, transactions: s.transactions.filter((t) => t.id !== "t3"), assignments: { "2026-12": { "c-hrana": 20000 } } };
assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(expected)));
assert.deepEqual(snapshotOf(back, "u1"), snapshotOf(expected as typeof s, "u1"));
console.log("db round-trip: OK");
