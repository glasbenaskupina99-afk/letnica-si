-- Časolov: opomniki (spletna push obvestila)
CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  hour INTEGER NOT NULL DEFAULT 8,
  streak INTEGER NOT NULL DEFAULT 0,
  last_played TEXT,
  last_sent TEXT,
  fails INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_hour ON push_subs(hour);
