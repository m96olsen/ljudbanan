<?php
// Lantmäteriet Markhöjd Direkt – höjdvärden för punkter längs en linje.
// POST /hojd med GeoJSON MultiPoint (max 1000 punkter). Svar: GeoJSON där höjden är
// tredje koordinaten. Kräver Geotorget-behörighet till "Markhöjd Direkt" + OAuth2-nyckel
// (eller Basic) från Lantmäteriets API-portal. Rena delar + cURL.
declare(strict_types=1);

final class Markhojd
{
    // WGS84 (lat, lon) → SWEREF 99 TM [E, N]. Samma formler som assets/skog.js (korstestat).
    public static function sweref(float $lat, float $lon): array
    {
        $a = 6378137.0; $f = 1 / 298.257222101; $e2 = $f * (2 - $f); $n = $f / (2 - $f);
        $k0 = 0.9996; $L0 = 15.0; $FE = 500000.0;
        $ah = $a / (1 + $n) * (1 + $n * $n / 4 + $n ** 4 / 64);
        $A = $e2; $B = (5 * $e2 ** 2 - $e2 ** 3) / 6; $C = (104 * $e2 ** 3 - 45 * $e2 ** 4) / 120; $D = 1237 * $e2 ** 4 / 1260;
        $b = [$n / 2 - 2 * $n * $n / 3 + 5 * $n ** 3 / 16 + 41 * $n ** 4 / 180,
              13 * $n * $n / 48 - 3 * $n ** 3 / 5 + 557 * $n ** 4 / 1440,
              61 * $n ** 3 / 240 - 103 * $n ** 4 / 140, 49561 * $n ** 4 / 161280];
        $phi = deg2rad($lat); $dl = deg2rad($lon - $L0); $s = sin($phi) ** 2;
        $phis = $phi - sin($phi) * cos($phi) * ($A + $B * $s + $C * $s * $s + $D * $s ** 3);
        $xi = atan(tan($phis) / cos($dl)); $eta = atanh(cos($phis) * sin($dl));
        $x = $xi; $y = $eta;
        for ($j = 1; $j <= 4; $j++) {
            $x += $b[$j - 1] * sin(2 * $j * $xi) * cosh(2 * $j * $eta);
            $y += $b[$j - 1] * cos(2 * $j * $xi) * sinh(2 * $j * $eta);
        }
        return [$k0 * $ah * $y + $FE, $k0 * $ah * $x];
    }

    // Plockar ut höjder ur Markhöjd Direkts svar (GeoJSON i någon av de former tjänsten kan ge).
    public static function hojderUrSvar(array $j, int $antal): ?array
    {
        $tredje = function ($coord) {
            return is_array($coord) && count($coord) >= 3 && is_numeric($coord[2]) ? (float) $coord[2] : null;
        };
        $ut = [];
        if (isset($j['features']) && is_array($j['features'])) {
            foreach ($j['features'] as $ft) {
                $c = $ft['geometry']['coordinates'] ?? null; $h = $tredje($c);
                $nd = $ft['properties']['nodatavalue'] ?? null;
                $ut[] = ($h === null || ($nd !== null && $h == $nd)) ? null : $h;
            }
        } elseif (($j['type'] ?? '') === 'MultiPoint' && isset($j['coordinates'])) {
            foreach ($j['coordinates'] as $c) $ut[] = $tredje($c);
        } elseif (($j['type'] ?? '') === 'Feature') {
            $ut[] = $tredje($j['geometry']['coordinates'] ?? null);
        } else {
            return null;
        }
        return count($ut) === $antal ? $ut : null;
    }

    public static function konfigurerad(array $cfg): bool
    {
        return !empty($cfg['bas']) && (!empty($cfg['bearer']) || (!empty($cfg['nyckel']) && !empty($cfg['hemlighet'])) || (!empty($cfg['user']) && !empty($cfg['pass'])));
    }

    // OAuth2 client credentials → bearer (cachas i temp tills den går ut). Returnerar token|null.
    private static function token(array $cfg): ?string
    {
        if (!empty($cfg['bearer'])) return $cfg['bearer'];
        if (empty($cfg['nyckel']) || empty($cfg['hemlighet']) || empty($cfg['token_url'])) return null;
        $fil = sys_get_temp_dir() . '/ljudbanan_lm_token.json';
        if (is_readable($fil)) { $t = json_decode(file_get_contents($fil), true); if ($t && ($t['exp'] ?? 0) > time() + 30) return $t['token']; }
        $c = curl_init($cfg['token_url']);
        curl_setopt_array($c, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => 'grant_type=client_credentials',
            CURLOPT_HTTPHEADER => ['Authorization: Basic ' . base64_encode($cfg['nyckel'] . ':' . $cfg['hemlighet']), 'Content-Type: application/x-www-form-urlencoded'],
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15,
        ]);
        $svar = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE); curl_close($c);
        if ($kod !== 200 || !$svar) return null;
        $j = json_decode($svar, true);
        if (empty($j['access_token'])) return null;
        @file_put_contents($fil, json_encode(['token' => $j['access_token'], 'exp' => time() + (int) ($j['expires_in'] ?? 3000)]));
        return $j['access_token'];
    }

    // Höjder (m) för punkter [[lat,lon],...]. Returnerar lista (null per punkt utan data) eller null vid fel.
    public static function hojder(array $cfg, array $pts): ?array
    {
        $coords = array_map(fn($p) => self::sweref($p[0], $p[1]), $pts);
        $body = json_encode(['type' => 'MultiPoint', 'coordinates' => $coords], JSON_UNESCAPED_SLASHES);
        $hdr = ['Accept: application/json', 'Content-Type: application/json'];
        if (!empty($cfg['user']) && !empty($cfg['pass'])) {
            $hdr[] = 'Authorization: Basic ' . base64_encode($cfg['user'] . ':' . $cfg['pass']);
        } else {
            $tok = self::token($cfg); if (!$tok) return null;
            $hdr[] = 'Authorization: Bearer ' . $tok;
        }
        $url = rtrim($cfg['bas'], '/') . '/hojd?srid=3006';
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $hdr,
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25]);
        $svar = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE); curl_close($c);
        if ($kod !== 200 || !$svar) return null;
        $j = json_decode($svar, true);
        return is_array($j) ? self::hojderUrSvar($j, count($pts)) : null;
    }
}
