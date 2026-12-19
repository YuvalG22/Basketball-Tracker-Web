import { useStatsSeason } from "../hooks/useStatsSeason";
import StatsSeasonSelector from "../components/StatsSeasonSelector";
import {
  sumShooting,
  shootingStats,
  shootingValue,
} from "../utils/playerShooting";
import { useMinutes } from "../timing/context";
import { formatMinutes } from "../utils/playingTime";
import { formatAveragePlusMinus } from "../utils/plusMinus";
import ShotMap from "../components/ShotMap";
import { usePreferences } from "../preferences/context";
import PlayerAvatar from "../components/PlayerAvatar";
import PlayerGameLog from "../components/PlayerGameLog";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getPlayerDetails } from "../api/playersApi";

const formatAverage = (value) =>
  value == null || !Number.isFinite(Number(value))
    ? "—"
    : Number(value).toFixed(1);

export default function PlayerDetailsPage() {
  const { t } = usePreferences();
  const { playerId } = useParams();
  const selection = useStatsSeason();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["player-details", playerId, selection.season],
    queryFn: () => getPlayerDetails(playerId, selection.season),
    enabled: selection.ready,
  });
  const selector = <StatsSeasonSelector selection={selection} />;
  if (selection.query.isError || isError)
    return (
      <section className="space-y-5">
        {selector}
        <p role="alert">{t("Unable to load data. Please try again.")}</p>
      </section>
    );
  if (!selection.ready || isLoading || !data)
    return (
      <section className="space-y-5">
        {selector}
        <p role="status">{t("Loading...")}</p>
      </section>
    );
  const { player, averages = {}, games = [] } = data;
  return (
    <section className="space-y-5">
      {selector}
      {games.length === 0 && (
        <p role="status" className="rounded-xl bg-raised p-3 text-muted">
          {t("No player stats available for this season.")}
        </p>
      )}
      <PlayerHeader
        season={selection.season}
        player={player}
        averages={averages}
        games={games}
        gamesCount={games.length}
        shots={games.flatMap((game) => game.shots ?? [])}
      />
      <PlayerGameLog
        key={selection.season}
        games={games}
        playerId={playerId}
        player={player}
        playerName={player.name}
      />
    </section>
  );
}
function PlayerHeader({ season, player, averages, gamesCount, games, shots }) {
  const { t, playerName } = usePreferences();
  const timing = useMinutes(season);
  const playerId = String(player.id ?? player.player_id);
  const average = (field, key) =>
    formatAverage(
      averages[key] ??
        (gamesCount
          ? games.reduce((total, game) => total + Number(game[field] ?? 0), 0) /
            gamesCount
          : 0),
    );
  return (
    <div className="rounded-[20px] bg-surface p-5">
      <div className="flex items-center gap-4">
        <PlayerAvatar player={player} className="h-16 w-16" />

        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold sm:text-3xl">
            {playerName(player.name)}
          </h1>
          <p className="text-sm text-muted">
            {gamesCount} {t("games played")}
          </p>
        </div>
      </div>

      <section className="mt-6 min-w-0" aria-label={t("Season averages")}>
        <h2 className="mb-4 text-lg font-bold">{t("Season averages")}</h2>
        <div className="grid min-w-0 grid-cols-3 gap-3">
          <MainStat
            label="PTS"
            fullLabel="Points"
            value={average("points", "ppg")}
          />
          <MainStat
            label="REB"
            fullLabel="Rebounds"
            value={average("rebounds", "rpg")}
          />
          <MainStat
            label="AST"
            fullLabel="Assists"
            value={average("assists", "apg")}
          />
        </div>
      </section>
      <section
        className="mt-6 min-w-0 rounded-2xl bg-raised p-4 sm:p-5"
        aria-label={t("Season shot map")}
      >
        <h2 className="mb-4 text-lg font-bold">{t("Season shot map")}</h2>
        <ShotMap allowZones shots={shots} />
        <SeasonStatistics
          games={games}
          averages={averages}
          timing={timing}
          playerId={playerId}
          average={average}
        />
      </section>
    </div>
  );
}
function MainStat({ label, fullLabel, value }) {
  const { t } = usePreferences();
  return (
    <div className="rounded-2xl bg-raised p-3 text-center">
      <div dir="ltr" className="text-2xl font-bold text-ink">
        {value ?? 0}
      </div>
      <div className="mt-1 text-xs text-muted">
        <span className="sm:hidden">{t(label)}</span>
        <span className="hidden sm:inline">{t(fullLabel)}</span>
      </div>
    </div>
  );
}

function SeasonStatistics({ games, averages, timing, playerId, average }) {
  const { t } = usePreferences();
  const foulAverage =
    averages.fpg ??
    (games.length &&
    games.some(
      (game) =>
        game.fouls != null ||
        timing.games[String(game.game_id)]?.players?.some(
          (row) => String(row.player_id) === playerId && row.fouls != null,
        ),
    )
      ? Number(
          (
            games.reduce(
              (total, game) =>
                total +
                Number(
                  game.fouls ??
                    timing.games[String(game.game_id)]?.players?.find(
                      (row) => String(row.player_id) === playerId,
                    )?.fouls ??
                    0,
                ),
              0,
            ) / games.length
          ).toFixed(1),
        )
      : null);
  const drawnAverage =
    averages.fdpg ??
    (games.some((game) => game.fouls_drawn != null)
      ? average("fouls_drawn", "fdpg")
      : null);
  const plusMinus = timing.plusMinusTotals?.[playerId];
  const stats = [
    ["Games played", games.length],
    ["Minutes", formatMinutes(timing.averages[playerId])],
    ["Points", average("points", "ppg")],
    ...shootingStats(sumShooting(games)).map(([label, made, attempts]) => [
      label,
      shootingValue(made, attempts, 1),
    ]),
    ["Rebounds", average("rebounds", "rpg")],
    ["Defensive Rebounds", average("defensive_rebounds", "drpg")],
    ["Offensive Rebounds", average("offensive_rebounds", "orpg")],
    ["Assists", average("assists", "apg")],
    ["Steals", average("steals", "spg")],
    ["Blocks", average("blocks", "bpg")],
    ["PIR", games.every(game => game.pir != null) && games.length ? average("pir", "pir") : "—"],
    ["Turnovers", average("turnovers", "tpg")],
    ["Fouls", formatAverage(foulAverage)],
    ["Fouls drawn", formatAverage(drawnAverage)],
    [
      "Plus/minus",
      formatAveragePlusMinus(
        plusMinus != null && games.length
          ? plusMinus / games.length
          : undefined,
      ),
    ],
  ];
  return (
    <section
      className="mt-6 border-t border-line pt-5"
      aria-label={t("Player statistics")}
    >
      <h3 className="mb-3 text-lg font-bold">{t("Player statistics")}</h3>
      <dl className="divide-y divide-line">
        {stats.map(([label, value]) => (
          <div
            key={label}
            className="flex min-w-0 items-center justify-between gap-3 py-3"
          >
            <dt className="min-w-0 text-sm text-muted">{t(label)}</dt>
            <dd
              dir="ltr"
              className="shrink-0 text-sm font-bold tabular-nums text-ink"
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
