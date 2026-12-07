<?php
// Läser höjd ur kompakta rutnätsfiler (markhöjd nedladdad och förbehandlad per område).
// Varje område = två filer i höjdkatalogen: <namn>.json (header) + <namn>.bin (int16 LE,
// radvis uppifrån, värde*scale = meter, nodata = -32768). Koordinater i SWEREF 99 TM.
declare(strict_types=1);

require_once __DIR__ . '/markhojd.php';   // för SWEREF 99 TM-omräkning

final class HojdGrid
{
    private array $omr = [];      // laddade headers
    private array $fh = [];       // öppna filhandtag per område
    private array $mem = [];      // hela rutnätsfilen i minnet (snabbt vid många punkter)

    public function __construct(string $dir)
    {
        if (!is_dir($dir)) return;
        foreach (glob($dir . '/*.json') ?: [] as $jf) {
            $m = json_decode((string) file_get_contents($jf), true);
            if (!is_array($m)) continue;
            foreach (['e_min', 'n_max', 'res', 'ncols', 'nrows', 'bin'] as $k) if (!isset($m[$k])) continue 2;
            $bin = dirname($jf) . '/' . basename($m['bin']);
            if (!is_readable($bin)) continue;
            $m['_bin'] = $bin;
            $m['scale'] = $m['scale'] ?? 0.1;
            $m['nodata'] = $m['nodata'] ?? -32768;
            $this->omr[] = $m;
        }
    }

    public function harOmraden(): bool { return count($this->omr) > 0; }

    private function cell(array $m, int $r, int $c): ?float
    {
        if ($r < 0 || $c < 0 || $r >= $m['nrows'] || $c >= $m['ncols']) return null;
        $nyckel = $m['_bin'];
        $o = ($r * $m['ncols'] + $c) * 2;
        if (!array_key_exists($nyckel, $this->mem)) {
            $this->mem[$nyckel] = filesize($nyckel) <= 64 * 1024 * 1024 ? file_get_contents($nyckel) : null;
        }
        $b = $this->mem[$nyckel];
        if ($b !== null && $b !== false) {
            if ($o + 1 >= strlen($b)) return null;
            $u = ord($b[$o]) | (ord($b[$o + 1]) << 8);
        } else {
            if (!isset($this->fh[$nyckel])) $this->fh[$nyckel] = fopen($nyckel, 'rb');
            $f = $this->fh[$nyckel]; if (!$f) return null;
            if (fseek($f, $o) !== 0) return null;
            $raw = fread($f, 2); if ($raw === false || strlen($raw) < 2) return null;
            $u = unpack('v', $raw)[1];
        }
        $v = $u >= 32768 ? $u - 65536 : $u;
        return $v === (int) $m['nodata'] ? null : $v * (float) $m['scale'];
    }

    // Höjd i en SWEREF 99 TM-punkt via bilinjär interpolation. null om utanför alla rutnät.
    private function iPunkt(float $e, float $n): ?float
    {
        foreach ($this->omr as $m) {
            $fc = ($e - $m['e_min']) / $m['res'] - 0.5;
            $fr = ($m['n_max'] - $n) / $m['res'] - 0.5;
            if ($fc < 0 || $fr < 0 || $fc > $m['ncols'] - 1 || $fr > $m['nrows'] - 1) continue;
            $c0 = (int) floor($fc); $r0 = (int) floor($fr); $dx = $fc - $c0; $dy = $fr - $r0;
            $v00 = $this->cell($m, $r0, $c0); $v01 = $this->cell($m, $r0, $c0 + 1);
            $v10 = $this->cell($m, $r0 + 1, $c0); $v11 = $this->cell($m, $r0 + 1, $c0 + 1);
            if ($v00 !== null && $v01 !== null && $v10 !== null && $v11 !== null) {
                $a = $v00 + ($v01 - $v00) * $dx; $b = $v10 + ($v11 - $v10) * $dx;
                return $a + ($b - $a) * $dy;
            }
            // Nodata i någon granne: ta närmaste giltiga värde
            foreach ([[$v00, 0, 0], [$v01, 0, 1], [$v10, 1, 0], [$v11, 1, 1]] as [$v, , ]) if ($v !== null) return $v;
        }
        return null;
    }

    // Höjd i en SWEREF 99 TM-punkt (publik variant).
    public function iSweref(float $e, float $n): ?float { return $this->iPunkt($e, $n); }

    // Höjder (m) för punkter [[lat,lon],...]; null per punkt utanför rutnäten.
    public function hojder(array $pts): array
    {
        return array_map(function ($p) {
            [$e, $n] = Markhojd::sweref($p[0], $p[1]);
            return $this->iPunkt($e, $n);
        }, $pts);
    }

    public function __destruct()
    {
        foreach ($this->fh as $f) if ($f) fclose($f);
    }
}
