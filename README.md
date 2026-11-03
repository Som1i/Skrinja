# Skrinja – prototip

Prototip lokalno gostovane aplikacije za osebni proračun po metodi ničelnega proračuna
(»vsak evro dobi nalogo«), s samodejnim uvozom transakcij iz slovenskih bank.

**Demo prijava:** uporabnik `demo`, geslo `skrinja`

## Kaj prototip pokriva

| Pot / funkcija | Zahteve |
| --- | --- |
| **Pot 1 – vnos in razporeditev:** nova transakcija (≤ 4 kliki) → Proračun → razporedi »Še za razporeditev« | FZ-03, FZ-05, FZ-06, NFZ-10 |
| **Pot 2 – sinhronizacija z banko:** preveri soglasje → pridobi transakcije (3 poskusi) → preskoči podvojene → pravila → »Za pregled« → potrditev → proračun se osveži | FZ-08–FZ-10, FZ-12, NFZ-09 |
| Prijava, zaklep po 5 napačnih poskusih | FZ-01 |
| Računi, skupno stanje, prenos med računi | FZ-02, FZ-15 |
| Kategorije in skupine (dodaj, preimenuj, skrij, izbriši s prenosom) | FZ-04 |
| Uvoz CSV (OTP banka, NLB, splošno) brez podvojitev | FZ-07 |
| Pravila za razvrščanje | FZ-13 |
| Razdeljene transakcije | FZ-14 |
| Poročila (poraba, prejemki/odhodki, neto vrednost) | FZ-16 |
| Cilji kategorij | FZ-17 |
| Šifrirana varnostna kopija in obnova | FZ-19 |
| Izvoz CSV (Excel, šumniki) | FZ-20 |
| Mobilni prikaz in PWA | FZ-21 |
| Slovenska oblika zneskov in datumov | FZ-23 |
| Dnevnik sinhronizacij | FZ-24 |
| Preklic bančne povezave | FZ-25 |
| Temna (črno-vijolična) in svetla tema | – |

Za preizkus napak sta na strani **Bančne povezave** stikali »Simuliraj izpad banke« in
»Simuliraj potek soglasja«. Vzorčne datoteke CSV so na voljo na strani **Uvoz CSV**.

### Omejitve prototipa

- Podatki so shranjeni v brskalniku (localStorage). V različici 1.0 jih hrani strežnik
  (FastAPI + SQLite) na uporabnikovem strežniku.
- Povezava z bankami je simulirana (peskovnik ponudnika dostopa).
- Geslo je zgoščeno s PBKDF2 v brskalniku (v produkciji Argon2id na strežniku).

## Zagon

```bash
npm install
npm run dev
```

Aplikacija teče na http://localhost:3000.

## Objava na Vercelu

1. Repozitorij naloži na GitHub.
2. Na [vercel.com](https://vercel.com) izberi **Add New → Project** in uvozi repozitorij.
   Vercel sam prepozna Next.js; nastavitve pusti privzete in klikni **Deploy**.

Ali z ukazno vrstico:

```bash
npx vercel
```

## Tehnologije

Next.js 16 (App Router), React 19, TypeScript, lucide-react (ikone). Grafi so narejeni
neposredno v SVG, brez dodatnih knjižnic.

## Struktura

- `src/lib/` – logika: proračun (`budget.ts`), simulirana banka (`bank.ts`), CSV
  (`csv.ts`), pravila (`rules.ts`), kriptografija (`crypto.ts`), demo podatki (`seed.ts`)
- `src/components/` – zasloni in skupni gradniki
- `src/app/globals.css` – oblikovni sistem (teme, barve, komponente)
