# Analytics design

Plot Hero measures game adoption by UTC day, approximate country, U.S. state when available, and mode.
See the [setup and reporting guide](README.md) for the private query and deployment controls.

## What we collect

| Event | When it fires | Fields sent |
| --- | --- | --- |
| Start | First accepted shot on a board, including a miss | Event type and mode |
| Completion | First winning shot on that board | Event type, mode, final shots, targets hit, elapsed whole seconds |

An untouched board and rejected equations generate zero events. A one-shot win sends both.
Undo preserves the board's start and completion markers. Final shots include misses and exclude
undone shots. New boards and mode changes reset the markers. Elapsed time runs from the first
accepted shot to the winning shot, includes pauses, and caps at seven days.
Reporting is on by default when configured. Opting out mid-board suppresses its completion.

The Worker uses its own clock and Cloudflare's IP-based country and region for each request.
Missing country and Tor map to `XX`. U.S. requests can include a state or D.C. code. Missing
or unrecognized state codes and historical U.S. totals appear as **Unknown state**. Each D1 row
contains start and completion counts and sums of completed shots,
targets, and elapsed seconds. The [Worker](src/index.ts) validates event fields, including the
10,000-shot limit and the expected target count for a win. Cloudflare processes network information
for delivery and location lookup. Equations, individual shots, IP addresses, player identifiers, and student information
are excluded from analytics storage. Worker logs, traces, and Issues are disabled. Aggregates have
no expiry.

## What we can infer

- Compare approximate play volume and trends across days, countries, U.S. states, and modes.
- Divide completed-shot or elapsed-second totals by completions to estimate averages for wins.
  Sum both the totals and completions before dividing across buckets. Targets hit currently equals
  the number of targets on a won board.
- Starts and completions are independent counts. A board can cross UTC midnight or change country
  between events. The completion-to-start ratio describes event volume, and a true completion rate
  would require matching starts to outcomes.
- The counts leave unique players, repeat play, and classroom usage unmeasured. Browsers can opt
  out or lose requests, and the public endpoint can accept fabricated events. Treat totals as
  directional estimates. The client drops failed requests without retrying.
