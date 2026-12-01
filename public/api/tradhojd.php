<?php
// Proxy för Skogsstyrelsens trädhöjdsraster (öppna data, CC0). Webbläsare får inte anropa
// tjänsten direkt (CORS), så ljudbanan.se hämtar pixelvärdena här. Bara getSamples mot den
// fasta tjänsten vidarebefordras – inga andra adresser eller operationer.
// Test i webbläsaren:  /api/tradhojd.php?test=1
declare(strict_types=1);
ini_set('display_errors', '0');

// Inloggning till Skogsstyrelsens geodatatjänster (om sådan krävs) läses från en fil UTANFÖR
// det som publiceras, så att den aldrig hamnar i git: ~/.ljudbanan/skogsstyrelsen.php med
//   <?php return ['user' => '...', 'pass' => '...'];
$KONTO = [];
foreach ([dirname(__DIR__, 2) . '/.ljudbanan/skogsstyrelsen.php', (getenv('HOME') ?: '') . '/.ljudbanan/skogsstyrelsen.php'] as $f) {
    if ($f !== '/.ljudbanan/skogsstyrelsen.php' && is_readable($f)) { $KONTO = (array) include $f; break; }
}

const TJANST = 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/Tradhojd_3_2/ImageServer';
const MAX_BODY = 64000;     // ca 400 punkter per anrop
const TIMEOUT = 25;

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function svara(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function hamta(string $url, ?string $post): array {
    global $KONTO;
    $auth = !empty($KONTO['user']) ? base64_encode($KONTO['user'] . ':' . ($KONTO['pass'] ?? '')) : null;
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => TIMEOUT, CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_USERAGENT => 'ljudbanan.se/1.0',
        ]);
        if ($post !== null) {
            curl_setopt($c, CURLOPT_POST, true);
            curl_setopt($c, CURLOPT_POSTFIELDS, $post);
        }
        $hdr = $post !== null ? ['Content-Type: application/x-www-form-urlencoded'] : [];
        if ($auth) $hdr[] = 'Authorization: Basic ' . $auth;
        curl_setopt($c, CURLOPT_HTTPHEADER, $hdr);
        $body = curl_exec($c);
        $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        $fel = $body === false ? curl_error($c) : '';
        return [$kod, $body === false ? '' : $body, $fel];
    }
    $opts = ['http' => ['timeout' => TIMEOUT, 'ignore_errors' => true, 'user_agent' => 'ljudbanan.se/1.0',
        'method' => $post === null ? 'GET' : 'POST']];
    if ($post !== null) {
        $opts['http']['header'] = "Content-Type: application/x-www-form-urlencoded\r\n";
    }
    if ($auth) {
        $opts['http']['header'] = ($opts['http']['header'] ?? '') . "Authorization: Basic $auth\r\n";
        $opts['http']['content'] = $post;
    }
    $body = @file_get_contents($url, false, stream_context_create($opts));
    $kod = 0;
    foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $kod = (int) $m[1];
    return [$kod, $body === false ? '' : $body, $body === false ? 'kunde inte ansluta' : ''];
}

// Diagnos: en punkt (exemplet i Skogsstyrelsens tekniska beskrivning)
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && isset($_GET['test'])) {
    $q = http_build_query([
        'geometry' => json_encode(['x' => 782576, 'y' => 7275451, 'spatialReference' => ['wkid' => 3006]]),
        'geometryType' => 'esriGeometryPoint', 'returnGeometry' => 'false', 'returnCatalogItems' => 'false', 'f' => 'json',
    ]);
    [$kod, $body, $fel] = hamta(TJANST . '/identify?' . $q, null);
    svara($kod === 200 ? 200 : 502, ['tjanst_status' => $kod, 'inloggning' => !empty($KONTO['user']), 'fel' => $fel, 'svar' => json_decode($body, true) ?? substr($body, 0, 500)]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svara(405, ['error' => ['message' => 'Endast POST']]);

$in = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($in === false || strlen($in) > MAX_BODY) svara(413, ['error' => ['message' => 'För stor förfrågan']]);
parse_str($in, $p);
$geom = json_decode((string) ($p['geometry'] ?? ''), true);
if (!is_array($geom) || !isset($geom['points']) || !is_array($geom['points']) || count($geom['points']) > 500) {
    svara(400, ['error' => ['message' => 'Ogiltig geometri']]);
}
$pts = [];
foreach ($geom['points'] as $pt) {
    if (!is_array($pt) || count($pt) !== 2 || !is_numeric($pt[0]) || !is_numeric($pt[1])) svara(400, ['error' => ['message' => 'Ogiltig punkt']]);
    $e = (float) $pt[0]; $n = (float) $pt[1];
    if ($e < 150000 || $e > 1000000 || $n < 6100000 || $n > 7700000) svara(400, ['error' => ['message' => 'Punkt utanför Sverige']]);
    $pts[] = [round($e, 1), round($n, 1)];
}

// Bygg förfrågan själv – inga parametrar från klienten skickas vidare oförändrade.
$post = http_build_query([
    'geometry' => json_encode(['points' => $pts, 'spatialReference' => ['wkid' => 3006]]),
    'geometryType' => 'esriGeometryMultipoint', 'returnFirstValueOnly' => 'true',
    'interpolation' => 'RSP_NearestNeighbor', 'f' => 'json',
]);
[$kod, $body, $fel] = hamta(TJANST . '/getSamples', $post);
if ($kod === 401 || $kod === 403) svara(502, ['error' => ['message' => 'tjänsten kräver inloggning']]);
if ($kod !== 200 || $body === '') svara(502, ['error' => ['message' => 'Skogsstyrelsen svarade ' . ($kod ?: $fel)]]);
echo $body;
