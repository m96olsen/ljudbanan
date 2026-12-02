# Beslut och öppna frågor

## Beslut

- **Namn och domän:** ljudbanan.se, som domänalias på pangpriser-webbhotellet hos Simply med egen undermapp `~/ljudbanan.se/`.
- **Utseende:** samma stil som pangpriser.nu (layout "Mix 1"): svart sidhuvud, gul #FFD400, Archivo + Inter.
- **Beräkning i webbläsaren:** modellen är portad till JavaScript (`public/assets/modell.js`) med samma formler som Excel-kalkylatorn och Python-skripten (Buller/Buller2/Buller3). Webbhotellet kan inte köra Python.
- **Publicering:** GitHub Actions över SSH, samma upplägg som betteraim.
- **Punktberäkningen körs på knapptryck, inte vid varje flytt**, och koordinaterna nollställs vid omladdning (kartans vy sparas i localStorage). Det tomma läget uppmanar att välja punkter i kartan.
- **Skog hämtas tills vidare från OpenStreetMap** (Overpass, `landuse=forest` och `natural=wood`), i både punktberäkning och spridningskarta. Anropen går via egen mellanstation `public/api/skog.php`, som hämtar i små rutor (0,02°, cachas 30 dygn per ruta i temp, flera Overpass-servrar), med Overpass direkt som reserv. Små frågor svarar stabilt; stora enskilda frågor gav 502. Värm ett område: `/api/skog.php?warm=1&bbox=…`. Test: `/api/skog.php?test=1`. OSM ger var skogen finns men inte höjden, så trädhöjden är ett antagande (förval 18 m, `th=` i adressen). Egna skogspartier och ”ingen skog” finns kvar (`sk=auto|egen|ingen`).
- **Skogsstyrelsens trädhöjd är förberedd men avstängd.** `SKOG.langsLinje` (trädhöjdsraster 1 m, trädtopp = 90:e percentilen i 7 m fönster) och proxyn `public/api/tradhojd.php` finns kvar. Trädhöjdstjänsten svarar 401, och API:et för skogliga grunddata kräver OAuth-nyckel. Konto är begärt (dec 2026). Proxyn läser inloggning från `~/.ljudbanan/skogsstyrelsen.php` på servern.
- **Höjddata går via egen mellanstation** `public/api/hojd.php` (Open-Meteo, hämtar i omgångar med paus och omförsök, cache 180 dygn), med Open-Meteo direkt som reserv. Löste 429 på kartans många punkter. Test: `/api/hojd.php?test=1`.
- Med demohöjddata (ytmodell) kan skogen bli delvis dubbelräknad. Det försvinner med Lantmäteriets markhöjdmodell.

## Öppna frågor

1. **Höjddata från Lantmäteriet.** Markhöjdmodellen och Laserdata Nedladdning, skog är öppna data (CC BY 4.0), men nedladdning kräver inloggning. Frågan till Lantmäteriet: får en publik tjänst hämta data på begäran via ett konto, eller finns ett lämpligare API? Alternativ: ladda ner ett begränsat område i förväg och lägga upp det som egna filer.
2. **Inloggning till Skogsstyrelsens trädhöjdstjänst.** `geodata.skogsstyrelsen.se/.../Tradhojd_3_2/ImageServer` svarar 401 – geodatatjänsten kräver konto trots CC0. Proxyn läser användare/lösenord från `~/.ljudbanan/skogsstyrelsen.php` på servern (utanför git och publiceringen). Alternativ: Skogsstyrelsens API för skogliga grunddata (CC0) eller nedladdade rasterfiler.
3. **Verklig trädhöjd i spridningskartan.** När Skogsstyrelsens data finns: API:et för skogliga grunddata ger medelhöjd per yta, vilket passar remsor längs strålarna bättre än pixelvärden.
3. **Kartunderlag i produktion.** OpenStreetMaps egna servrar är avsedda för lätt användning. Vid mer trafik: egen leverantör eller Lantmäteriets öppna visningstjänster.

## Källangivelse när Lantmäteriets data används

> Terräng: Markhöjdmodell Nedladdning. Skog: Laserdata Nedladdning, skog. © Lantmäteriet, CC BY 4.0. Data har bearbetats.

## Monetisering (påbörjad grund – ej live)

Modell: gratis full detalj i GPSSK:s område; andra koordinater ger maskerat resultat (`xx`); konto + engångsbetalning låser upp ett 5×5 km-område.

Klar grund (additiv, rör inte gratissajten):
- `public/api/lib/modell.php` – PHP-port av modellen, bevisat identisk med JS (`server/parity_*`, 550 fall, |Δ|<1e-13). Paritetstest körs nu även i CI.
- `public/api/lib/gating.php` + `config.php` – gratisområde (justera koordinaterna!) och maskering.
- `public/api/lib/vapen.json` – vapentabellen server-side (klienten kan inte spoofa L1).
- `public/api/berakna.php` – server-side beräkning med gating (fullt innanför, maskerat utanför). **Ännu ej inkopplad i klienten.**
- `server/schema.sql` – databasutkast (konton, köp, områden). Körs för hand senare.

Kvar innan det kan tas i bruk:
1. **Spridningstillstånd lag 2016:319** – tolkning (LMFS 2016:1 m.fl., infobladet 2023-09-18): tillståndskravet gäller spridning av råa flygregistreringar (foto, laserdata m.m.). **Trädhöjd är undantaget** som informationsslaget "Vegetation" (2 kap. 2 §: analys av trädhöjder/vegetationsgränser ur laserdata är ok). Lutning är också undantaget (punkt 5). Ljudbanan sprider ett **beräknat ljudvärde**, inte råa registreringar, och höjdmodell/laserdata hålls server-side (aldrig nedladdning). Ser därmed ut att **inte kräva tillstånd**. Att bekräfta med Lantmäteriet innan debitering (utkast till förfrågan framtaget). Ej jurist.
2. **Byt datakällor till kommersiellt tillåtna** – Lantmäteri-höjd (CC BY) i stället för Open-Meteo (gratisnivå ej kommersiell).
3. **Betalning: Swish Handel** (förberett, ej aktivt). `api/swish_skapa.php` skapar betalning, `api/swish_callback.php` låser upp vid PAID. Hjälpare i `api/lib/swish.php`, konfig i `api/lib/swish_config.php` (läser företag/certifikat/DB från `~/.ljudbanan/swish.php`). Testmiljö = Swish MSS. Kräver: org.nr + Swish Handel-avtal, klientcertifikat på servern, och att DB sätts upp. Endpoints svarar 503 tills dess.
   - Konto (inloggning) kan läggas till ovanpå; gäst­köp via e-post stöds redan i schemat.
4. **Koppla klienten till `berakna.php`** och visa maskerat läge i gränssnittet.
5. Ladda ner Lantmäteri-höjdrutor per upplåst område vid köp (engångs).
