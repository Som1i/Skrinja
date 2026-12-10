// Začetno stanje novega uporabnika: privzete skupine in kategorije, brez računov in transakcij.

import { DEFAULT_NOTIFICATIONS } from "./migrate";
import type { Category, State } from "./types";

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

function categories(): Category[] {
  return [
    { id: "c-najemnina", name: "Najemnina", groupId: G.stalni, hidden: false },
    { id: "c-elektrika", name: "Elektrika in voda", groupId: G.stalni, hidden: false },
    { id: "c-telefon", name: "Telefon in internet", groupId: G.stalni, hidden: false },
    { id: "c-narocnine", name: "Naročnine", groupId: G.stalni, hidden: false },
    { id: "c-hrana", name: "Hrana in trgovina", groupId: G.vsak, hidden: false },
    { id: "c-prevoz", name: "Prevoz in gorivo", groupId: G.vsak, hidden: false },
    { id: "c-zdravje", name: "Zdravje in drogerija", groupId: G.vsak, hidden: false },
    { id: "c-restavracije", name: "Restavracije in kava", groupId: G.vsak, hidden: false },
    { id: "c-rezerva", name: "Rezerva za nepredvideno", groupId: G.cilji, hidden: false },
    { id: "c-potovanje", name: "Potovanje", groupId: G.cilji, hidden: false },
    { id: "c-darila", name: "Darila", groupId: G.cilji, hidden: false },
    { id: "c-zabava", name: "Zabava in hobiji", groupId: G.prosti, hidden: false },
    { id: "c-oblacila", name: "Oblačila", groupId: G.prosti, hidden: false },
  ];
}

export function createEmptyState(name: string, email: string): State {
  return {
    version: 1,
    user: { username: email, name },
    accounts: [],
    groups: structuredClone(groups),
    categories: categories(),
    transactions: [],
    assignments: {},
    rules: [],
    connections: [],
    syncLog: [],
    bankFeed: [],
    settings: { simulateOutage: false, aiEnabled: true, monthlySummary: true },
    conversations: [],
    actionLog: [],
    subscriptionDecisions: {},
    notificationSettings: structuredClone(DEFAULT_NOTIFICATIONS),
    notifications: [],
  };
}
