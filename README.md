# 🇸🇮 Časolov — polet skozi slovensko zgodovino (0 – danes)

Interaktivna dnevna igra slovenske zgodovine po vzoru **Eraly.io**.

## 🛸 Kako deluje igra?
- **Dnevni izziv brez ponavljanja:** vsak dan je iz vsakega sklopa izbran en dogodek; v vsakem ciklu (toliko dni, kolikor ima sklop dogodkov) pride na vrsto vsak dogodek sklopa natanko enkrat, med dvema ponovitvama pa je vedno vsaj pol cikla.
- **Popotovanje od leta `0` do sedanjega leta:** Tvoj časoplov s popotnikom štarta v **letu 0**. V vsaki igri dobiš **5 zgodovinskih dogodkov** iz slovenske zgodovine (od rimske Emone in Karantanije do osamosvojitve in sodobne Slovenije).
- **⏱️ 20 sekund na vprašanje:** Za vsak dogodek imaš natanko **20 sekund**, da vpišeš letnico. Če čas poteče brez odgovora, motor časoplova obstane (`0 točk`, `+0 let premika`).
- **60fps animacija poleta skozi 5 zgodovinskih dob:** Po vsakem odgovoru časoplov poleti čez drsečo pokrajino slovenskih zgodovinskih mejnikov (*Rimska Emona*, *Knežji kamen*, *Brižinski spomeniki*, *Blejski otok*, *Grad Celjskih grofov*, *Trubarjev Katekizem*, *Južna železnica*, *Aljažev stolp*, *Plečnikova Ljubljana*, *Samostojna Slovenija 1991* ➔ *Portal sedanjosti*).
- **⚡ Zlato nebo (Golden Sky):** Ob zadetku točne letnice (`0 let` odstopanja) se nebo obarva v zlato barvo.
- **🎯 Ekskluzivni cilj:** V **sedanje leto** (leto izziva, samodejno iz datuma) priletiš **zgolj in samo, če zadeneš vseh 5 letnic točno v nulo!**

## ✨ Doživetje
- **Zvok in vibracija** (sintetizirano v brskalniku, brez datotek): motor, ki sledi hitrosti, prehodi obdobij, zlati zvončki, tiktakanje zadnjih sekund — izklop z gumbom v zgornji vrstici.
- **Veliki finale:** po 5. vprašanju časoplov ponovi celotno pot krog za krogom.
- **Deljenje slike** (PNG 1080 × 1350) in besedila, **odštevanje** do novega dnevnega izziva.
- **Drsnik v razponu obdobja** vprašanja z lebdečo letnico.
- **Zbirka 13 mejnikov**, ki se odklenejo ob preletu, **koledar izzivov** in **statistika** z napredkom ter natančnostjo po obdobjih.
- Temna in pergamentna svetla tema (tudi z dnevnim nebom), podpora za zmanjšano gibanje in bralnike zaslona.

## 👥 Zasebne sobe
- Ustvari sobo, pošlji povezavo `…/#soba-KODA` prijateljem in vsak dan primerjajte, kdo je priletel najdlje.
- **Brez prijave:** vzdevek in skrivni ključ si zapomni brskalnik.
- Rezultat dnevnega izziva se po igri pošlje sam; **strežnik točke izračuna sam** iz odgovorov.
- Rezultate prijateljev za izbrani dan vidiš šele, ko ta dan odigraš sam. Poleg dneva je še lestvica zadnjih 7 dni.
- Namestitev: glej [DEPLOY.md](DEPLOY.md).

## 📂 Zgradba projekta

Datoteke igre so v mapi `public/`, strežnik v `worker/`.
- `index.html` — Vstopni meni, igralni oder s 60fps Canvas časoplovom, arhiv dni in statistika
- `style.css` — Oblikovni sistem »kinematografski atlas«: temna in pergamentna svetla tema, Fraunces + Inter, steklene površine, sij v barvi obdobja, animacije in odzivna postavitev
- `events.js` — Baza **588 dogodkov** slovenske zgodovine v 5 kronoloških sklopih (vsak najmanj 100), vključno z **rojstvi in smrtmi pomembnih Slovencev** (`6 n. št. – 2025`)
- `scene.js` — `EralySceneRenderer`: potek poleta skozi čas, HUD, odometer letnice in risbe mejnikov
- `papir.js` — papirnati prizor (Canvas): plasti papirja, luna z letnico, pokrajina, časoplov, sličice v zbirki
- `audio.js` — Sintetizirani zvočni učinki (Web Audio) in vibracija
- `core.js` — Skupno jedro (izbor dnevnih dogodkov, točkovanje), ki ga uporabljata igra in strežnik
- `rooms.js` — Vmesnik zasebnih sob
- `worker/index.js`, `migrations/`, `wrangler.toml` — Cloudflare Worker z bazo D1 (API za sobe)
- `app.js` — Igralni pogon, 20-sekundni odštevalnik in zaporedje razkritja rezultata po pristanku
