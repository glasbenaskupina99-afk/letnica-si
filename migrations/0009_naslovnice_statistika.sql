-- Časopisni Časolov: anonimna statistika iger in obiskov
-- visitor = ista dnevna psevdonimna oznaka kot v tabelah plays in visits (IP se ne shrani)
CREATE TABLE IF NOT EXISTS naslovnice_plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,              -- dan igranja (Europe/Ljubljana)
  mode TEXT NOT NULL,             -- 'daily' | 'freeplay' (ena vrstica na naslovnico)
  challenge_date TEXT,            -- datum naslovnice dneva (le za 'daily')
  page TEXT NOT NULL,             -- oznaka naslovnice iz pages.json
  visitor TEXT NOT NULL,
  guesses TEXT NOT NULL,          -- [letnice]
  tries INTEGER NOT NULL,
  hints INTEGER NOT NULL,
  won INTEGER NOT NULL,
  points INTEGER NOT NULL,
  first_diff INTEGER NOT NULL,    -- za koliko let je zgrešil prvi poskus
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_naslovnice_plays_day ON naslovnice_plays(day);
CREATE UNIQUE INDEX IF NOT EXISTS idx_naslovnice_plays_once ON naslovnice_plays(challenge_date, visitor) WHERE mode = 'daily';

CREATE TABLE IF NOT EXISTS naslovnice_visits (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (day, visitor)
);
