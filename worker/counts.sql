SELECT day, country, us_state, mode, starts, completions,
       completed_shots, completed_targets, completed_elapsed_seconds
FROM daily_game_counts
ORDER BY day DESC, country, us_state, mode;
