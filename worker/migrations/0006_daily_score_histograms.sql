CREATE TABLE daily_score_histograms (
  puzzle TEXT NOT NULL,
  bucket INTEGER NOT NULL CHECK (bucket >= 0),
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (puzzle, bucket)
) WITHOUT ROWID;
