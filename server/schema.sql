-- Databasutkast för monetiseringen (PostgreSQL). Körs INTE automatiskt – körs för hand
-- när konton/betalning byggs. Betalväggen avgörs i api/berakna.php mot dessa tabeller
-- (upplasta områden läses sedan in i config via en db-fråga i stället för en tom lista).

CREATE TABLE IF NOT EXISTS anvandare (
    id            BIGSERIAL PRIMARY KEY,
    epost         TEXT UNIQUE NOT NULL,
    losen_hash    TEXT NOT NULL,              -- password_hash(), ALDRIG klartext
    skapad        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Köp via Swish. Kan göras som gäst (epost) innan konto finns; anvandare_id fylls då senare.
-- Det tänkta området ligger på köpet (omr_*) och aktiveras till en omrade-rad vid betalning.
CREATE TABLE IF NOT EXISTS kop (
    id            BIGSERIAL PRIMARY KEY,
    anvandare_id  BIGINT REFERENCES anvandare(id),
    epost         TEXT,
    swish_id      TEXT UNIQUE,              -- Swish instruktions-id (32 tecken)
    payee_ref     TEXT,                     -- payeePaymentReference
    belopp_ore    INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'pending',  -- pending | betald | nekad | fel | återbetald
    omr_lat       DOUBLE PRECISION,
    omr_lon       DOUBLE PRECISION,
    halvsida_m    INTEGER NOT NULL DEFAULT 2500,
    skapad        TIMESTAMPTZ NOT NULL DEFAULT now(),
    betald        TIMESTAMPTZ
);

-- Ett upplåst 5×5 km-område per betalt köp (centrum + halva sidan i meter).
CREATE TABLE IF NOT EXISTS omrade (
    id            BIGSERIAL PRIMARY KEY,
    anvandare_id  BIGINT REFERENCES anvandare(id),
    kop_id        BIGINT REFERENCES kop(id),
    lat           DOUBLE PRECISION NOT NULL,
    lon           DOUBLE PRECISION NOT NULL,
    halvsida_m    INTEGER NOT NULL DEFAULT 2500,
    skapad        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS omrade_anvandare ON omrade(anvandare_id);

-- Sessioner (om inte cookies/JWT hanteras på annat sätt)
CREATE TABLE IF NOT EXISTS session (
    token         TEXT PRIMARY KEY,
    anvandare_id  BIGINT NOT NULL REFERENCES anvandare(id),
    giltig_till   TIMESTAMPTZ NOT NULL
);
