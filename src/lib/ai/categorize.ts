// AI predlog kategorije za transakcije brez ujemajočega pravila (FZ-28).
// Prototip: namesto lokalnega LLM (Ollama) uporablja vnaprej pripravljeno »znanje«
// o slovenskih trgovcih in zgodovino uporabnika. Pravila (FZ-13) imajo vedno prednost:
// funkcija se kliče le, ko matchCategory vrne null.

import { payeeKey } from "../recurring";
import { INCOME, type State } from "../types";

/** Ključne besede trgovca/opombe → besede, ki jih iščemo v imenih kategorij. */
const KNOWLEDGE: { words: string[]; category: string[] }[] = [
  { words: ["mercator", "spar", "interspar", "tus", "hofer", "lidl", "eurospin", "jager", "trgovina", "market"], category: ["hran", "trgovin", "zivil"] },
  { words: ["kavarna", "cafe", "caffe", "bar", "pizzer", "restavracija", "gostilna", "burger", "mcdonald", "wolt", "glovo", "kava", "cacao"], category: ["restavrac", "kava"] },
  { words: ["bolt", "uber", "taxi", "lpp", "arriva", "nomago", "petrol", "omv", "mol", "gorivo", "parkir", "sz potnisk", "vlak", "avtobus"], category: ["prevoz", "gorivo"] },
  { words: ["dm", "muller", "lekarna", "drogerie", "zdravstv", "optika", "zobozdrav"], category: ["zdrav", "droger"] },
  { words: ["telekom", "a1", "telemach", "t 2", "hot mobil", "internet", "mobilno"], category: ["telefon", "internet"] },
  { words: ["netflix", "spotify", "hbo", "disney", "youtube", "apple", "icloud", "google one", "chatgpt", "naročnina", "narocnina"], category: ["narocnin"] },
  { words: ["zara", "h m", "hm", "hervis", "deichmann", "nike", "adidas", "oblacil"], category: ["oblacil"] },
  { words: ["elektro", "energija", "plin", "vodovod", "snaga", "komunal", "voda"], category: ["elektrik", "voda"] },
  { words: ["steam", "playstation", "xbox", "kino", "cineplexx", "koncert", "eventim", "igra", "fitnes", "hobi"], category: ["zabav", "hobi"] },
  { words: ["ryanair", "booking", "airbnb", "hotel", "letalsk", "potovanj"], category: ["potovanj"] },
  { words: ["rojstni dan", "darilo", "cvetlicarn"], category: ["darila"] },
  { words: ["najemnina", "stanarina"], category: ["najemnin"] },
];

function norm(s: string): string {
  return s.toLocaleLowerCase("sl-SI").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export interface Suggestion {
  categoryId: string;
  reason: string;
}

export function suggestCategory(state: State, tx: { payee: string; memo: string; amount: number }): Suggestion | null {
  if (!state.settings.aiEnabled) return null;
  const text = ` ${payeeKey(tx.payee)} ${norm(tx.memo)} `;

  // 1. Prejemki: priliv brez pravila je skoraj vedno prejemek.
  if (tx.amount > 0 && !/vracil|povracil|refund/.test(text)) {
    return { categoryId: INCOME, reason: "priliv na račun" };
  }

  // 2. Zgodovina: isti prejemnik je bil že ročno razvrščen.
  const key = payeeKey(tx.payee);
  const prev = [...state.transactions]
    .reverse()
    .find((t) => t.status === "potrjena" && t.splits.length === 1 && t.splits[0].categoryId && payeeKey(t.payee) === key);
  if (prev?.splits[0].categoryId) return { categoryId: prev.splits[0].categoryId, reason: "enak prejemnik v preteklosti" };

  // 3. Znanje o trgovcih in besedah v opombi.
  const cats = state.categories.filter((c) => !c.hidden).map((c) => ({ id: c.id, n: norm(c.name) }));
  for (const k of KNOWLEDGE) {
    const hit = k.words.find((w) => text.includes(` ${w}`) || text.includes(`${w} `));
    if (!hit) continue;
    const cat = cats.find((c) => k.category.some((stem) => c.n.includes(stem)));
    if (cat) return { categoryId: cat.id, reason: `»${hit}« običajno spada sem` };
  }
  return null;
}
