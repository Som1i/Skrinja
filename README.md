# Skrinja – prototip (različica 1.1)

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

### Novo v različici 1.1 (projektna dokumentacija v0.2)

| Pot / funkcija | Zahteve |
| --- | --- |
| **AI pomočnik:** vprašanja o porabi, proračunu, naročninah in napovedi v slovenščini; vsak znesek izračuna orodje, odgovor pokaže klicana orodja in povezavo na upoštevane transakcije; brisanje zgodovine | FZ-26, NFZ-18, ADR-08 |
| Dejanja prek klepeta (prenos med kategorijami, nova transakcija) s kartico »Potrdi«, dnevnikom in razveljavitvijo | FZ-27, NFZ-19 |
| AI predlog kategorije za transakcije brez pravila (oznaka »AI predlog«, sprejem, sprejem + novo pravilo) | FZ-28 |
| Skeniranje računa: trgovec, datum in znesek iz besedila računa; slika le, če jo shraniš | FZ-29 |
| Zaznavanje naročnin (prejemnik, podoben znesek, reden razmik), letni strošek, potrditev/zavrnitev, opozorilo ob podražitvi | FZ-30 |
| Napoved stanja za 14–90 dni z označenim dnem pod ničlo in scenarijem »Kaj, če …« | FZ-31 |
| Obvestila (prekoračitev, iztek soglasja, velika transakcija, podražitev naročnine), Web Push ali ntfy, zasebni način | FZ-32 |
| Mesečni povzetek v naravnem jeziku na pregledu (številke iz istih funkcij kot poročila) | FZ-33 |
| Dvofaktorska prijava TOTP (RFC 6238) s kodo QR in 10 rezervnimi kodami | FZ-34 |
| Vklop in izklop AI funkcij (profil »ai«) | ADR-07, NFZ-16 |

Primeri vprašanj za pomočnika: »Koliko sem novembra porabil za hrano?«, »Koliko lahko še
porabim za restavracije?«, »Katere naročnine plačujem?«, »Prenesi 20 € iz Zabave v Hrano«,
»Dodaj 4,50 € za kavo, gotovina«.

Za preizkus napak sta na strani **Bančne povezave** stikali »Simuliraj izpad banke« in
»Simuliraj potek soglasja«. Vzorčne datoteke CSV so na voljo na strani **Uvoz CSV**.

### Omejitve prototipa

- Podatki so shranjeni v brskalniku (localStorage). V različici 1.0 jih hrani strežnik
  (FastAPI + SQLite) na uporabnikovem strežniku.
- Povezava z bankami je simulirana (peskovnik ponudnika dostopa).
- Geslo je zgoščeno s PBKDF2 v brskalniku (v produkciji Argon2id na strežniku).
- **AI pomočnik je simuliran:** namesto lokalnega jezikovnega modela (Ollama) vprašanje
  razčleni preprost razčlenjevalnik slovenskih vprašanj, ki izbere orodje iz poglavja 6.5.
  Orodja in pravilo »zneske računajo le orodja« so enaka kot v izdaji 1.1.
- **Skeniranje računov:** OCR (Tesseract) v izdaji 1.1 teče na strežniku; prototip ponuja
  vzorčne račune, pri lastni fotografiji pa besedilo vneseš ali prilepiš sam.
- **Obvestila:** Web Push nadomešča Notification API brskalnika; zahteva na ntfy se ne pošlje.
- Koda TOTP je prava in deluje z aplikacijami za overjanje; skrivnost je v prototipu shranjena
  v brskalniku (v produkciji šifrirana z AES-256-GCM na strežniku).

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

Next.js 16 (App Router), React 19, TypeScript, lucide-react (ikone), qrcode (koda QR za 2FA).
Grafi so narejeni neposredno v SVG, brez dodatnih knjižnic.

## Struktura

- `src/lib/` – logika: proračun (`budget.ts`), simulirana banka (`bank.ts`), CSV
  (`csv.ts`), pravila (`rules.ts`), kriptografija (`crypto.ts`), demo podatki (`seed.ts`),
  naročnine in napoved (`recurring.ts`), obvestila (`notifications.ts`), TOTP (`totp.ts`),
  skeniranje računov (`receipt.ts`), nadgradnja shranjenih podatkov (`migrate.ts`)
- `src/lib/ai/` – AI pomočnik: orodja (`tools.ts`), simuliran model (`assistant.ts`),
  predlogi kategorij (`categorize.ts`), mesečni povzetek (`summary.ts`)
- `src/components/` – zasloni in skupni gradniki
- `src/app/globals.css` – oblikovni sistem (teme, barve, komponente)
