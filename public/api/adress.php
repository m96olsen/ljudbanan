<?php
// Adressök för solstudien (/sol/) via OpenStreetMap Nominatim, med cache.
// Nominatims regler: högst ett anrop per sekund, egen User-Agent, cacha svaren. © OpenStreetMap-bidragsgivare (ODbL).
// Anrop:  /api/adress.php?q=Storgatan 1, Göteborg
// Svar:   { traffar: [ { namn, lat, lon }, ... ] }
declare(strict_types=1);
ini_set('display_errors', '0');

const KALLA = 'https://nominatim.openstreetmap.org/search';
const CACHE_TID = 90 * 24 * 3600;

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $k, array $d): never { http_response_code($k); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }

$q = trim((string) ($_GET['q'] ?? ''));
if (mb_strlen($q) < 3 || mb_strlen($q) > 120) svara(400, ['error' => ['message' => 'Skriv en adress (3–120 tecken)']]);

$dir = sys_get_temp_dir() . '/ljudbanan_adress';
@mkdir($dir, 0700, true);
$fil = $dir . '/' . md5(mb_strtolower($q)) . '.json';
if (is_readable($fil) && time() - filemtime($fil) < CACHE_TID) { echo file_get_contents($fil); exit; }

// Högst ett anrop per sekund mot Nominatim (enkel lås-fil för hela webbhotellet)
$las = fopen($dir . '/.las', 'c');
if ($las) { flock($las, LOCK_EX); $sist = (float) (stream_get_contents($las) ?: 0); $vanta = $sist + 1.05 - microtime(true); if ($vanta > 0) usleep((int) ($vanta * 1e6)); }

$url = KALLA . '?' . http_build_query(['q' => $q, 'format' => 'jsonv2', 'countrycodes' => 'se', 'limit' => 5, 'addressdetails' => 1, 'accept-language' => 'sv']);
$kod = 0; $body = '';
if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_USERAGENT => 'ljudbanan.se/1.0 (solstudie)']);
    $body = (string) curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
} else {
    $ctx = stream_context_create(['http' => ['timeout' => 15, 'ignore_errors' => true, 'user_agent' => 'ljudbanan.se/1.0 (solstudie)']]);
    $body = @file_get_contents($url, false, $ctx) ?: '';
    foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $kod = (int) $m[1];
}
if ($las) { ftruncate($las, 0); rewind($las); fwrite($las, (string) microtime(true)); flock($las, LOCK_UN); fclose($las); }

$j = $kod === 200 ? json_decode($body, true) : null;
if (!is_array($j)) svara(502, ['error' => ['message' => 'Adressöket svarar inte just nu']]);

$ut = [];
foreach ($j as $r) {
    $a = $r['address'] ?? [];
    $gata = trim(($a['road'] ?? '') . ' ' . ($a['house_number'] ?? ''));
    $ort = $a['city'] ?? $a['town'] ?? $a['village'] ?? $a['hamlet'] ?? $a['suburb'] ?? $a['municipality'] ?? '';
    $namn = $gata !== '' ? trim($gata . ', ' . trim(($a['postcode'] ?? '') . ' ' . $ort), ', ') : (string) ($r['display_name'] ?? '');
    $ut[] = ['namn' => $namn, 'lat' => round((float) $r['lat'], 7), 'lon' => round((float) $r['lon'], 7)];
}
$svar = json_encode(['traffar' => $ut], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
@file_put_contents($fil, $svar, LOCK_EX);
echo $svar;
