-- Podporniki: enkratno plačilo prek Lemon Squeezy odklene vse pretekle izzive in neomejeno prosto igro
CREATE TABLE IF NOT EXISTS supporters (
  player_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  test_mode INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supporters_order ON supporters(order_id);
