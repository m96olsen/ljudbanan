<?php
// Gating: avgör om en punkt ligger i gratisområdet eller ett upplåst område,
// och maskerar resultat utanför. Rena funktioner.
declare(strict_types=1);

final class Gating
{
    // Ungefärligt plant avstånd i meter (räcker gott för en kvadratkoll på några km).
    private static function inomRuta(float $lat, float $lon, array $omr): bool
    {
        $mPerLat = 111320.0;
        $mPerLon = 111320.0 * cos(deg2rad($omr['lat']));
        $dLat = abs($lat - $omr['lat']) * $mPerLat;
        $dLon = abs($lon - $omr['lon']) * $mPerLon;
        $h = $omr['halvsida'];
        return $dLat <= $h && $dLon <= $h;
    }

    // Alla områden en punkt får beräknas i (gratis + upplåsta).
    public static function omraden(array $cfg): array
    {
        return array_merge([$cfg['gratis']], $cfg['upplasta'] ?? []);
    }

    // En beräkning är tillåten om BÅDA punkterna ligger i samma tillåtna område.
    public static function tillaten(array $skjut, array $mott, array $cfg): bool
    {
        foreach (self::omraden($cfg) as $omr) {
            if (self::inomRuta($skjut[0], $skjut[1], $omr) && self::inomRuta($mott[0], $mott[1], $omr)) return true;
        }
        return false;
    }

    // Samma för en enskild punkt (spridningskartans skjutplats).
    public static function punktTillaten(array $p, array $cfg): bool
    {
        foreach (self::omraden($cfg) as $omr) if (self::inomRuta($p[0], $p[1], $omr)) return true;
        return false;
    }

    // Maskerar ett punktresultat: behåller avstånd, döljer ljudnivåerna.
    public static function maskera(array $full): array
    {
        return [
            'last' => true,
            'd' => $full['d'] ?? null,
            'LM' => null,
            'meddelande' => 'Lås upp det här området för att se beräknade ljudnivåer.',
        ];
    }
}
