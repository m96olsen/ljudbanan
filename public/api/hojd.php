<?php
// Mellanstation för höjddata (Open-Meteo elevation, Copernicus DEM GLO-90).
// Telefonen skickar alla punkter hit; servern hämtar i omgångar med paus och omförsök,
// och cachar hela svaret. Då slipper webbläsaren 429 vid kartans många punkter.
// Anrop: POST JSON { "points": [[lat,lon], ...] }  → { "elevation": [...] }
declare(strict_types=1);
ini_set('display_errors', '0');

const KALLA = 'https://api.open-meteo.com/v1/elevation';
const BATCH = 100;
const MAX_PUNKTER = 2500;
const TIMEOUT = 30;
const CACHE_TID = 180 * 24 * 3600;   // höjd ändras inte – cacha länge

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('X-Content-Type-Options: nosniff');

function svara(int $status, $data): never {
    http_response_code($status);
    echo is_string($data) ? $data : json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function hamtaBatch(array $la, array $lo): ?array {
    $url = KALLA . '?latitude=' . implode(',', $la) . '&longitude=' . implode(',', $lo);
    for ($försök = 0; $försök < 4; $försök++) {
        $kod = 0; $body = '';
        if (function_exists('curl_init')) {
            $c = curl_init($url);
            curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => TIMEOUT, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_USERAGENT => 'ljudbanan.se/1.0']);
            $body = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
            if ($body === false) $body = '';
        } else {
            $ctx = stream_context_create(['http' => ['timeout' => TIMEOUT, 'ignore_errors' => true, 'user_agent' => 'ljudbanan.se/1.0']]);
            $body = @file_get_contents($url, false, $ctx) ?: '';
            foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $kod = (int) $m[1];
        }
        if ($kod === 200 && $body !== '') { $j = json_decode($body, true); if (isset($j['elevation'])) return $j['elevation']; }
        if ($kod === 429) { sleep($försök + 1); continue; }   // backoff vid för många anrop
        if ($kod && $kod !== 429) { usleep(500000); continue; }
    }
    return null;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && isset($_GET['test'])) {
    $e = hamtaBatch(['57.70'], ['11.95']);
    $lmCfg = require __DIR__ . '/lib/markhojd_config.php';
    require_once __DIR__ . '/lib/markhojd.php';
    $lmPa = Markhojd::konfigurerad($lmCfg);
    $lmH = $lmPa ? Markhojd::hojder($lmCfg, [[57.70, 11.95]]) : null;
    require_once __DIR__ . '/lib/hojd_grid.php';
    $grid = new HojdGrid(__DIR__ . '/../hojd');
    svara(200, [
        'grid_omraden' => $grid->harOmraden(),
        'open_meteo_ok' => $e !== null, 'exempel' => $e,
        'markhojd_konfigurerad' => $lmPa,
        'markhojd_ok' => $lmH !== null,
        'markhojd_exempel' => $lmH,
    ]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svara(405, ['error' => ['message' => 'Endast POST']]);

$in = file_get_contents('php://input', false, null, 0, 200000);
$data = json_decode((string) $in, true);
$pts = $data['points'] ?? null;
if (!is_array($pts) || !count($pts) || count($pts) > MAX_PUNKTER) svara(400, ['error' => ['message' => 'points saknas eller för många']]);

$la = []; $lo = [];
foreach ($pts as $p) {
    if (!is_array($p) || count($p) !== 2 || !is_numeric($p[0]) || !is_numeric($p[1])) svara(400, ['error' => ['message' => 'ogiltig punkt']]);
    $a = (float) $p[0]; $b = (float) $p[1];
    if ($a < 54 || $a > 70 || $b < 10 || $b > 25) svara(400, ['error' => ['message' => 'punkt utanför området']]);
    $la[] = number_format($a, 5, '.', ''); $lo[] = number_format($b, 5, '.', '');
}

$cacheDir = sys_get_temp_dir() . '/ljudbanan_hojd';
@mkdir($cacheDir, 0700, true);
$cacheFil = $cacheDir . '/' . md5(implode('|', $la) . ';' . implode('|', $lo)) . '.json';
if (is_readable($cacheFil) && time() - filemtime($cacheFil) < CACHE_TID) {
    header('X-Cache: HIT');
    svara(200, file_get_contents($cacheFil));
}

// 1:a hand: nedladdad markhöjd (rutnät). 2:a hand: Markhöjd Direkt (om nyckel finns).
// 3:e hand: Open-Meteo (demo).
$elev = null; $kalla = 'open-meteo';
$pkt = array_map(fn($i) => [(float) $la[$i], (float) $lo[$i]], array_keys($la));

require_once __DIR__ . '/lib/hojd_grid.php';
$grid = new HojdGrid(__DIR__ . '/../hojd');
if ($grid->harOmraden()) {
    $g = $grid->hojder($pkt);
    if (array_filter($g, fn($v) => $v !== null)) {   // minst en punkt täcks av ett rutnät
        $hal = array_keys(array_filter($g, fn($v) => $v === null));
        if ($hal) {
            $fb = hamtaBatch(array_map(fn($i) => $la[$i], $hal), array_map(fn($i) => $lo[$i], $hal));
            if ($fb !== null) foreach ($hal as $k => $i) $g[$i] = $fb[$k];
        }
        $elev = array_map(fn($v) => $v === null ? 0.0 : $v, $g);
        $kalla = 'lantmateriet-grid';
    }
}

$lmCfg = require __DIR__ . '/lib/markhojd_config.php';
require_once __DIR__ . '/lib/markhojd.php';
if ($elev === null && Markhojd::konfigurerad($lmCfg)) {
    $lm = Markhojd::hojder($lmCfg, $pkt);
    if ($lm !== null) {
        // Fyll eventuella hål (nodata) med Open-Meteo så profilen blir komplett.
        $hal = array_keys(array_filter($lm, fn($v) => $v === null));
        if ($hal) {
            $fb = hamtaBatch(array_map(fn($i) => $la[$i], $hal), array_map(fn($i) => $lo[$i], $hal));
            if ($fb !== null) foreach ($hal as $k => $i) $lm[$i] = $fb[$k];
        }
        $elev = array_map(fn($v) => $v === null ? 0.0 : $v, $lm);
        $kalla = 'lantmateriet';
    }
}
if ($elev === null) {
    $elev = [];
    for ($i = 0; $i < count($la); $i += BATCH) {
        $del = hamtaBatch(array_slice($la, $i, BATCH), array_slice($lo, $i, BATCH));
        if ($del === null) svara(502, ['error' => ['message' => 'höjdtjänsten svarade inte']]);
        foreach ($del as $v) $elev[] = $v;
        if ($i + BATCH < count($la)) usleep(350000);   // takt mellan omgångar
    }
}

$svar = json_encode(['elevation' => $elev, 'kalla' => $kalla], JSON_UNESCAPED_SLASHES);
@file_put_contents($cacheFil, $svar, LOCK_EX);
header('X-Cache: MISS');
header('X-Kalla: ' . $kalla);
svara(200, $svar);
