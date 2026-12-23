import { canOpenSummary } from "../components/GameSummaryLink";
import { formatGameRound } from "../utils/gameRound";
import { usePreferences } from "../preferences/context";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { getScheduleGames } from "../api/gamesApi";
import { availableSeasons, seasonGames, scheduledGameTime, CURRENT_SEASON } from "../utils/schedule";
import TeamLogo from "../components/TeamLogo";

export default function GamesPage() {
  const { t, language } = usePreferences();
  const [params, setParams] = useSearchParams();
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["schedule-games"], queryFn: getScheduleGames,
    refetchInterval: 3000, staleTime: 2000, refetchOnMount: true, refetchOnWindowFocus: true, refetchOnReconnect: true,
  });
  const seasons = availableSeasons(data);
  const requested = params.get("season");
  const season = requested === "all" || seasons.includes(requested) ? requested : CURRENT_SEASON;
  const games = seasonGames(data, season);
  if (isLoading) return <p>{t("Loading...")}</p>;
  if (isError) return <p>{t("Unable to load data. Please try again.")}</p>;

  return <section>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-bold">{t("Games")}</h1>
      <label className="flex items-center gap-2 text-sm font-medium">
        {t("Season")}
        <select value={season} onChange={event => {
          const next = new URLSearchParams(params);
          next.set("season", event.target.value);
          setParams(next);
        }} className="min-h-11 rounded-lg border border-line bg-surface px-3 py-2 text-ink">
          {seasons.map(value => <option key={value} value={value}>{value}</option>)}
          <option value="all">{t("All seasons")}</option>
        </select>
      </label>
    </div>
    {games.length === 0 ? <p className="text-muted">{t("No games in this season")}</p> : (
      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {games.map(game => {
          const scheduled = game.status === "SCHEDULED";
          const postponed = game.status === "POSTPONED";
          const unplayed = scheduled || postponed;
          const finished = game.status === "FINISHED";
          const noStats = finished && !canOpenSummary(game);
          const startTime = scheduledGameTime(game);
          const teamScore = unplayed ? "—" : Number(game.team_score ?? 0);
          const opponentScore = unplayed ? "—" : Number(game.opponent_score ?? 0);
          const home = { name: game.is_home_game ? "Afeka" : game.opponent_name, score: game.is_home_game ? teamScore : opponentScore };
          const away = { name: game.is_home_game ? game.opponent_name : "Afeka", score: game.is_home_game ? opponentScore : teamScore };
          const result = teamScore > opponentScore ? "W" : teamScore < opponentScore ? "L" : "D";
          const row = <>
            <div className="games-list-meta text-xs text-muted">
              <span className="break-words">{formatGameRound(game, t)}</span>
              <span className="flex shrink-0 flex-col gap-1 text-end tabular-nums"><span>{postponed && `${t("Original date")}: `}{new Date(Number(game.game_date_epoch)).toLocaleDateString(language === "he" ? "he-IL" : "en-GB", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric" })}</span>{startTime && <time dateTime={startTime} dir="ltr" className="font-semibold text-ink">{startTime}</time>}</span>
            </div>
            <div className={`grid min-w-0 items-center gap-x-3 gap-y-1 ${noStats ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]"}`}>
              <GameTeamRow team={home} winner={finished && home.score > away.score} row={1} scoreColumn={noStats && language === "he" ? 3 : 2} />
              <GameTeamRow team={away} winner={finished && away.score > home.score} row={2} scoreColumn={noStats && language === "he" ? 3 : 2} />
              {noStats && <span style={{ gridColumn: language === "he" ? 2 : 3, gridRow: "1 / span 2" }} className="max-w-24 text-xs text-muted">{t("No stats available")}</span>}
            </div>
            {finished ? <div aria-label={t(result === "W" ? "Win" : result === "L" ? "Loss" : "Draw")} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${result === "W" ? "bg-success" : result === "L" ? "bg-danger" : "bg-muted"}`}>{result}</div>
              : <span className="shrink-0 rounded-full bg-raised px-2 py-1 text-xs font-medium text-muted">{t(postponed ? "Postponed" : scheduled ? "Scheduled" : "Live")}</span>}
          </>;
          return <li key={game.id} className="border-b border-line last:border-b-0">
            {canOpenSummary(game) ? <Link to={`/games/${game.id}`} className="games-list-row transition hover:bg-raised focus-visible:bg-raised">{row}</Link>
              : <div className="games-list-row">{row}</div>}
          </li>;
        })}
      </ul>
    )}
  </section>;
}

function GameTeamRow({ team, winner, row, scoreColumn }) {
  const { teamName } = usePreferences();
  return <div className={`contents ${winner ? "font-bold text-ink" : "font-medium text-muted"}`}>
    <div style={{ gridColumn: 1, gridRow: row }} className="flex min-w-0 items-center gap-2">
      <TeamLogo name={teamName(team.name)} className="h-7 w-7" />
      <span className="min-w-0 flex-1 break-words text-sm">{teamName(team.name)}</span>
    </div>
    <span style={{ gridColumn: scoreColumn, gridRow: row }} className="text-base tabular-nums">{team.score}</span>
  </div>;
}
