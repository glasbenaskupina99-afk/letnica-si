-- Naslovnica dneva: en rezultat na igralca in dan; velja v vseh sobah igralca
CREATE TABLE IF NOT EXISTS naslovnice_results (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date_key TEXT NOT NULL,
  guesses TEXT NOT NULL,          -- [letnice]
  hints INTEGER NOT NULL,
  won INTEGER NOT NULL,
  points INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  on_time INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (player_id, date_key)
);
CREATE INDEX IF NOT EXISTS idx_naslovnice_date ON naslovnice_results(date_key);
