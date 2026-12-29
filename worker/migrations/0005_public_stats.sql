CREATE TABLE worldwide_game_total (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  starts INTEGER NOT NULL
);

INSERT INTO worldwide_game_total (id, starts)
SELECT 1, COALESCE(SUM(starts), 0)
FROM daily_game_counts;

CREATE TRIGGER worldwide_game_total_insert
AFTER INSERT ON daily_game_counts
WHEN NEW.starts <> 0
BEGIN
  UPDATE worldwide_game_total SET starts = starts + NEW.starts WHERE id = 1;
END;

CREATE TRIGGER worldwide_game_total_update
AFTER UPDATE OF starts ON daily_game_counts
WHEN NEW.starts <> OLD.starts
BEGIN
  UPDATE worldwide_game_total SET starts = starts + (NEW.starts - OLD.starts) WHERE id = 1;
END;

CREATE TRIGGER worldwide_game_total_delete
AFTER DELETE ON daily_game_counts
WHEN OLD.starts <> 0
BEGIN
  UPDATE worldwide_game_total SET starts = starts - OLD.starts WHERE id = 1;
END;

CREATE TABLE score_histograms (
  mode TEXT NOT NULL,
  bucket INTEGER NOT NULL CHECK (bucket >= 0),
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (mode, bucket)
) WITHOUT ROWID;
