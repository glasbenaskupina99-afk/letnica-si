-- Na lestvicah sob štejejo le igre, odigrane na dan izziva (do 1.00 naslednjega dne).
-- Pretekle izzive iz koledarja je še vedno mogoče igrati, a ne štejejo v sobah.
ALTER TABLE results ADD COLUMN on_time INTEGER NOT NULL DEFAULT 1;
UPDATE results SET on_time = CASE
  WHEN created_at < (CAST(strftime('%s', date_key) AS INTEGER) + 86400) * 1000 THEN 1 ELSE 0 END;
