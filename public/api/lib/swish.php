<?php
// Swish Handel – API-hjälpare. Rena funktioner + cURL-anrop med klientcertifikat.
declare(strict_types=1);

final class Swish
{
    // Swish instruktions-id: 32 tecken [A-Z0-9], versaler.
    public static function instruktionsId(): string
    {
        return strtoupper(bin2hex(random_bytes(16)));
    }

    // Betalreferens (payeePaymentReference): [A-Za-z0-9], max 36.
    public static function referens(string $fro): string
    {
        return substr(preg_replace('/[^A-Za-z0-9]/', '', $fro), 0, 36);
    }

    public static function byggBetalning(array $cfg, string $ref, string $meddelande): array
    {
        return [
            'payeePaymentReference' => $ref,
            'callbackUrl'           => $cfg['callback_url'],
            'payeeAlias'            => (string) $cfg['payee_alias'],
            'currency'              => 'SEK',
            'amount'                => number_format((float) $cfg['belopp_kr'], 2, '.', ''),
            'message'               => mb_substr($meddelande, 0, 50),
        ];
    }

    // Normaliserar Swish-callbackens innehåll.
    public static function tolkaCallback(array $j): array
    {
        return [
            'id'     => $j['id'] ?? null,
            'ref'    => $j['payeePaymentReference'] ?? null,
            'status' => $j['status'] ?? null,        // CREATED | PAID | DECLINED | ERROR
            'belopp' => isset($j['amount']) ? (float) $j['amount'] : null,
            'fel'    => $j['errorCode'] ?? null,
        ];
    }

    public static function konfigurerad(array $cfg): bool
    {
        return $cfg['payee_alias'] && $cfg['cert'] && is_readable((string) $cfg['cert'])
            && $cfg['nyckel'] && is_readable((string) $cfg['nyckel']);
    }

    // Skapar en betalning (PUT). Returnerar [httpkod, token|null, location|null, råsvar].
    public static function skapa(array $cfg, string $instruktionsId, array $payload): array
    {
        $url = $cfg['bas'] . '/paymentrequests/' . $instruktionsId;
        $c = curl_init($url);
        $hdr = [];
        curl_setopt_array($c, [
            CURLOPT_CUSTOMREQUEST  => 'PUT',
            CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_SLASHES),
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
            CURLOPT_SSLCERT        => $cfg['cert'],
            CURLOPT_SSLKEY         => $cfg['nyckel'],
            CURLOPT_CAINFO         => $cfg['ca'] ?: null,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 20,
            CURLOPT_HEADERFUNCTION => function ($c, $rad) use (&$hdr) {
                $d = explode(':', $rad, 2); if (count($d) === 2) $hdr[strtolower(trim($d[0]))] = trim($d[1]);
                return strlen($rad);
            },
        ]);
        $svar = curl_exec($c);
        $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        return [$kod, $hdr['paymentrequest-token'] ?? null, $hdr['location'] ?? null, $svar === false ? '' : (string) $svar];
    }

    // Hämtar status för en betalning (GET). Returnerar dekodad array eller null.
    public static function status(array $cfg, string $instruktionsId): ?array
    {
        $c = curl_init($cfg['bas'] . '/paymentrequests/' . $instruktionsId);
        curl_setopt_array($c, [
            CURLOPT_SSLCERT => $cfg['cert'], CURLOPT_SSLKEY => $cfg['nyckel'], CURLOPT_CAINFO => $cfg['ca'] ?: null,
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20,
        ]);
        $svar = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE); curl_close($c);
        return $kod === 200 && $svar ? json_decode((string) $svar, true) : null;
    }
}
