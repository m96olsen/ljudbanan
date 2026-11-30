# Beslut och öppna frågor

## Beslut

- **Namn och domän:** ljudbanan.se, som domänalias på pangpriser-webbhotellet hos Simply med egen undermapp `~/ljudbanan.se/`.
- **Utseende:** samma stil som pangpriser.nu (layout "Mix 1"): svart sidhuvud, gul #FFD400, Archivo + Inter.
- **Beräkning i webbläsaren:** modellen är portad till JavaScript (`public/assets/modell.js`) med samma formler som Excel-kalkylatorn och Python-skripten (Buller/Buller2/Buller3). Webbhotellet kan inte köra Python.
- **Publicering:** GitHub Actions över SSH, samma upplägg som betteraim.

## Öppna frågor

1. **Höjddata från Lantmäteriet.** Markhöjdmodellen och Laserdata Nedladdning, skog är öppna data (CC BY 4.0), men nedladdning kräver inloggning. Frågan till Lantmäteriet: får en publik tjänst hämta data på begäran via ett konto, eller finns ett lämpligare API? Alternativ: ladda ner ett begränsat område i förväg och lägga upp det som egna filer.
2. **Skog i spridningskartan.** Kräver trädhöjdsdata (laserdata eller Skogsstyrelsens trädhöjdsraster).
3. **Kartunderlag i produktion.** OpenStreetMaps egna servrar är avsedda för lätt användning. Vid mer trafik: egen leverantör eller Lantmäteriets öppna visningstjänster.

## Källangivelse när Lantmäteriets data används

> Terräng: Markhöjdmodell Nedladdning. Skog: Laserdata Nedladdning, skog. © Lantmäteriet, CC BY 4.0. Data har bearbetats.
