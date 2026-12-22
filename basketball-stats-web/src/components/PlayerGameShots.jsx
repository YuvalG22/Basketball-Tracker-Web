import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getGameDetails } from "../api/gamesApi";
import { usePreferences } from "../preferences/context";
import { buildCourtFrames, compareCourtEvents, courtEventLabel } from "../utils/liveCourt";
import { periodLabel } from "../utils/playByPlay";
import ShotMap from "./ShotMap";

export default function PlayerGameShots({ game, playerId, period = "all", fallbackShots = [] }) {
  const { t, language, teamName } = usePreferences();
  const [activeShot, setActiveShot] = useState(null);
  const gameId = game.game_id ?? game.id;
  // Player history contains locations only. The shared game detail cache has
  // full events, including missed shots, clocks and score snapshots.
  const detail = useQuery({
    queryKey: ["game-details", String(gameId)],
    queryFn: () => getGameDetails(gameId),
    enabled: gameId != null && playerId != null,
  });
  const data = detail.data;
  const result = data?.game ?? game;
  const events = useMemo(() => {
    if (data?.liveEvents) {
      const frames = buildCourtFrames(data.liveEvents);
      const last = frames.at(-1);
      const complete = [result.team_score, result.opponent_score].every(score => score != null && score !== "" && Number.isFinite(Number(score))) &&
        last?.teamScore === Number(result.team_score) && last?.opponentScore === Number(result.opponent_score);
      // Misses often have no score snapshot. Reconstruct from all teams' baskets
      // and free throws only when the feed accounts for the full game score.
      return complete ? frames.map(frame => ({ ...frame.event, team_score_at_event: frame.teamScore, opponent_score_at_event: frame.opponentScore })) : data.liveEvents;
    }
    const eventsById = new Map((data?.events ?? []).map(event => [String(event.id), event]));
    return data?.shots?.map(shot => ({ ...shot, ...eventsById.get(String(shot.id)) }));
  }, [data, result.team_score, result.opponent_score]);
  const shots = events && playerId != null
    ? events.filter(shot => String(shot.player_remote_id) === String(playerId) &&
      (period === "all" || String(shot.period) === period))
    : fallbackShots;
  const fieldGoals = shots.filter(shot => !shot.is_deleted && /^(TWO|THREE)_(MADE|MISS)$/.test(shot.type))
    .toSorted(compareCourtEvents);
  const highlightedShot = fieldGoals.includes(activeShot) ? activeShot : null;
  const homeIsAfeka = game.is_home_game !== false;
  const homeName = teamName(homeIsAfeka ? "Afeka" : game.opponent_name);
  const awayName = teamName(homeIsAfeka ? game.opponent_name : "Afeka");
  const direction = language === "he" ? "rtl" : "ltr";

  return <div dir={direction} className="flex min-h-0 flex-col md:h-full">
    <div className="shrink-0">
      <h3 className="mb-3 font-bold">{t("Shot map")}</h3>
      <ShotMap shots={fieldGoals} highlightedShot={highlightedShot} />
    </div>
    <h3 className="mb-2 mt-5 shrink-0 font-bold">{t("Shot history")}</h3>
    {detail.isFetching && !data && <p role="status" className="mb-2 text-sm text-muted">{t("Loading...")}</p>}
    {detail.isError && <p role="status" className="mb-2 text-sm text-muted">
      {t("Unable to load data. Please try again.")}{" "}
      <button type="button" className="underline" onClick={() => detail.refetch()}>{t("Retry")}</button>
    </p>}
    {fieldGoals.length === 0 ? <p className="text-sm text-muted">{t("No field goals recorded for this period.")}</p> :
      <ul aria-label={t("Shot history")} tabIndex={0} className="min-h-0 max-h-64 divide-y divide-line overflow-y-auto overscroll-contain md:max-h-none md:flex-1">
        {fieldGoals.map((shot, index) => {
          const seconds = shot.clock_sec_remaining == null || shot.clock_sec_remaining === "" ? NaN : Number(shot.clock_sec_remaining);
          const clock = Number.isFinite(seconds) && seconds >= 0 ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}` : "—";
          const label = Number(shot.period) > 0 ? t(periodLabel(Number(shot.period), Number(game.quarters_count) || 4)) : "—";
          const homeScore = homeIsAfeka ? shot.team_score_at_event : shot.opponent_score_at_event;
          const awayScore = homeIsAfeka ? shot.opponent_score_at_event : shot.team_score_at_event;
          return <li key={shot.id ?? index}>
            <button type="button" data-shot-row={shot.id ?? index}
              onMouseEnter={() => setActiveShot(shot)} onMouseLeave={() => setActiveShot(null)}
              onFocus={() => setActiveShot(shot)} onBlur={() => setActiveShot(null)} onClick={() => setActiveShot(shot)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-start text-sm focus-visible:outline-2 focus-visible:outline-accent ${highlightedShot === shot ? "bg-surface" : "hover:bg-surface"}`}>
              <span className="min-w-0">
                <span className={`block font-semibold ${shot.type.endsWith("MADE") ? "text-success" : "text-danger"}`}>{t(courtEventLabel(shot.type))}</span>
                <span className="mt-1 block text-xs text-muted"><bdi>{label}</bdi>{" · "}<bdi className="tabular-nums">{clock}</bdi></span>
              </span>
              <span aria-label={t("Score")} title={`${homeName} – ${awayName}`} dir={direction} className="inline-flex shrink-0 items-center gap-1 font-bold tabular-nums">
                <span data-team-side="home" dir="ltr">{homeScore ?? "—"}</span>
                <span aria-hidden="true">–</span>
                <span data-team-side="away" dir="ltr">{awayScore ?? "—"}</span>
              </span>
            </button>
          </li>;
        })}
      </ul>}
  </div>;
}
