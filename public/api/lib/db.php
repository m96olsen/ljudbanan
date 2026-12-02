<?php
// PDO-anslutning till PostgreSQL. Returnerar null om databasen inte är konfigurerad,
// så att övriga delar kan fungera utan databas tills kontodelen byggs.
declare(strict_types=1);

function lb_db(array $cfg): ?PDO
{
    if (empty($cfg['dsn'])) return null;
    try {
        return new PDO($cfg['dsn'], $cfg['db_user'] ?? null, $cfg['db_pass'] ?? null, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    } catch (Throwable $e) {
        return null;
    }
}

// Upplåsta områden för en användare (för gating). Tom lista om db saknas.
function lb_omraden_for_anvandare(?PDO $pdo, int $anvandareId): array
{
    if (!$pdo) return [];
    $st = $pdo->prepare('SELECT lat, lon, halvsida_m AS halvsida FROM omrade WHERE anvandare_id = ?');
    $st->execute([$anvandareId]);
    return array_map(fn($r) => ['lat' => (float) $r['lat'], 'lon' => (float) $r['lon'], 'halvsida' => (int) $r['halvsida']], $st->fetchAll());
}
