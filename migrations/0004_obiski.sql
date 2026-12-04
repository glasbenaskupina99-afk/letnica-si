-- Časolov: obiski strani (en zapis na psevdonimnega obiskovalca na dan; IP se ne shranjuje)
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (day, visitor)
);
