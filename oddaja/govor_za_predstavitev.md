# Skrinja – govor za predstavitev (≈ 5 minut)

**1. Naslov (15 s)**
Pozdravljeni, sem Timotej Somer. Predstavil vam bom Skrinjo – aplikacijo za osebni proračun, v kateri vsak evro dobi svojo nalogo.

**2. Problem (40 s)**
Poznate občutek, ko je konec meseca denar porabljen, pa ne veste točno, kam je šel? Danes to rešujemo na dva načina. Z Excelom, kjer moraš vsako transakcijo ročno prepisati iz spletne banke – in večina po nekaj tednih odneha. Ali s tujimi aplikacijami, kot je YNAB, ki pa ne podpirajo OTP banke in NLB, stanejo vsak mesec in naše finančne podatke hranijo v oblaku v tujini.

**3. Uporabnik (30 s)**
Naš tipični uporabnik je Luka, 20-letni študent. Dela prek študentskega servisa, zato ima nereden dohodek. Rad bi videl, kam gre denar, in privarčeval za potovanje – a ne želi ničesar prepisovati ročno in ne plačevati naročnine.

**4. Rešitev (40 s)**
Skrinja združuje tri stvari. Prvič, metodo ničelnega proračuna: ves denar razporediš po kategorijah in vedno veš, koliko lahko še porabiš. Drugič, samodejni uvoz transakcij iz slovenskih bank prek PSD2 ali iz datoteke CSV. In tretjič, podatki ostanejo pri tebi – aplikacija teče na tvojem strežniku, brez naročnine.

**5. Demo – pot 1 (45 s)**
Poglejmo, kako deluje. *(pokaži aplikacijo)* Kliknem »Nova transakcija«, vpišem 12,50 € in Mercator – pravilo samo izbere kategorijo Hrana. Enter, in v štirih klikih je shranjeno. V Proračunu vidim »Še za razporeditev«. Ko razporedim ves denar, kartica postane zelena: vsak evro ima nalogo.

**6. Demo – pot 2 (45 s)**
Še pomembnejša je sinhronizacija z banko. Kliknem »Sinhroniziraj«. Aplikacija preveri soglasje – če je poteklo, ga obnovim v mobilni banki. Nato pridobi transakcije, preskoči tiste, ki že obstajajo, in jih razvrsti po mojih pravilih. Če banka ne odgovori, poskusi trikrat in napako zapiše v dnevnik. Na koncu v seznamu »Za pregled« samo potrdim – in proračun je posodobljen.

**7. Zakaj Skrinja (20 s)**
Excel nima samodejnega uvoza, YNAB ne podpira naših bank in hrani podatke v oblaku. Skrinja je edina, ki združi vse tri: ničelni proračun, slovenske banke in podatke na lastnem strežniku – brezplačno.

**8. Testiranje (30 s)**
Prototip so preizkusili trije uporabniki, vsak brez moje razlage. *(dopolni: koliko nalog so rešili, kaj jih je zmotilo in kaj si spremenil)*

**9. Tehnologija (20 s)**
Prototip je narejen v Next.js in objavljen na Vercelu, da ga lahko preizkusi vsak. Končna različica bo React s strežnikom FastAPI in bazo SQLite v Dockerju, banke pa prek licenciranega ponudnika dostopa.

**10. Naslednji koraki (20 s)**
Do konca novembra strežnik in jedro proračuna, nato uvoz resničnih izvozov, februarja prava povezava z OTP banko, aprila pa izdaja 1.0.

**11. Zaključek (10 s)**
Prototip lahko preizkusite na povezavi na prosojnici – prijava demo, geslo skrinja. Hvala za pozornost. Vprašanja?
