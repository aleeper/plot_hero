# Analytics design

Plot Hero measures game adoption and where play slows down by UTC day, approximate country,
U.S. state when available, and mode. See the [setup and reporting guide](README.md) for the private
report, local verification, and rollout steps.

## What we collect

| Event | When it fires | Fields sent alongside event type and mode |
| --- | --- | --- |
| Page visit | On each game page load, including refreshes | None |
| New board | When the player clicks **New board** | Previous board status and, for an in-progress board, accepted attempts and targets left |
| Mode change | When the player selects a different mode | None. Counts are attributed to the destination mode |
| Start | First accepted shot on a board, including a miss | Theme in use for that shot |
| Milestones | When an accepted shot first reaches one or more tracked milestones | Reached milestones |
| Completion | First winning shot on a board | Final shots, targets hit, elapsed whole seconds, five-point score bucket |
| Theme switch | When the player selects a different theme | Destination theme |
| Equation families | After up to 20 accepted attempts, on a 30-second timer, when a board ends, or when leaving the page | Counts by family and the number of attempts that used trig |

Each document load can register one page visit. Rerenders, mode changes, and restoring a page
from the browser's back/forward cache do not add visits. Switching modes creates a fresh board
without counting a **New board** click. Loading a board, resetting it, and rejecting an equation
do not start a game.

A reset is **untouched** if the board has never accepted a shot, **won** if it currently has no
targets left, and **in progress** otherwise. Undo restores targets without erasing accepted
attempts. Undoing the only shot still leaves an in-progress board, and undoing a win makes the
board in progress until it is won again. The in-progress reset summary uses lifetime accepted
attempts, capped at 10,000, and the current number of targets left after any undo.

Each board can reach each of the 3, 6, and 10 accepted-attempt milestones and the 8, 4, and 1
remaining-target milestones once. Misses and shots later undone count toward the attempt milestones.
A shot can reach several target thresholds at once. Undo preserves the start, milestone, and
completion markers. New boards and mode changes clear them. Completion shots include misses and
exclude undone shots. Completion time runs from the first accepted shot to the winning shot,
includes pauses, and caps at seven days.

Reporting is on by default when configured. Opting out suppresses page visits, reset clicks,
mode changes, theme switches, and play events. A board whose first accepted shot happened while
reporting was off, or whose reporting was turned off mid-play, stays excluded from subsequent
milestone, completion, reset, and equation-family reporting. Re-enabling reporting allows new
opted-in actions, including an untouched reset and the next board's first accepted shot.
It does not send an earlier visit or replay any events.

The browser classifies accepted equations using the plotter's parser. Horizontal constant
functions go in **Constant**, while vertical lines and first-degree equations go in **Line**.
Explicit degree-two and higher-degree polynomials have separate categories. Equations in implicit
form go in **Implicit**, with first-degree equations counted as lines. Other explicit forms, such
as variable denominators or square roots of variables, go in **Other**. This is a structural
classification and can miss reductions that depend on algebraic cancellation. A trig function
call adds the overlapping trig tag, including calls with constant arguments.

Family counts include misses and accepted attempts later undone. A **New board** click or mode
change sends remaining counts for the departing board. Wins, the timer, and leaving the page
also send remaining counts, so unfinished boards can contribute. The browser keeps pending
totals in memory and clears them on opt-out. The Worker receives only the mode, family totals,
and trig count. A batch is dated and located at receipt.

The Worker uses its own clock and Cloudflare's IP-based country and region for each request.
Missing country and Tor map to `XX`. U.S. requests can include a state or D.C. code. Missing or
unrecognized state codes and historical U.S. totals appear as **Unknown state**. D1 holds daily
game counts and sums, plus daily theme counts for the same dimensions. The Worker validates the
event fields, numeric bounds, themes, and milestones before incrementing aggregates. Cloudflare
processes network information for delivery and location lookup. Equations, individual shots,
IP addresses, player identifiers, and student information are excluded from analytics storage.
Worker logs, traces, and Issues are disabled. Aggregates have no expiry.

## Public statistics

`GET /stats` returns only the all-time worldwide sum of reported board starts, including
starts from older clients. Migration `0005` seeds that total from historical starts, and database
triggers update it as the daily counts change. `GET /score-histograms` returns worldwide counts by mode and
five-point score bucket, with no date or location breakdown. A bucket index is the winning
score divided by five and rounded down. The Worker increments the completion and bucket counts
in one D1 batch. Completions from clients without bucket reporting still count as completions.
Successful responses advertise a five-minute cache lifetime to browsers and
[Cloudflare Workers Cache](https://developers.cloudflare.com/workers/cache/) in production.

On a win and in Personal Records, the browser estimates percentiles from the number of
reported wins in lower buckets plus half the wins in the same bucket, divided by the reported
wins in that mode. Modes need at least 20 reported wins with buckets before their histograms
are published. Estimates describe reported wins and can move as new wins are counted.
Public reads are available with sharing turned off and carry no score or personal record.

## How to read the counts

- Visits measure page loads. Refreshes and multiple tabs can contribute multiple visits for one
  player. A visit has the mode displayed at load. A reset uses the departing board's mode.
  Closing, refreshing, and changing modes do not count as **New board** clicks.
- Reset averages divide the summed accepted attempts and targets left by the in-progress reset
  count. They describe players who clicked **New board** with an unfinished board.
- Compare milestone counts within a mode over a stable reporting period to see how far play
  typically gets. Target milestones overlap, and each is a cumulative count of boards reaching
  that threshold. Starts with milestone tracking use starts from the updated client, which
  also reports the starting theme. Historical and older-client starts still appear in the
  overall start totals.
- Each event is counted independently. A board can span days or locations, and one event may
  arrive when another fails. Milestone-to-start and completion-to-start ratios compare event
  volumes. They cannot match a specific start to an outcome.
- Theme starts measure the theme at the first accepted shot. Switches count selections of
  the destination theme, including multiple switches by the same player.
- Equation families count accepted attempts from clients with classification enabled. Each
  classified attempt belongs to one family, and trig overlaps the family counts. The batches
  blend won and unfinished boards. They can arrive after the shots were made or be lost if
  the page closes before a send succeeds.
- Divide completed-shot or elapsed-second totals by completions to estimate averages for wins.
  Sum the totals and completions before dividing across buckets. Targets hit equals the number
  of targets on a won board.
- The counts leave unique players, repeat play, and classroom usage unmeasured. Browsers can opt
  out or lose requests, and the public endpoint can accept fabricated events. Treat totals as
  directional estimates. The client drops failed requests without retrying.
