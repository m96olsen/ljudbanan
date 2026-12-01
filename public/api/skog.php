<?php
// Mellanstation för skogsytor från OpenStreetMap (Overpass). Telefonen frågar hit i stället
// för att anropa Overpass direkt – servern provar flera Overpass-servrar, gör omförsök och
// cachar svaret, så belastade publika servrar inte stoppar sidan.
// Licens: © OpenStreetMap-bidragsgivare (ODbL).
// Anrop:  /api/skog.php?bbox=syd,väst,nord,öst   (WGS84)
// Test:   /api/skog.php?test=1
declare(strict_types=1);
ini_set('display_errors', '0');

const SERVRAR = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.openstreetmap.fr/api/interpreter',
];
const TIMEOUT = 40;
const CACHE_TID = 30 * 24 * 3600;   // 30 dygn
const MAX_SIDA = 4000000;           // 4 MB svar

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('X-Content-Type-Options: nosniff');

function svara(int $status, $data): never {
    http_response_code($status);
    echo is_string($data) ? $data : json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function overpass(string $q): array {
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
            if ($kod === 200 && $body !== '' && strlen($body) < MAX_SIDA) return [true, $body];
            if ($kod && $kod < 500 && $kod !== 429) break;   // 4xx (utom 429): byt server, inget omförsök
            usleep(800000);
        }
    }
    return [false, ''];
}

if (isset($_GET['test'])) {
    [$ok, $body] = overpass('[out:json][timeout:25];way["natural"="wood"](57.69,11.93,57.70,11.95);out ids;');
    svara($ok ? 200 : 502, ['overpass_ok' => $ok, 'svar' => $ok ? json_decode($body, true) : 'ingen server svarade']);
}

// Validera bbox
$delar = array_map('trim', explode(',', (string) ($_GET['bbox'] ?? '')));
if (count($delar) !== 4 || count(array_filter($delar, 'is_numeric')) !== 4) svara(400, ['error' => ['message' => 'bbox saknas eller fel format']]);
[$s, $w, $n, $e] = array_map('floatval', $delar);
if ($s >= $n || $w >= $e || $s < 55 || $n > 70 || $w < 10 || $e > 25 || ($n - $s) > 0.1 || ($e - $w) > 0.1) {
    svara(400, ['error' => ['message' => 'bbox utanför giltigt område eller för stor']]);
}
// Runda för bättre cacheträff
$r = fn($v) => number_format($v, 4, '.', '');
$box = "{$r($s)},{$r($w)},{$r($n)},{$r($e)}";

$cacheDir = sys_get_temp_dir() . '/ljudbanan_skog';
@mkdir($cacheDir, 0700, true);
$cacheFil = $cacheDir . '/' . md5($box) . '.json';
$harCache = is_readable($cacheFil);
if ($harCache && time() - filemtime($cacheFil) < CACHE_TID) {
    header('X-Cache: HIT');
    svara(200, file_get_contents($cacheFil));
}

$q = "[out:json][timeout:25];(way[\"landuse\"=\"forest\"]($box);way[\"natural\"=\"wood\"]($box);relation[\"landuse\"=\"forest\"]($box);relation[\"natural\"=\"wood\"]($box););out geom qt;";
[$ok, $body] = overpass($q);
if (!$ok) {
    if ($harCache) { header('X-Cache: STALE'); svara(200, file_get_contents($cacheFil)); }   // hellre gammal skog än ingen
    svara(502, ['error' => ['message' => 'OpenStreetMap svarade inte']]);
}

// Verifiera att svaret är giltig JSON innan vi cachar
if (json_decode($body) === null) svara(502, ['error' => ['message' => 'ogiltigt svar från OpenStreetMap']]);
@file_put_contents($cacheFil, $body, LOCK_EX);
header('X-Cache: MISS');
svara(200, $body);
