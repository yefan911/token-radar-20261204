# token-radar-20261204

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yefan911/token-radar-20261204/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yefan911/token-radar-20261204/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Launch Radar: every protocol that records no token yet, ranked by what its launch would be worth if its record stayed as it is — with a concrete farm plan for each one. Built from the sealed DefiLlama snapshot of 2026-11-14 (758 protocols, 40 on the watchlist). The board ranks 200 protocols: the whole 40-protocol watchlist plus the 160 highest-TVL pre-token protocols below the $50M floor.

## How the value is worked out

`implied = TVL × launch multiple × growth × maturity × breadth × category tilt` — the launch-multiple model in `lib/model.ts`, derived only from the snapshot's own figures (TVL, 7-day change, time listed with no token recorded, category, chains). Protocols whose token already trades are set aside into an "already trading" reference list and never take a ranked row. Nothing here predicts whether or when a token is issued; the implied value is this radar's own claim.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Requires Node.js 22.18 or later (standard library only, no install). Two runs write identical bytes. `out/` holds `board.json`, `data.js`, `dashboard/` and `screenshots/`, plus `dossier.json`.

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards
