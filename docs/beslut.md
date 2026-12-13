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

- **Spridningskartan räknas som Buller3 i bearbetade områden** (dec 2026): `api/stralar.php` skickar mark- och trädhöjd längs strålar (vinkelsteg, 2 m profil) ur rutnäten; webbläsaren räknar en punkt var 10:e meter från 50 m med samma modell och ritar fyllda nivåband + konturer (öar och hål syns). Verifierat mot Buller3:s `berakna_strale` på samma data: identisk räckvidd. Utanför bearbetade områden används den äldre strålmetoden (längsta avstånd per stråle). Standard vinkelsteg 5°.

- **3D-studie (prototyp, dec 2026):** `public/studie/` – stegsida och resultatsida i Soltvilling-stil (3D-vy, en stor siffra, upplåsningsruta). Terräng och trädhöjd ur de bearbetade laserrutnäten via `api/ruta.php` (kvadrat runt skjutplatsen), hus ur OpenStreetMap via `api/hus.php` (Overpass, cache 30 dygn). Husens höjd tas ur laserrutnätet (taket syns som "trädhöjd"), och husens celler räknas inte som skog. Nivån räknas vid husväggen närmast skjutplatsen med samma modell (`BM.profil` + `BM.lm`). Husen skärmar inte i beräkningen. Saknas laserdata visas demoterräng. Three.js 0.160 från unpkg. Upplåsningen är bara utseende än (gratis inom GPSSK-området, suddigt utanför).
- **Solstudie (prototyp, dec 2026):** `public/sol/` – sol och skuggor över ett hus hela året, i samma upplägg som 3D-studien. Adress via `api/adress.php` (Nominatim, cache 90 dygn, högst ett anrop per sekund). Flikar: Verklighet (skuggor i 3D med tid- och månadsreglage), Soltimmar (marken, 2 m), Fasader och ljus (fönsterhöjd), Solel (takytor, kalibrerat mot ca 960 kWh/m² och år horisontellt). Skuggor räknas med horisont i 72 riktningar ur ytmodellen mark + laserhöjd (träd och tak), egna huset undantaget. Solens läge: NOAA (`public/sol/sun.js`, test i `tests/sol.test.mjs`). Takform uppskattad: sadeltak 27° om fotavtrycket är nästan rektangulärt. Laserdata finns bara i bearbetade områden; annars demoterräng. Gemensam datakod för båda studierna i `public/studie/data.js`.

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
1. **Spridningstillstånd lag 2016:319 – KLART, krävs inte.** Lantmäteriet (svar 2026-12-03, tillstandsarenden@lm.se): all geodata LM tillhandahåller, och produkter man själv bearbetat fram ur den, är redan granskade och får spridas i hela Sverige. Tillstånd krävs bara för nyinsamlad data. Gäller både LM-höjd och trädhöjd härledd ur laserdata. Inget tillstånd behövs för ljudbanan.
2. **Områdesexport: markhöjd + trädhöjd ur Lantmäteriets laserdata** (vald väg dec 2026). Skogsstyrelsens trädhöjd är bara öppen för myndigheter i Geodatasamverkan, så trädhöjd räknas själv ur Laserdata Nedladdning skog, som i Buller3. Workflowen **"Exportera område"** (`.github/workflows/export-omrade.yml` → `server/export_omrade.py`, ren beräkning i `server/omrade_berakning.py`) laddar ner markhöjd (dtm-cog) och laserdata (dsm-skoglig-copc) för ett område, bygger vegetationsindex 1 m och trädtopp = 90:e percentilen i 6×6 m-fönster med ≥30 % fyllnad, trädhöjd ≥2 m över mark. Resultat: `~/ljudbanan.se/hojd/<namn>` och `~/ljudbanan.se/trad/<namn>` (int16, 2 m). Sajten: `api/hojd.php` (rutnät först) och `api/trad.php`; klienten använder laser där området är bearbetat och OSM med antagen höjd utanför. Kräver secrets LM_USER/LM_PASS. Första område: GPSSK 57.671506, 11.943388. Känd begränsning: byggnader (oklassade punkter) kan tolkas som skog.
   - Äldre spår: **Höjddata: nedladdade höjdrutnät (väg B)** — vald väg, eftersom Markhöjd Direkt kräver organisationskonto/systemkonto som privatkontot saknar. `server/export_hojd.py` körs lokalt med Geotorget-kontot (STAC-hojd/dtm-cog, som kontot redan har), laddar ner markhöjd för ett område och exporterar en kompakt rutnätsfil (`<namn>.json`+`.bin`, int16 decimeter, SWEREF 99 TM). Filerna läggs i `~/ljudbanan.se/hojd/` och läses av `api/lib/hojd_grid.php` (bilinjär sampling, SWEREF-omräkning testad). `api/hojd.php`: rutnät först, Markhöjd Direkt om nyckel finns, annars Open-Meteo. Status: `/api/hojd.php?test=1` (grid_omraden). Passar upplåsningsmodellen: ladda ner rutnät per 5×5 km-område.
   - (Kvar som vilande alternativ: **Markhöjd Direkt** (inkopplat, reserv = Open-Meteo). `api/hojd.php` anropar Markhöjd Direkt (POST /hojd, GeoJSON MultiPoint, srid 3006) via `api/lib/markhojd.php`; koordinatomräkning till SWEREF 99 TM är korstestad mot JS. Kräver att **Markhöjd Direkt beställts på Geotorget-kontot** och en OAuth2-nyckel (consumer key/secret) från Lantmäteriets API-portal, lagd i `~/.ljudbanan/markhojd.php`. Tills dess används Open-Meteo automatiskt. Status: `/api/hojd.php?test=1`. Obs: Geotorget-kontot användes tidigare för Markhöjdmodell *Nedladdning* (STAC) – Markhöjd *Direkt* kan behöva beställas separat.
3. **Betalning: Swish Handel** (förberett, ej aktivt). `api/swish_skapa.php` skapar betalning, `api/swish_callback.php` låser upp vid PAID. Hjälpare i `api/lib/swish.php`, konfig i `api/lib/swish_config.php` (läser företag/certifikat/DB från `~/.ljudbanan/swish.php`). Testmiljö = Swish MSS. Kräver: org.nr + Swish Handel-avtal, klientcertifikat på servern, och att DB sätts upp. Endpoints svarar 503 tills dess.
   - Konto (inloggning) kan läggas till ovanpå; gäst­köp via e-post stöds redan i schemat.
4. **Koppla klienten till `berakna.php`** och visa maskerat läge i gränssnittet.
5. Ladda ner Lantmäteri-höjdrutor per upplåst område vid köp (engångs).
