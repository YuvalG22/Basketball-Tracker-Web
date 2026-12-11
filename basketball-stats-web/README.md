# React + Vite

## League page

`/league` displays the standings and league-wide schedule from `src/data/league.json`,
imported from the supplied `league_clean.json`. To refresh the data, replace this
snapshot with the same schema and rebuild the site. The page shows its `updatedAt`
timestamp; it does not automatically fetch updates. Published standings and points
are preserved, including technical results. Times are shown in the league's
`Asia/Jerusalem` timezone; unknown playoff participants, times and venues remain
unconfirmed. League match IDs are external IDs and are not used as API summary links.

## Live court

LIVE games show the court directly below the momentum graph, without a separate tab, heading, or view controls. The court shows the confirmed clock and infers possession from recorded events; floor team names, foul badges, and the standalone scoreboard are omitted. Possession appears only when known and after the current shot's six-second display ends. Newly received shots follow a white dashed arc from the recorded location to the rim, with a make/miss marker at the basket and a compact midcourt card showing the current confirmed score and scorer (makes) or recorded rebounder (misses). Misses wait for their recorded rebound before starting the full six-second display; unnamed team rebounds show the team. Makes appear immediately, and missing scorers say "Not recorded". Missing locations and free throws show the card only. Initial loads and reconnects synchronize without animating history or pending misses.

Game details expose the complete non-deleted event feed as `liveEvents`. Older APIs are supported through a fresh `/events` request on each live poll, sharing only concurrent requests rather than the historical availability cache. No migration or Android update is needed. Failed event lookups show visualization unavailable and interrupted updates. Finished games retain the existing statistics tabs.

## Live game feed

The homepage and site banner discover live games through `GET /games/live`.
The existing `/games/:gameId` page polls game details every three seconds while
LIVE, retaining its selected tab and filters. FINISHED games stop polling.
Recorder heartbeats arrive every five seconds; 15 seconds without contact marks
the feed interrupted. Game time stays fixed between baskets and clock controls;
heartbeats alone refresh connection health without moving the displayed time.

Release order:

1. Deploy the API first. Its normal startup applies the additive `live_clock` and
   `last_recorder_contact_at` database migration before accepting traffic.
2. Build and install the updated Android app on the recording tablet.
3. Deploy the web build (`npm run build`). No hosting or subscription changes
   are required by the code. The recorder screen should remain open and awake.
4. Verify a game from a second device: start, score, pause/resume, disconnect,
   reconnect, correct a score, and finish. Confirm matching final totals.

The new tablet calls `POST /games/:gameId/heartbeat` with `period`, `remaining`,
`running`, `clientRevision`, and optional `publishClock` (for explicit clock controls).
The API accepts heartbeats only for an existing
LIVE game at the matching uploaded revision. Public clocks display confirmed game
time without estimating a ticking countdown.
Public summaries use a consistent transaction and a bounded one-second cache
invalidated after API transactions. This version targets one API process and
up to 15 viewers, with anonymous viewing and no authorization layer.

Validation: run `npm test` here; run `npm test` and `npm run test:postgres` in the
API project; run `gradlew.bat :app:testDebugUnitTest` in the Android project.
PostgreSQL integration tests use temporary tables and roll back their changes.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
