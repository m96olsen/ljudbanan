<?php
// Konfiguration för Lantmäteriet Markhöjd Direkt. Riktiga värden läses från en fil UTANFÖR
// webbroten och git: ~/.ljudbanan/markhojd.php som returnerar en array, t.ex.:
//   <?php return [
//     'bas'       => 'https://api.lantmateriet.se/distribution/produkter/markhojd/v1',
//     // OAuth2 (vanligast för Direkt-API:er): nyckel/hemlighet från API-portalen + token-URL
//     'token_url' => 'https://apimanager.lantmateriet.se/oauth2/token',
//     'nyckel'    => 'DIN_CONSUMER_KEY',
//     'hemlighet' => 'DIN_CONSUMER_SECRET',
//     // Alternativ 1: en färdig bearer-token  => 'bearer' => '...'
//     // Alternativ 2: Basic auth               => 'user' => '...', 'pass' => '...'
//   ];
// Saknas filen är Markhöjd Direkt avstängd och hojd.php faller tillbaka till Open-Meteo.
declare(strict_types=1);

$hemlig = [];
foreach ([(getenv('HOME') ?: '') . '/.ljudbanan/markhojd.php', dirname(__DIR__, 3) . '/.ljudbanan/markhojd.php'] as $f) {
    if ($f !== '/.ljudbanan/markhojd.php' && is_readable($f)) { $hemlig = (array) include $f; break; }
}

return array_merge([
    'bas'       => 'https://api.lantmateriet.se/distribution/produkter/markhojd/v1',
    'token_url' => 'https://apimanager.lantmateriet.se/oauth2/token',
    'nyckel'    => null, 'hemlighet' => null, 'bearer' => null, 'user' => null, 'pass' => null,
], $hemlig);
