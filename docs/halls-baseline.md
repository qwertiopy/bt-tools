# Halls 2.0 comparison fixture

The recovered Halls_2.0_gameplay_only_replay.html embeds a JSON object in a const DATA assignment. Its contents are a comparison fixture for decoder development. The observations below were checked against that embedded object and rendering code. Raw replay verification is pending.

| Viewer observation | Value |
| --- | --- |
| Metadata | Halls 2.0, tdm, version 1.0.3, 300000 ms |
| Geometry | 24 columns × 12 rows, 100 viewer units per tile, row increases downwards |
| Roster | 5 player IDs |
| Position snapshots | 9090 from 7 to 298636 ms |
| Events | 40 score, 40 death, 13 chat |
| Pickup display intervals | 488 including post-game data |
| First pickup interval | minigun at (1150, 250) from 101 inclusive to 856 exclusive ms |
| First score | Blue 0, red 1 at 32819 ms |
| First elimination | unknownuser → lordpearl at (301, 513), weapon code re, 32820 ms |
| Final gameplay score | Blue 22, red 18 at 296103 ms |

The pickup intervals establish when an object is displayed. Their end times alone do not identify a collector. The last chat at 317085 ms and pickup intervals beyond 317800 ms demonstrate that the displayed duration cannot be used as a file boundary.

The viewer interpolates positions for matching IDs when both endpoints have nonzero coordinates, displacement is at most 80 units and the gap is at most 150 ms. Its white indicator uses atan2(vy, vx) for speed greater than 10. This is movement direction. The viewer does not render projectile records or supply an independent measurement of turret aim.

For a raw replay decoder, compare timestamps independently for scores and deaths, retain the original weapon code, preserve post-game records, and report projectile identity, ownership and inferred trajectory separately.
