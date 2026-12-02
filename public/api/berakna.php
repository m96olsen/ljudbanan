<?php
// Server-side punktberäkning med gating. Betalväggen sitter HÄR, inte i webbläsaren.
// POST JSON: { skjut:[lat,lon], mott:[lat,lon], rikt, vapen:index, mark:'A'..'F',
//              hk, hm, s:[...], z:[...], topp:[...]|null }
//   s/z/topp = profil längs linjen (markhöjd och trädtopp), hämtas av klienten via proxyerna.
// Svar: fullt resultat om punkterna ligger i gratis- eller upplåst område, annars maskerat.
declare(strict_types=1);
ini_set('display_errors', '0');

require __DIR__ . '/lib/modell.php';
require __DIR__ . '/lib/gating.php';
$cfg = require __DIR__ . '/lib/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('X-Content-Type-Options: nosniff');

function svara(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svara(405, ['error' => ['message' => 'Endast POST']]);
$d = json_decode(file_get_contents('php://input', false, null, 0, 400000), true);
if (!is_array($d)) svara(400, ['error' => ['message' => 'ogiltig JSON']]);

$ll = fn($p) => is_array($p) && count($p) === 2 && is_numeric($p[0]) && is_numeric($p[1]);
if (!$ll($d['skjut'] ?? null) || !$ll($d['mott'] ?? null)) svara(400, ['error' => ['message' => 'skjut/mott saknas']]);
$skjut = [(float) $d['skjut'][0], (float) $d['skjut'][1]];
$mott = [(float) $d['mott'][0], (float) $d['mott'][1]];

// Vapentabellen ligger på servern – klienten kan inte spoofa L1-värden.
$vapen = json_decode(file_get_contents(__DIR__ . '/lib/vapen.json'), true);
$vi = (int) ($d['vapen'] ?? -1);
if (!isset($vapen[$vi])) svara(400, ['error' => ['message' => 'okänt vapen']]);
[, $g, $v] = $vapen[$vi];

// Avstånd (haversine) och vinkel
$R = 6371000.0;
$rad = fn($x) => deg2rad($x);
$dlat = $rad($mott[0] - $skjut[0]); $dlon = $rad($mott[1] - $skjut[1]);
$aa = sin($dlat / 2) ** 2 + cos($rad($skjut[0])) * cos($rad($mott[0])) * sin($dlon / 2) ** 2;
$dist = 2 * $R * atan2(sqrt($aa), sqrt(1 - $aa));
$bar = fmod(rad2deg(atan2(sin($dlon) * cos($rad($mott[0])),
    cos($rad($skjut[0])) * sin($rad($mott[0])) - sin($rad($skjut[0])) * cos($rad($mott[0])) * cos($dlon))) + 360, 360);
$rikt = (float) ($d['rikt'] ?? 0);
$alfa = abs((fmod($bar - $rikt + 540, 360)) - 180);

// Gating: båda punkterna måste ligga i samma tillåtna område
if (!Gating::tillaten($skjut, $mott, $cfg)) {
    svara(200, Gating::maskera(['d' => round($dist)]));
}

// Profil (markhöjd + trädtopp). Saknas de räknas plan mark utan skog.
$s = $d['s'] ?? null; $z = $d['z'] ?? null; $topp = $d['topp'] ?? null;
$mark = in_array($d['mark'] ?? 'A', ['A','B','C','D','E','F'], true) ? $d['mark'] : 'A';
$hk = (float) ($d['hk'] ?? 1.5); $hm = (float) ($d['hm'] ?? 1.5);

$h = 0.0; $he = 0.0; $ltot = 0.0; $prof = null;
if (is_array($s) && is_array($z) && count($s) === count($z) && count($s) >= 2) {
    $prof = BM::profil($s, $z, is_array($topp) ? $topp : null, $hk, $hm);
    $h = $prof['h']; $he = $prof['he']; $ltot = $prof['ltot'];
}

$r = BM::lm($v, $g, $alfa, $dist, $h, $he, $ltot, $mark);
svara(200, [
    'last' => false,
    'd' => round($dist, 1),
    'alfa' => round($alfa, 1),
    'LM' => round($r['LM'], 1),
    'delar' => ['L1' => $r['L1'], 'D2' => $r['D2'], 'S' => $r['S'], 'M' => $r['M'], 'V' => $r['V'], 'D3' => $r['D3'], 'tak' => $r['tak']],
    'kurvor' => ['skarm' => $r['kurvaSkarm'], 'veg' => $r['kurvaVeg']],
    'profil' => $prof ? ['he' => $prof['he'], 'd1' => $prof['d1'], 'd2' => $prof['d2'], 'idx' => $prof['idx'], 'ltot' => $prof['ltot']] : null,
]);
