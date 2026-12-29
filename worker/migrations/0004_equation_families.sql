ALTER TABLE daily_game_counts ADD COLUMN family_constant INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN family_line INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN family_quadratic INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN family_higher_polynomial INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN family_implicit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN family_other INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN trig_attempts INTEGER NOT NULL DEFAULT 0;
