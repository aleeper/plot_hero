CREATE TABLE daily_game_counts (
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  mode TEXT NOT NULL,
  starts INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0,
  completed_shots INTEGER NOT NULL DEFAULT 0,
  completed_targets INTEGER NOT NULL DEFAULT 0,
  completed_elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, country, mode)
) WITHOUT ROWID;
