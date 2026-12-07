# Trädhöjdsrutnät (per område)

Trädhöjd över mark (m) räknad ur Lantmäteriets Laserdata Nedladdning, skog.
Samma format som `../hojd/`: `<namn>.json` + `<namn>.bin` (int16 LE, radvis uppifrån,
värde*scale = meter, nodata = -32768 där laserdata saknas, 0 = ingen skog).

Skapas av workflowen "Exportera område" (`server/export_omrade.py`). Filerna
versionshanteras inte och skrivs inte över av publiceringen.
