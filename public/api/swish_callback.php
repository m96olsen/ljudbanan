<?php
// Tar emot Swishs resultat och låser upp området vid betalning.
// Swish gör POST hit med betalningens status. Måste svara 200 snabbt.
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/swish.php';
require __DIR__ . '/lib/db.php';
$cfg = require __DIR__ . '/lib/swish_config.php';

function slut(int $k): never { http_response_code($k); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') slut(405);
$pdo = lb_db($cfg);
if (!$pdo) slut(503);

$j = json_decode(file_get_contents('php://input', false, null, 0, 50000), true);
if (!is_array($j)) slut(400);
$cb = Swish::tolkaCallback($j);
if (!$cb['id']) slut(400);

// Hämta köpet via Swish-id (och verifiera referensen).
$st = $pdo->prepare('SELECT * FROM kop WHERE swish_id = ?');
$st->execute([$cb['id']]);
$kop = $st->fetch();
if (!$kop) slut(404);
if ($kop['status'] === 'betald') slut(200);                 // redan hanterad (Swish kan göra om anropet)

if ($cb['status'] === 'PAID') {
    // Kontrollera beloppet mot det vi begärde.
    if ($cb['belopp'] !== null && (int) round($cb['belopp'] * 100) !== (int) $kop['belopp_ore']) slut(200);
    $pdo->beginTransaction();
    try {
        $pdo->prepare("UPDATE kop SET status='betald', betald=now() WHERE id=?")->execute([$kop['id']]);
        $pdo->prepare('INSERT INTO omrade (anvandare_id, kop_id, lat, lon, halvsida_m) VALUES (?,?,?,?,?)')
            ->execute([$kop['anvandare_id'], $kop['id'], $kop['omr_lat'], $kop['omr_lon'], $kop['halvsida_m']]);
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); slut(500); }
} elseif (in_array($cb['status'], ['DECLINED', 'ERROR'], true)) {
    $pdo->prepare("UPDATE kop SET status='nekad' WHERE id=? AND status='pending'")->execute([$kop['id']]);
}
slut(200);
