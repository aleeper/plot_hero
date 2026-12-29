CREATE TABLE daily_game_counts_with_state (
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  us_state TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL,
  starts INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0,
  completed_shots INTEGER NOT NULL DEFAULT 0,
  completed_targets INTEGER NOT NULL DEFAULT 0,
  completed_elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, country, us_state, mode)
) WITHOUT ROWID;

INSERT INTO daily_game_counts_with_state (
  day, country, mode, starts, completions, completed_shots, completed_targets,
  completed_elapsed_seconds
)
SELECT day, country, mode, starts, completions, completed_shots, completed_targets,
       completed_elapsed_seconds
FROM daily_game_counts;

DROP TABLE daily_game_counts;
ALTER TABLE daily_game_counts_with_state RENAME TO daily_game_counts;
