# ljudbanan.se – instruktioner för Claude

- Statisk sajt i `public/`. All beräkning i webbläsaren; ingen byggprocess, inga ramverk. Leaflet laddas från unpkg.
- Webbhotellet (Simply, delat med pangpriser.nu och betteraim.se) kör PHP 8.x och PostgreSQL men **inte Python**.
- `public/assets/modell.js` ska ge exakt samma resultat som Naturvårdsverkets räkneexempel. Ändras modellen: kör `node --test` och uppdatera testerna.
- Texter på svenska. Behåll förbehållen (medvind, ±5 dBA, ersätter inte en bullerutredning) och källangivelserna.
- Publicering sker automatiskt vid push till `main` (`.github/workflows/deploy.yml`). Rör inte annat i `~/ljudbanan.se/` än det vi själva publicerar.
- Se `docs/beslut.md` för beslut och öppna frågor.
