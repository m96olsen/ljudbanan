<?php
// Skapar en Swish-betalning för att låsa upp ett 5×5 km-område.
// POST JSON: { omrade: {lat, lon}, epost }
// Svar: { order, token }  (token öppnar Swish-appen: swish://paymentrequest?token=...)
// INAKTIV tills Swish (certifikat/handelsnummer) och databas är konfigurerade.
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/swish.php';
require __DIR__ . '/lib/db.php';
$cfg = require __DIR__ . '/lib/swish_config.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $k, array $d): never { http_response_code($k); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svara(405, ['error' => ['message' => 'Endast POST']]);
if (!Swish::konfigurerad($cfg)) svara(503, ['error' => ['message' => 'Swish är inte konfigurerat än']]);
$pdo = lb_db($cfg);
if (!$pdo) svara(503, ['error' => ['message' => 'Databasen är inte konfigurerad än']]);

$d = json_decode(file_get_contents('php://input', false, null, 0, 20000), true);
$omr = $d['omrade'] ?? null;
if (!is_array($omr) || !isset($omr['lat'], $omr['lon']) || !is_numeric($omr['lat']) || !is_numeric($omr['lon'])) {
    svara(400, ['error' => ['message' => 'omrade saknas']]);
}
$lat = (float) $omr['lat']; $lon = (float) $omr['lon'];
if ($lat < 55 || $lat > 70 || $lon < 10 || $lon > 25) svara(400, ['error' => ['message' => 'område utanför Sverige']]);
$epost = filter_var($d['epost'] ?? '', FILTER_VALIDATE_EMAIL) ?: null;

$halvsida = (int) ($cfg['omrade_halvsida'] ?? 2500);
$beloppOre = (int) round(((float) $cfg['belopp_kr']) * 100);

// Skapa köp (pending) med det tänkta området – callbacken aktiverar det vid betalning.
$st = $pdo->prepare('INSERT INTO kop (epost, belopp_ore, status, omr_lat, omr_lon, halvsida_m) VALUES (?,?,?,?,?,?) RETURNING id');
$st->execute([$epost, $beloppOre, 'pending', $lat, $lon, $halvsida]);
$kopId = (int) $st->fetchColumn();

$id = Swish::instruktionsId();
$ref = Swish::referens('LB' . $kopId);
$pdo->prepare('UPDATE kop SET swish_id = ?, payee_ref = ? WHERE id = ?')->execute([$id, $ref, $kopId]);

[$kod, $token] = Swish::skapa($cfg, $id, Swish::byggBetalning($cfg, $ref, 'Lås upp område – ljudbanan.se'));
if ($kod !== 201) {
    $pdo->prepare("UPDATE kop SET status='fel' WHERE id=?")->execute([$kopId]);
    svara(502, ['error' => ['message' => 'Swish nekade betalningen (' . $kod . ')']]);
}
svara(200, ['order' => $id, 'token' => $token, 'belopp_kr' => $cfg['belopp_kr']]);
