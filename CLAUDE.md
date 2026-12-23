# Jump Down a Hole: BACKEND (game server)

Frontend (3D client) lives at `../Jump-down-a-hole`. Colyseus + Mongo. Started as a copy of another game's server; nothing of that is left (the old code is in the first commit). Never touch `C:\ThreeJS\Bowling-roll*`.

- `npm start` (tsx watch, port 2567), `npm run build` (tsc -> `build/`), `npm test` (mocha + `@colyseus/testing`, Mongo faked via `__setPlayersForTest`; tests share one booted server, `test/server.ts`). Node >= 22.
- **The server decides.** `src/rules/` is a copy of the game's own rules (frontend `src/hole/{balance,economy,fall,catalog,game}.ts`). Never edit it here: change the game and run `npm run sync-rules` there (`-- --check` tells whether the two are the same). Deploy both together when the rules change.
- One room, `world` (`src/rooms/WorldRoom.ts`; the protocol is in its header). After joining, the client says who it is with `identify`; nothing is sent before that, because the client may not be listening yet.
  - The `bonus` command (rewarded ads) is only taken after `ad` verified a reward token.
  - The client runs every command (`Command` in `rules/game.ts`) on its own copy at once and sends it as `do { seq, at, c }`. The server runs it on its save and answers `ok { seq, sum }` or, if it was refused, out of order or different, `save` with the save that counts.
  - The dice (`rng`) are in the save and the time comes with the command (never later than the server's clock + `CLOCK_SLACK_MS`, never earlier than the last command), so both sides get the same result. A repeated `seq` is answered but not done again.
  - Dives: `dive` starts one with the seed the save already holds, `end` reports it. `checkDive()` refuses what cannot have happened (too deep for the time, impossible tallies, an egg that is not in that shaft...). It is generous: it stops made-up numbers, not good players.
- Saves (`src/db.ts`, collection `divers`): `{ save, record, videos, username, session, updatedAt }`. Written after every command; lifts and passing time at most every `LAZY_SAVE_MS`. `readSave()` cleans whatever comes out of the database.
  - `session` names the one connection that may write. A second login takes over and the first gets `moved`, also across server processes.
  - A save that cannot be read is never overwritten: the client gets `offline` and asks again.
  - New accounts start from `newSave` here; nothing comes from the browser. Guests and servers without `MONGODB_URI` are never stored.
- Identity: `identify` carries the Bloxity token, verified with the platform (`src/boxity.ts`); only the returned `user._id` is an account id. Outside production `dev:<name>` is accepted.
- Room: `ROOM_MAX_CLIENTS` = 6, one `plot` each. Position, look and plot contents are relayed through the schema (`src/roster.ts` cleans them).
- Platform (`src/platform.ts`, `src/legion-room-reporter.ts`): leaderboards, stats, ribbons, video items, live events, Open Rooms reporting. All no-ops without the hosting report token.
- Leaderboard (`src/leaderboard.ts`): top 6 by `record`, one cached list per process, sent as `board` on joining and every minute.
- Roster (`PlayerState`): `username`, `pfp`, `depth` (m while diving, -1 in the Hub) for the heads on everybody's depth bar.
- CI/CD: `.github/workflows/deploy.yml` tests on PRs and pushes to `main`/`dev`; pushes also build a GHCR image and deploy to Bloxity Legion (`main` = prod, `dev` = dev), sending `roomSize` = `ROOM_MAX_CLIENTS` from `src/constants.ts`. Needs repo var/secret `LEGION_GAME_ID` (= `jump-down-a-hole`, check it before the first push) and secret `LEGION_DEPLOY_TOKEN`.
