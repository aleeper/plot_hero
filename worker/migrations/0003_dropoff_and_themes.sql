ALTER TABLE daily_game_counts ADD COLUMN visits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN mode_changes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN resets_untouched INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN resets_in_progress INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN resets_won INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN reset_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN reset_remaining INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN attempts_3 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN attempts_6 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN attempts_10 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN remaining_8 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN remaining_4 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_game_counts ADD COLUMN remaining_1 INTEGER NOT NULL DEFAULT 0;

CREATE TABLE daily_theme_counts (
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  us_state TEXT NOT NULL,
  mode TEXT NOT NULL,
  theme TEXT NOT NULL,
  starts INTEGER NOT NULL DEFAULT 0,
  switches INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, country, us_state, mode, theme)
) WITHOUT ROWID;
