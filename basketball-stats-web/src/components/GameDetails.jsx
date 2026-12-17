import GameScoreboard, { StickyGameHeader } from "./GameScoreboard";
import LiveIndicator from "./LiveIndicator";
import GameShotMap from "./GameShotMap";
import LiveCourt from "./LiveCourt";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import TeamStats from "./TeamStats";
import { formatGameRound } from "../utils/gameRound";
import { usePreferences } from "../preferences/context";
import BoxScore from "./BoxScore";
import PlayByPlay from "./PlayByPlay";
import MomentumChart from "./MomentumChart";
import QuarterScores from "./QuarterScores";
import { getPeriodScores, buildMomentumPoints } from "../utils/gameStats";

const wideScreenQuery = "(min-width: 1280px)";
function subscribeToScreenSize(callback) {
  const query = window.matchMedia?.(wideScreenQuery);
  query?.addEventListener?.("change", callback);
  return () => query?.removeEventListener?.("change", callback);
}
const isWideScreen = () => window.matchMedia?.(wideScreenQuery).matches ?? false;
export default function GameStatsView(props) {
  return <GameStatsContent key={props.game.id} {...props} />;
}
function GameStatsContent({
  game,
  players = [],
  events = [],
  teamStats,
  shots = [],
  lineupEvents = [],
  liveEvents,
  feedError = false,
}) {
  const { t } = usePreferences();
  const [activeTab, setActiveTab] = useState("box");
  const wide = useSyncExternalStore(subscribeToScreenSize, isWideScreen, () => false);
  const selectedTab = wide && activeTab === "pbp" ? "box" : activeTab;
  const tabId = useId();
  const scoreboardRef = useRef(null);
  const tabs = [
    ["box", "Box Score"],
    ...(!wide ? [["pbp", "Play by Play"]] : []),
    ["team", "Team Stats"],
    ["shots", "Shot map"],
  ];
  const momentumPoints = buildMomentumPoints(events, game.quarter_length_sec);
  const teamScore = Number(game.team_score ?? 0);
  const opponentScore = Number(game.opponent_score ?? 0);
  const homeTeamName = game.is_home_game ? "Afeka" : game.opponent_name;
  const awayTeamName = game.is_home_game ? game.opponent_name : "Afeka";
  const homeScore = game.is_home_game ? teamScore : opponentScore;
  const awayScore = game.is_home_game ? opponentScore : teamScore;
  const periodScores = getPeriodScores(
    events,
    game.is_home_game,
    game.quarters_count,
  );
  return (
    <div>
      <StickyGameHeader scoreboardRef={scoreboardRef} game={game} homeTeamName={homeTeamName} awayTeamName={awayTeamName} homeScore={homeScore} awayScore={awayScore} events={events} />
    <section className="game-summary-layout">
      <div className="game-summary-overview min-w-0 space-y-5">
      <GameHeader
        scoreboardRef={scoreboardRef}
        game={game}
        homeTeamName={homeTeamName}
        awayTeamName={awayTeamName}
        homeScore={homeScore}
        awayScore={awayScore}
        periodScores={periodScores}
        momentumPoints={momentumPoints}
        events={events}
        players={players}
        liveEvents={liveEvents}
        feedError={feedError}
      />
      {wide && <PlayByPlay events={events} game={game} players={players} />}
      </div>
      <div className="game-summary-statistics min-w-0 overflow-hidden rounded-[20px] bg-surface">
        <div
          role="tablist"
          aria-label={t("Game statistics")}
          className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2 sm:gap-2"
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              return;
            event.preventDefault();
            const direction = document.documentElement.dir === "rtl" ? -1 : 1;
            const index = tabs.findIndex(([key]) => key === selectedTab);
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? tabs.length - 1
                  : (index +
                      (event.key === "ArrowRight" ? direction : -direction) +
                      tabs.length) %
                    tabs.length;
            setActiveTab(tabs[next][0]);
            document.getElementById(`${tabId}-${tabs[next][0]}`)?.focus();
          }}
        >
          {tabs.map(([key, label]) => (
            <button
              key={key}
              id={`${tabId}-${key}`}
              role="tab"
              aria-selected={selectedTab === key}
              aria-controls={`${tabId}-${key}-panel`}
              tabIndex={selectedTab === key ? 0 : -1}
              onClick={() => setActiveTab(key)}
              className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-semibold ${selectedTab === key ? "border-accent text-accent" : "border-transparent text-muted"}`}
            >
              {t(label)}
            </button>
          ))}
        </div>
        {tabs.map(([key]) => (
          <div
            key={key}
            id={`${tabId}-${key}-panel`}
            role="tabpanel"
            aria-labelledby={`${tabId}-${key}`}
            hidden={selectedTab !== key}
            tabIndex={0}
          >
            {key === "box" ? (
              <BoxScore
                embedded
                game={game}
                players={players}
                events={events}
                lineupEvents={lineupEvents}
                shots={shots}
              />
            ) : key === "pbp" ? (
              <PlayByPlay embedded events={events} game={game} players={players} />
            ) : key === "team" ? (
              <TeamStats
                embedded
                stats={teamStats}
                opponentName={game.opponent_name}
                game={game}
                events={events}
              />
            ) : (
              <GameShotMap embedded shots={shots} opponentName={game.opponent_name} />
            )}
          </div>
        ))}
      </div>
    </section>
    </div>
  );
}
function GameHeader({
  game,
  homeTeamName,
  awayTeamName,
  homeScore,
  awayScore,
  periodScores,
  momentumPoints,
  events = [],
  players,
  liveEvents,
  feedError,
  scoreboardRef,
}) {
  const { t } = usePreferences();
  const regulationPeriods = Number(game.quarters_count) || 4;
  return (
    <div className="rounded-[20px] bg-surface p-4">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="rounded-full bg-raised px-3 py-1 text-xs font-bold text-muted">
          {game.status === "LIVE" ? (
            <LiveIndicator label={t("LIVE")} showLabel />
          ) : (
            t("FINAL")
          )}
        </div>

        <div className="text-xs bg-raised text-muted rounded-full px-3 py-1">
          {`${formatGameRound(game, t)} • ${new Date(
            Number(game.game_date_epoch),
          ).toLocaleDateString("he-IL", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })}`}
        </div>
      </div>
      <div
        ref={scoreboardRef}
        className="game-result rounded-2xl px-3 py-4"
        style={{
          "--result-left": game.is_home_game
            ? "var(--momentum-opponent)"
            : "var(--momentum-team)",
          "--result-right": game.is_home_game
            ? "var(--momentum-team)"
            : "var(--momentum-opponent)",
        }}
      >
        <GameScoreboard game={game} homeTeamName={homeTeamName} awayTeamName={awayTeamName} homeScore={homeScore} awayScore={awayScore} events={events} />
      </div>
      <div className="mt-4">
        <MomentumChart
          momentumPoints={momentumPoints}
          opponentName={game.opponent_name}
          periodLength={game.quarter_length_sec}
          regulationPeriods={regulationPeriods}
          recordedPeriods={periodScores.length}
          game={game}
        />
      </div>
      {game.status === "LIVE" && (
        <div className="mt-4">
          <LiveCourt
            game={game}
            players={players}
            events={liveEvents}
            feedError={feedError}
          />
        </div>
      )}
      <QuarterScores
        periodScores={periodScores}
        regulationPeriods={regulationPeriods}
        homeTeamName={homeTeamName}
        awayTeamName={awayTeamName}
      />
    </div>
  );
}
