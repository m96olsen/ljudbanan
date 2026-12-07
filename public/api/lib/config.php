<?php
// Konfiguration för gating (gratisområde och upplåsta områden).
// Gratisområdet är 5×5 km runt GPSSK:s bana.
declare(strict_types=1);

return [
    // Gratisområde: full detalj utan konto. Centrum + halva sidan (meter) ger en kvadrat.
    // ~2500 m halvsida = 5×5 km runt banan.
    'gratis' => ['lat' => 57.671506, 'lon' => 11.943388, 'halvsida' => 2500],

    // Storlek på ett köpt område (halva sidan i meter). 2500 = 5×5 km.
    'omrade_halvsida' => 2500,

    // Upplåsta områden fylls senare från databasen (per betald användare).
    // Format: ['lat' => .., 'lon' => .., 'halvsida' => 2500]
    'upplasta' => [],
];
