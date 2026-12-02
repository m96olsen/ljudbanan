<?php
// Mellanstation för skogsytor från OpenStreetMap (Overpass).
// Hämtar i SMÅ rutor (tiles) i stället för en stor fråga – små frågor svarar nästan alltid,
// och varje ruta cachas separat och återanvänds mellan anrop. © OpenStreetMap-bidragsgivare (ODbL).
// Anrop:  /api/skog.php?bbox=syd,väst,nord,öst     (WGS84)
// Värm:   /api/skog.php?warm=1&bbox=...            (hämtar alla rutor, svarar med antal)
// Test:   /api/skog.php?test=1
declare(strict_types=1);
ini_set('display_errors', '0');

const SERVRAR = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.openstreetmap.fr/api/interpreter',
];
const TILE = 0.02;            // rutstorlek i grader (~1,2 km öst-väst, ~2,2 km nord-syd)
const MAX_RUTOR = 60;
const TIMEOUT = 50;
const CACHE_TID = 30 * 24 * 3600;

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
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

$cacheDir = sys_get_temp_dir() . '/ljudbanan_skog';
@mkdir($cacheDir, 0700, true);

// Hämtar en ruta – från cache om färsk, annars från Overpass. Returnerar [element[]|null, färsk?].
function tile(float $la, float $lo): array {
    global $cacheDir;
    $box = number_format($la, 2, '.', '') . ',' . number_format($lo, 2, '.', '') . ',' .
           number_format($la + TILE, 2, '.', '') . ',' . number_format($lo + TILE, 2, '.', '');
    $fil = $cacheDir . '/t_' . md5($box) . '.json';
    if (is_readable($fil) && time() - filemtime($fil) < CACHE_TID) {
        return [json_decode(file_get_contents($fil), true) ?: [], true];
    }
    $q = "[out:json][timeout:40];(way[\"landuse\"=\"forest\"]($box);way[\"natural\"=\"wood\"]($box);" .
         "relation[\"landuse\"=\"forest\"]($box);relation[\"natural\"=\"wood\"]($box););out geom;";
    $el = overpass($q);
    if ($el === null) {
        if (is_readable($fil)) return [json_decode(file_get_contents($fil), true) ?: [], false];  // gammal hellre än ingen
        return [null, false];
    }
    @file_put_contents($fil, json_encode($el), LOCK_EX);
    return [$el, true];
}

if (isset($_GET['test'])) {
    [$el] = tile(57.68, 11.94);
    svara($el === null ? 502 : 200, ['overpass_ok' => $el !== null, 'antal' => is_array($el) ? count($el) : 0]);
}

// Validera bbox
$delar = array_map('trim', explode(',', (string) ($_GET['bbox'] ?? '')));
if (count($delar) !== 4 || count(array_filter($delar, 'is_numeric')) !== 4) svara(400, ['error' => ['message' => 'bbox saknas eller fel format']]);
[$s, $w, $n, $e] = array_map('floatval', $delar);
if ($s >= $n || $w >= $e || $s < 55 || $n > 70 || $w < 10 || $e > 25 || ($n - $s) > 0.15 || ($e - $w) > 0.15) {
    svara(400, ['error' => ['message' => 'bbox utanför giltigt område eller för stor']]);
}

// Täckande rutnät, snäppt till TILE-rutor
$fl = fn($v) => floor($v / TILE) * TILE;
$rutor = [];
for ($la = $fl($s); $la < $n; $la += TILE)
    for ($lo = $fl($w); $lo < $e; $lo += TILE)
        $rutor[] = [$la, $lo];
if (count($rutor) > MAX_RUTOR) svara(400, ['error' => ['message' => 'för stort område']]);

$alla = []; $nycklar = []; $miss = 0; $färska = 0;
foreach ($rutor as [$la, $lo]) {
    [$el, $färsk] = tile($la, $lo);
    if ($el === null) { $miss++; continue; }
    if ($färsk) $färska++;
    foreach ($el as $o) {
        $k = ($o['type'] ?? '') . '/' . ($o['id'] ?? '');
        if (!isset($nycklar[$k])) { $nycklar[$k] = 1; $alla[] = $o; }
    }
}

if (isset($_GET['warm'])) {
    svara(200, ['rutor' => count($rutor), 'hämtade' => $färska, 'ej_svar' => $miss, 'element' => count($alla)]);
}
// Gick ingen ruta att hämta (och inget i cache) – 502 så klienten kan falla tillbaka
if ($miss === count($rutor) && count($rutor) > 0) svara(502, ['error' => ['message' => 'OpenStreetMap svarade inte']]);

header('X-Rutor: ' . count($rutor) . ' miss:' . $miss);
svara(200, ['elements' => $alla]);
