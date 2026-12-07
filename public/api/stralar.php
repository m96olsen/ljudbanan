<?php
// Mark- och trädhöjd längs strålar från en skjutplats, för spridningskartan (samma upplägg som
// Buller3: strålar med vinkelsteg, markprofil var 2:a meter). Läser förberäknade rutnät.
// GET ?lat=&lon=&radie=&vinkelsteg=
// Svar: { tackt, nv, ns, vinkelsteg, profilsteg, z, t }  där z/t är base64 av int16 LE i decimeter,
//       ordnade stråle för stråle (stråle k = bäring k*vinkelsteg). t = -32768 där laserdata saknas.
//       tackt=false om markhöjd saknas någonstans i solfjädern (klienten använder då reservmetoden).
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/hojd_grid.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $k, array $d): never { http_response_code($k); echo json_encode($d, JSON_UNESCAPED_SLASHES); exit; }

$lat = (float) ($_GET['lat'] ?? 0); $lon = (float) ($_GET['lon'] ?? 0);
$radie = (float) ($_GET['radie'] ?? 1000); $vs = (float) ($_GET['vinkelsteg'] ?? 5);
if ($lat < 55 || $lat > 70 || $lon < 10 || $lon > 25) svara(400, ['error' => ['message' => 'punkt utanför Sverige']]);
if ($radie < 100 || $radie > 3000) svara(400, ['error' => ['message' => 'radie 100–3000 m']]);
if ($vs < 1 || $vs > 30 || fmod(360, $vs) != 0) svara(400, ['error' => ['message' => 'ogiltigt vinkelsteg']]);
$ps = 2.0;

$mark = new HojdGrid(__DIR__ . '/../hojd');
$trad = new HojdGrid(__DIR__ . '/../trad');
if (!$mark->harOmraden()) svara(200, ['tackt' => false]);

// Strålarnas ändpunkter med samma storcirkelformel som klienten, sedan rakt i SWEREF 99 TM
// (skillnaden mot storcirkel är försumbar på några km).
$RJ = 6371008.8;
$dest = function (float $brg, float $d) use ($lat, $lon, $RJ): array {
    $de = $d / $RJ; $th = deg2rad($brg); $p1 = deg2rad($lat); $l1 = deg2rad($lon);
    $p2 = asin(sin($p1) * cos($de) + cos($p1) * sin($de) * cos($th));
    $l2 = $l1 + atan2(sin($th) * sin($de) * cos($p1), cos($de) - sin($p1) * sin($p2));
    return [rad2deg($p2), rad2deg($l2)];
};
[$e0, $n0] = Markhojd::sweref($lat, $lon);
$nv = (int) round(360 / $vs); $ns = (int) floor($radie / $ps) + 1;
$z = ''; $t = ''; $harTrad = $trad->harOmraden();
$pk = fn(?float $v) => pack('v', ($v === null ? -32768 : max(-32767, min(32767, (int) round($v * 10)))) & 0xFFFF);
for ($k = 0; $k < $nv; $k++) {
    [$la1, $lo1] = $dest($k * $vs, ($ns - 1) * $ps);
    [$e1, $n1] = Markhojd::sweref($la1, $lo1);
    for ($i = 0; $i < $ns; $i++) {
        $f = $ns > 1 ? $i / ($ns - 1) : 0;
        $e = $e0 + ($e1 - $e0) * $f; $n = $n0 + ($n1 - $n0) * $f;
        $zv = $mark->iSweref($e, $n);
        if ($zv === null) svara(200, ['tackt' => false]);
        $z .= $pk($zv);
        $t .= $pk($harTrad ? $trad->iSweref($e, $n) : null);
    }
}
svara(200, ['tackt' => true, 'nv' => $nv, 'ns' => $ns, 'vinkelsteg' => $vs, 'profilsteg' => $ps,
            'z' => base64_encode($z), 't' => base64_encode($t)]);
