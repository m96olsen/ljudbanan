# Beslut och öppna frågor

## Beslut

- **Namn och domän:** ljudbanan.se, som domänalias på pangpriser-webbhotellet hos Simply med egen undermapp `~/ljudbanan.se/`.
- **Utseende:** samma stil som pangpriser.nu (layout "Mix 1"): svart sidhuvud, gul #FFD400, Archivo + Inter.
- **Beräkning i webbläsaren:** modellen är portad till JavaScript (`public/assets/modell.js`) med samma formler som Excel-kalkylatorn och Python-skripten (Buller/Buller2/Buller3). Webbhotellet kan inte köra Python.
- **Publicering:** GitHub Actions över SSH, samma upplägg som betteraim.
- **Skog i punktberäkningen hämtas automatiskt** från Skogsstyrelsens trädhöjdsraster (`Publikt/Tradhojd_3_2/ImageServer`, operationen `getSamples`, 1 × 1 m, decimeter) var meter längs linjen. Tjänsten tillåter inte direktanrop från webbläsare (CORS), så anropen går via `public/api/tradhojd.php`, som bara vidarebefordrar getSamples mot den fasta tjänsten. Diagnos: `/api/tradhojd.php?test=1`. Skogsstyrelsens öppna data är CC0; underlaget är Laserdata Nedladdning, skog © Lantmäteriet (CC BY 4.0), så båda anges. Trädtopp = 90:e percentilen i 7 m fönster där minst 30 % har träd ≥ 2 m. Egna skogspartier och ”ingen skog” finns kvar som val (`sk=auto|egen|ingen` i adressen).
- Med demo-höjddata (ytmodell) kan skogen bli delvis dubbelräknad. Det försvinner när Lantmäteriets markhöjdmodell används.

## Öppna frågor

1. **Höjddata från Lantmäteriet.** Markhöjdmodellen och Laserdata Nedladdning, skog är öppna data (CC BY 4.0), men nedladdning kräver inloggning. Frågan till Lantmäteriet: får en publik tjänst hämta data på begäran via ett konto, eller finns ett lämpligare API? Alternativ: ladda ner ett begränsat område i förväg och lägga upp det som egna filer.
2. **Inloggning till Skogsstyrelsens trädhöjdstjänst.** `geodata.skogsstyrelsen.se/.../Tradhojd_3_2/ImageServer` svarar 401 – geodatatjänsten kräver konto trots CC0. Proxyn läser användare/lösenord från `~/.ljudbanan/skogsstyrelsen.php` på servern (utanför git och publiceringen). Alternativ: Skogsstyrelsens API för skogliga grunddata (CC0) eller nedladdade rasterfiler.
3. **Skog i spridningskartan.** Skogsstyrelsens trädhöjdsraster kan användas, men 36 strålar × 2 km ger ~72 000 punkter per karta. Kräver glesare sampling eller förberäknad skogsmask (t.ex. NMD).
3. **Kartunderlag i produktion.** OpenStreetMaps egna servrar är avsedda för lätt användning. Vid mer trafik: egen leverantör eller Lantmäteriets öppna visningstjänster.

## Källangivelse när Lantmäteriets data används

> Terräng: Markhöjdmodell Nedladdning. Skog: Laserdata Nedladdning, skog. © Lantmäteriet, CC BY 4.0. Data har bearbetats.
