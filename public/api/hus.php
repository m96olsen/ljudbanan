<?php
// Mellanstation för byggnader från OpenStreetMap (Overpass), för 3D-studien (/studie/).
// Samma upplägg som skog.php: små rutor som cachas var för sig. © OpenStreetMap-bidragsgivare (ODbL).
// Anrop:  /api/hus.php?bbox=syd,väst,nord,öst   (WGS84, högst 0,06° per sida)
// Svar:   { hus: [ { id, typ, vaningar|null, hojd|null, namn|null, geo: [[lat,lon],...] }, ... ] }
declare(strict_types=1);
ini_set('display_errors', '0');

const SERVRAR = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.openstreetmap.fr/api/interpreter',
];
const TILE = 0.02;
const MAX_RUTOR = 16;
const TIMEOUT = 50;
const CACHE_TID = 30 * 24 * 3600;

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $status, $data): never {
    http_response_code($status);
    echo is_string($data) ? $data : json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function overpass(string $q): ?array {
    foreach (SERVRAR as $url) {
        for ($försök = 0; $försök < 2; $försök++) {
            $kod = 0; $body = '';
            if (function_exists('curl_init')) {
                $c = curl_init($url);
                curl_setopt_array($c, [
                    CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query(['data' => $q]),
                    CURLOPT_TIMEOUT => TIMEOUT, CURLOPT_CONNECTTIMEOUT => 12, CURLOPT_USERAGENT => 'ljudbanan.se/1.0',
                ]);
                $body = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
                if ($body === false) $body = '';
            } else {
                $ctx = stream_context_create(['http' => ['method' => 'POST', 'timeout' => TIMEOUT, 'ignore_errors' => true,
                    'header' => "Content-Type: application/x-www-form-urlencoded\r\n", 'content' => http_build_query(['data' => $q])]]);
                $body = @file_get_contents($url, false, $ctx) ?: '';
                foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $kod = (int) $m[1];
            }
            if ($kod === 200 && $body !== '') { $j = json_decode($body, true); if (isset($j['elements'])) return $j['elements']; }
            if ($kod && $kod < 500 && $kod !== 429) break;   // 4xx (utom 429): byt server
            usleep(700000);
        }
    }
    return null;   // ingen server svarade
}

$cacheDir = sys_get_temp_dir() . '/ljudbanan_hus';
@mkdir($cacheDir, 0700, true);

function tile(float $la, float $lo): ?array {
    global $cacheDir;
    $box = number_format($la, 2, '.', '') . ',' . number_format($lo, 2, '.', '') . ',' .
           number_format($la + TILE, 2, '.', '') . ',' . number_format($lo + TILE, 2, '.', '');
    $fil = $cacheDir . '/h_' . md5($box) . '.json';
    if (is_readable($fil) && time() - filemtime($fil) < CACHE_TID) return json_decode(file_get_contents($fil), true) ?: [];
    $el = overpass("[out:json][timeout:40];way[\"building\"]($box);out tags geom;");
    if ($el === null) return is_readable($fil) ? (json_decode(file_get_contents($fil), true) ?: []) : null;
    $hus = [];
    foreach ($el as $o) {
        if (($o['type'] ?? '') !== 'way' || empty($o['geometry'])) continue;
        $t = $o['tags'] ?? [];
        $num = fn($v) => is_numeric(str_replace([' m', ','], ['', '.'], (string) $v)) ? (float) str_replace([' m', ','], ['', '.'], (string) $v) : null;
        $hus[] = [
            'id' => $o['id'],
            'typ' => (string) ($t['building'] ?? 'yes'),
            'vaningar' => isset($t['building:levels']) ? $num($t['building:levels']) : null,
            'hojd' => isset($t['height']) ? $num($t['height']) : null,
            'namn' => $t['name'] ?? null,
            'geo' => array_map(fn($p) => [round($p['lat'], 7), round($p['lon'], 7)], $o['geometry']),
        ];
    }
    @file_put_contents($fil, json_encode($hus), LOCK_EX);
    return $hus;
}

if (isset($_GET['test'])) { $h = tile(57.66, 11.94); svara($h === null ? 502 : 200, ['overpass_ok' => $h !== null, 'antal' => is_array($h) ? count($h) : 0]); }

$delar = array_map('trim', explode(',', (string) ($_GET['bbox'] ?? '')));
if (count($delar) !== 4 || count(array_filter($delar, 'is_numeric')) !== 4) svara(400, ['error' => ['message' => 'bbox saknas eller fel format']]);
[$s, $w, $n, $e] = array_map('floatval', $delar);
if ($s >= $n || $w >= $e || $s < 55 || $n > 70 || $w < 10 || $e > 25 || ($n - $s) > 0.06 || ($e - $w) > 0.06) {
    svara(400, ['error' => ['message' => 'bbox utanför giltigt område eller för stor']]);
}
$fl = fn($v) => floor($v / TILE) * TILE;
$alla = []; $sedda = []; $rutor = 0; $miss = 0;
for ($la = $fl($s); $la < $n; $la += TILE) for ($lo = $fl($w); $lo < $e; $lo += TILE) {
    if (++$rutor > MAX_RUTOR) svara(400, ['error' => ['message' => 'för stort område']]);
    $h = tile($la, $lo);
    if ($h === null) { $miss++; continue; }
    foreach ($h as $b) {
        if (isset($sedda[$b['id']])) continue;
        // Bara hus som har någon hörnpunkt i bboxen
        $inne = false; foreach ($b['geo'] as [$a, $o]) if ($a >= $s && $a <= $n && $o >= $w && $o <= $e) { $inne = true; break; }
        if (!$inne) continue;
        $sedda[$b['id']] = 1; $alla[] = $b;
    }
}
if ($miss === $rutor) svara(502, ['error' => ['message' => 'OpenStreetMap svarade inte']]);
svara(200, ['hus' => $alla]);
