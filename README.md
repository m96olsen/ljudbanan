# ljudbanan.se

Beräknar buller från skjutbanor enligt Naturvårdsverkets beräkningsmodell för finkalibriga vapen
(meddelande 7/1984, med kompletterande mätningar 2007–2009). Punktberäkning med markprofil och
ljudbana, samt spridningskarta med nivåkurvor – direkt i kartan.

All beräkning sker i webbläsaren (JavaScript). Sajten är statisk och behöver varken PHP eller databas.

## Struktur

```
public/                 webbroten, publiceras till ~/ljudbanan.se/ på Simply
  index.html
  assets/modell.js      beräkningsmodellen (bilaga 4, tabell 2 och 3)
  assets/vapen.js       utgångsvärden L₁ för 37 vapen
  assets/app.js         karta, formulär och resultat
  assets/style.css      utseende (samma stil som pangpriser.nu)
tests/                  tester av modellen mot rapportens räkneexempel
docs/beslut.md          beslut och öppna frågor
```

## Köra lokalt

Dubbelklicka på `starta_lokalt.bat`, eller:

```
py -m http.server 8765 -d public
```

och öppna http://localhost:8765/. Sidan måste visas via en webbserver för att OpenStreetMap-kartan ska laddas.

## Testa

```
node --test
```

## Publicering

Varje push till `main` testar modellen och publicerar `public/` till `~/ljudbanan.se/` på Simply
(se `.github/workflows/deploy.yml`). Kräver hemligheterna `SSH_HOST`, `SSH_USER` och `SSH_PRIVATE_KEY`.

## Källor och licenser

- Beräkningsmodell: Naturvårdsverket, meddelande 7/1984.
- Kartor: © OpenStreetMap-bidragsgivare, © Esri.
- Demo-höjddata (testversion): Copernicus DEM GLO-90 via Open-Meteo.
