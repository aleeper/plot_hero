SELECT day, country, us_state, mode, starts, completions,
       completed_shots, completed_targets, completed_elapsed_seconds,
       visits, mode_changes, resets_untouched, resets_in_progress, resets_won,
       reset_attempts, reset_remaining, attempts_3, attempts_6, attempts_10,
       remaining_8, remaining_4, remaining_1
FROM daily_game_counts
ORDER BY day DESC, country, us_state, mode;
