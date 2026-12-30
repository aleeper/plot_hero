CREATE TABLE daily_challenge_counts (
  puzzle TEXT PRIMARY KEY,
  starts INTEGER NOT NULL DEFAULT 0 CHECK (starts >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  out_of_shots INTEGER NOT NULL DEFAULT 0 CHECK (out_of_shots >= 0),
  result_copies INTEGER NOT NULL DEFAULT 0 CHECK (result_copies >= 0)
) WITHOUT ROWID;
