# Höjdrutnät (markhöjd per område)

Här ligger förbehandlade höjdfiler från Lantmäteriets markhöjdmodell.
Varje område = två filer: `<namn>.json` (header) + `<namn>.bin` (int16 LE, radvis
uppifrån, värde*scale = meter, nodata = -32768), i SWEREF 99 TM.

Skapas av workflowen "Exportera område" (`server/export_omrade.py`) och laddas
upp hit automatiskt. Filerna versionshanteras inte (se .gitignore) utan laddas upp separat,
och skrivs inte över av publiceringen (deploy rör bara `assets/`).
