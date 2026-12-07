<?php
// Trädhöjd över mark (m) ur förberäknade laserrutnät (~/ljudbanan.se/trad/).
// POST JSON { "points": [[lat,lon], ...] }  →  { "trad": [m|null, ...], "tackt": antal }
//   null = punkten ligger utanför bearbetade områden (klienten faller då tillbaka på OSM)
//   0    = ingen skog i punkten
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/hojd_grid.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $k, array $d): never { http_response_code($k); echo json_encode($d, JSON_UNESCAPED_SLASHES); exit; }

$grid = new HojdGrid(__DIR__ . '/../trad');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && isset($_GET['test'])) {
    svara(200, ['trad_omraden' => $grid->harOmraden()]);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svara(405, ['error' => ['message' => 'Endast POST']]);

$d = json_decode((string) file_get_contents('php://input', false, null, 0, 200000), true);
$pts = $d['points'] ?? null;
if (!is_array($pts) || !count($pts) || count($pts) > 4000) svara(400, ['error' => ['message' => 'points saknas eller för många']]);
$ok = [];
foreach ($pts as $p) {
    if (!is_array($p) || count($p) !== 2 || !is_numeric($p[0]) || !is_numeric($p[1])) svara(400, ['error' => ['message' => 'ogiltig punkt']]);
    $ok[] = [(float) $p[0], (float) $p[1]];
}
if (!$grid->harOmraden()) svara(200, ['trad' => array_fill(0, count($ok), null), 'tackt' => 0]);

$t = array_map(fn($v) => $v === null ? null : round(max(0.0, $v), 1), $grid->hojder($ok));
svara(200, ['trad' => $t, 'tackt' => count(array_filter($t, fn($v) => $v !== null))]);
