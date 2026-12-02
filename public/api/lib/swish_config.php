<?php
// Swish-konfiguration. Riktiga värden (handelsnummer, certifikat, databas) läses från en fil
// UTANFÖR webbroten och git: ~/.ljudbanan/swish.php som returnerar en array, t.ex.:
//   <?php return [
//     'miljo'       => 'prod',                     // 'test' (MSS) eller 'prod'
//     'payee_alias' => '1231181189',               // ditt Swish Handel-nummer
//     'belopp_kr'   => 99,                          // engångspris för ett område
//     'cert'        => '/home/USER/.ljudbanan/swish/cert.pem',
//     'nyckel'      => '/home/USER/.ljudbanan/swish/key.pem',
//     'ca'          => '/home/USER/.ljudbanan/swish/swish_root.pem',
//     'dsn'         => 'pgsql:host=localhost;dbname=ljudbanan',
//     'db_user'     => '...', 'db_pass' => '...',
//   ];
declare(strict_types=1);

$hemlig = [];
foreach ([(getenv('HOME') ?: '') . '/.ljudbanan/swish.php', dirname(__DIR__, 3) . '/.ljudbanan/swish.php'] as $f) {
    if ($f !== '/.ljudbanan/swish.php' && is_readable($f)) { $hemlig = (array) include $f; break; }
}

$miljo = $hemlig['miljo'] ?? 'test';
$bas = $miljo === 'prod'
    ? 'https://cpc.getswish.net/swish-cpcapi/api/v2'
    : 'https://mss.cpc.getswish.net/swish-cpcapi/api/v2';   // MSS = testmiljö

return array_merge([
    'miljo'        => $miljo,
    'bas'          => $bas,
    'payee_alias'  => null,
    'belopp_kr'    => 99,
    'cert'         => null,
    'nyckel'       => null,
    'ca'           => null,
    'dsn'          => null,
    'db_user'      => null,
    'db_pass'      => null,
    // Callback dit Swish rapporterar resultatet (måste vara https på port 443).
    'callback_url' => 'https://ljudbanan.se/api/swish_callback.php',
], $hemlig, ['bas' => $bas, 'miljo' => $miljo]);
