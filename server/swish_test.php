<?php
require __DIR__ . '/../public/api/lib/swish.php';
$fel = 0; $ok = fn($v, $m) => $v ? print("  ok: $m\n") : (++$GLOBALS['fel'] && print("  FEL: $m\n"));

$id = Swish::instruktionsId();
$ok(strlen($id) === 32 && ctype_alnum($id) && strtoupper($id) === $id, "instruktionsId 32 versaler A-Z0-9 ($id)");

$ref = Swish::referens('LB123#!åäö');
$ok($ref === 'LB123' && strlen($ref) <= 36, "referens saneras till [A-Za-z0-9] ($ref)");

$cfg = ['callback_url' => 'https://ljudbanan.se/api/swish_callback.php', 'payee_alias' => '1231181189', 'belopp_kr' => 99];
$p = Swish::byggBetalning($cfg, 'LB7', str_repeat('x', 80));
$ok($p['amount'] === '99.00', "belopp formateras till 2 decimaler ({$p['amount']})");
$ok($p['currency'] === 'SEK', 'valuta SEK');
$ok(strlen($p['message']) === 50, 'meddelande kapas till 50 tecken');
$ok($p['payeeAlias'] === '1231181189', 'payeeAlias med');

$cb = Swish::tolkaCallback(['id' => 'ABC', 'payeePaymentReference' => 'LB7', 'status' => 'PAID', 'amount' => '99.00']);
$ok($cb['status'] === 'PAID' && $cb['belopp'] === 99.0 && $cb['ref'] === 'LB7', 'callback tolkas');

$ok(!Swish::konfigurerad(['payee_alias' => null, 'cert' => null, 'nyckel' => null]), 'okonfigurerad upptäcks');
echo $fel ? "\n$fel FEL\n" : "\nAlla Swish-tester gick igenom\n";
exit($fel ? 1 : 0);
