<?php
// Mark- och trädhöjd i ett kvadratiskt rutnät runt en punkt, för 3D-studien (/studie/).
// Läser samma förberäknade rutnät som stralar.php (~/ljudbanan.se/hojd och /trad).
// GET ?lat=&lon=&halvsida=&steg=
// Svar: { tackt, n, steg, e0, n0, z, t }
//   Rutnätet är n×n punkter i SWEREF 99 TM, centrerat i (e0, n0), rad 0 = norr, kolumn 0 = väst.
//   z/t = base64 av int16 LE i decimeter. t = -32768 där laserdata saknas.
//   tackt=false om markhöjd saknas någonstans i rutan (klienten visar då demodata).
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/hojd_grid.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
// Bara lyckade svar får cachas – ett nytt område ska synas direkt efter export
header('Cache-Control: no-store');

function svara(int $k, array $d): never { http_response_code($k); echo json_encode($d, JSON_UNESCAPED_SLASHES); exit; }

$lat = (float) ($_GET['lat'] ?? 0); $lon = (float) ($_GET['lon'] ?? 0);
$hs = (float) ($_GET['halvsida'] ?? 1000); $steg = (float) ($_GET['steg'] ?? 4);
if ($lat < 55 || $lat > 70 || $lon < 10 || $lon > 25) svara(400, ['error' => ['message' => 'punkt utanför Sverige']]);
if ($hs < 100 || $hs > 1500) svara(400, ['error' => ['message' => 'halvsida 100–1500 m']]);
if ($steg < 2 || $steg > 20) svara(400, ['error' => ['message' => 'steg 2–20 m']]);
$n = (int) floor(2 * $hs / $steg) + 1;
if ($n * $n > 400000) svara(400, ['error' => ['message' => 'för många punkter – öka steget']]);

$mark = new HojdGrid(__DIR__ . '/../hojd');
$trad = new HojdGrid(__DIR__ . '/../trad');
if (!$mark->harOmraden()) svara(200, ['tackt' => false]);

[$e0, $n0] = Markhojd::sweref($lat, $lon);
$pk = fn(?float $v) => pack('v', ($v === null ? -32768 : max(-32767, min(32767, (int) round($v * 10)))) & 0xFFFF);
$z = ''; $t = ''; $harTrad = $trad->harOmraden();
$h = ($n - 1) / 2;
for ($r = 0; $r < $n; $r++) {
    $nn = $n0 + ($h - $r) * $steg;
    for ($c = 0; $c < $n; $c++) {
        $ee = $e0 + ($c - $h) * $steg;
        $zv = $mark->iSweref($ee, $nn);
        if ($zv === null) svara(200, ['tackt' => false]);
        $z .= $pk($zv);
        $t .= $pk($harTrad ? $trad->iSweref($ee, $nn) : null);
    }
}
header('Cache-Control: public, max-age=3600');
svara(200, ['tackt' => true, 'n' => $n, 'steg' => $steg, 'e0' => round($e0, 2), 'n0' => round($n0, 2),
            'z' => base64_encode($z), 't' => base64_encode($t)]);
