<?php
// Tillfällig underhållssida. Sajten är avstängd i väntan på besked.
// Öppna sajten igen: ta bort UNDERHÅLL-blocket i public/.htaccess.
http_response_code(503);
header('Retry-After: 604800');          // ~1 vecka
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
?><!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>ljudbanan.se – under uppdatering</title>
<style>
  :root { --gul: #FFD400; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: var(--gul); font-family: -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; color: #111; padding: 24px; }
  .kort { background: #fff; border: 3px solid #111; box-shadow: 8px 8px 0 #111; max-width: 440px; width: 100%; padding: 32px 28px; }
  .logo { font-weight: 900; font-size: 28px; letter-spacing: -0.5px; margin: 0 0 18px; }
  .logo span { display: inline-block; background: #111; color: var(--gul); padding: 0 8px; margin-right: 6px; transform: rotate(-3deg); }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { font-size: 16px; line-height: 1.5; margin: 0 0 12px; }
  .liten { font-size: 14px; color: #555; margin-top: 18px; }
</style>
</head>
<body>
  <div class="kort">
    <p class="logo"><span>L!</span>ljudbanan.se</p>
    <h1>Vi uppdaterar sajten</h1>
    <p>Ljudbanan är tillfälligt stängd medan vi ser över tjänsten. Den är snart tillbaka.</p>
    <p class="liten">Har du frågor? Hör av dig så återkommer vi.</p>
  </div>
</body>
</html>
