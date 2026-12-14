import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useMatch } from "react-router-dom";
import { apiClient } from "../api/apiClient";
import { usePreferences } from "../preferences/context";
import { liveClock } from "../utils/liveClock";
import LiveIndicator from "./LiveIndicator";
import TeamLogo from "./TeamLogo";

function useLiveGames() {
  return useQuery({
    queryKey: ["live-games"],
    queryFn: async () => {
      const response = await apiClient.get("/games/live");
      return response.data.map((game) => ({
        ...game,
        received_at: Date.now(),
      }));
    },
    refetchInterval: 3000,
    staleTime: 2000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    retry: 1,
  });
}

export function LiveClock({ game, children, compact = false, inline = false }) {
  const { t } = usePreferences();
  const [localNow, tick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // This timer checks feed health only; game time changes with confirmed snapshots.
  const now =
    Number(game.server_now || localNow) +
    Math.max(0, localNow - Number(game.received_at || localNow));
  const clock = liveClock(game, now);
  const period = Number(game.current_period || 1) > Number(game.quarters_count || 4)
    ? `OT${game.current_period - Number(game.quarters_count || 4)}`
    : `Q${game.current_period || 1}`;
  if (inline) {
    return (
      <span dir="ltr" className="live-clock whitespace-nowrap text-sm font-semibold tabular-nums text-[#E23A3A]">
        <span className="live-clock-time">{clock.text}</span>{" "}{period}
      </span>
    );
  }
  if (compact && children) {
    return <div className="live-clock flex flex-col items-center font-semibold">
      {children}
      <div dir="ltr" className="flex items-center gap-1.5 text-xs leading-4 text-muted">
        <span className="live-clock-time tabular-nums text-[#E23A3A]">{clock.text}</span>
        <span>{t(period)}</span>
      </div>
    </div>;
  }
  return (
    <div
      className={`live-clock font-semibold ${children ? `grid h-full grid-rows-[1fr_auto_1fr] justify-items-center ${compact ? "min-h-24 gap-1" : "min-h-36 gap-2 sm:min-h-40"}` : "mt-2 flex flex-col items-center gap-1"}`}
    >
      <span
        dir="ltr"
        className={`live-clock-time font-black tabular-nums text-[#E23A3A] ${children ? `self-end ${compact ? "text-sm sm:text-base" : "text-xl sm:text-2xl"}` : "text-3xl sm:text-4xl"}`}
      >
        {clock.text}
      </span>
      {children}
      <div className={`flex flex-col items-center self-start ${compact ? "gap-0" : "gap-1"}`}>
        <span dir="ltr" className={`${compact ? "text-[10px]" : "text-sm"} text-muted`}>
          {t(period)}
        </span>
        {!clock.interrupted && <span className={`${compact ? "text-[10px]" : "text-xs"} text-muted`}>
          {t(game.is_clock_running ? "Running" : "Paused")}
        </span>}
      </div>
    </div>
  );
}

export default function LiveGames() {
  const { data = [] } = useLiveGames();
  const { pathname } = useLocation();
  const currentGame = useMatch("/games/:gameId");
  const { t, teamName } = usePreferences();
  const visibleGames = data.filter(
    (game) => String(game.id) !== currentGame?.params.gameId,
  );
  if (!visibleGames.length) return null;
  const prominent = pathname === "/";
  return (
    <aside className="mb-5 space-y-2" aria-label={t("Live games")}>
      {visibleGames.map((game) => {
        const homeName = game.is_home_game ? "Afeka" : game.opponent_name;
        const awayName = game.is_home_game ? game.opponent_name : "Afeka";
        const homeScore = game.is_home_game
          ? game.team_score
          : game.opponent_score;
        const awayScore = game.is_home_game
          ? game.opponent_score
          : game.team_score;
        return (
          <Link
            key={game.id}
            to={`/games/${game.id}`}
            className={`live-game-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-danger bg-surface ${prominent ? "p-5 text-xl" : "px-4 py-3 text-sm"}`}
          >
            <span className="live-game-card-teams flex min-w-0 flex-1 items-center gap-3">
              <span className="flex shrink-0 flex-col items-center gap-1.5">
                <span className="sm:hidden">
                  <LiveClock game={game} inline />
                </span>
                <span className="live-game-card-badge rounded-lg bg-raised px-2 py-1 text-xs font-bold">
                  <LiveIndicator label={t("LIVE")} showLabel />
                </span>
              </span>
              <span
                dir="ltr"
                className="live-game-card-score grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-base font-bold sm:text-2xl"
              >
                <span className="live-game-card-away flex min-w-0 items-center gap-2 sm:block sm:text-center">
                  <span aria-hidden="true" className="inline-flex shrink-0 sm:hidden">
                    <TeamLogo name={awayName} className="h-7 w-7" unframed />
                  </span>
                  <bdi data-team-side="away" className="min-w-0 break-words">
                    {teamName(awayName)}
                  </bdi>
                </span>
                <span
                  dir="ltr"
                  className="live-game-card-points whitespace-nowrap text-3xl font-black tabular-nums text-[#E23A3A] sm:text-4xl"
                >
                  <span data-team-side="away">{awayScore}</span>
                  <span className="hidden sm:inline"> – </span>
                  <span data-team-side="home">{homeScore}</span>
                </span>
                <span className="live-game-card-home flex min-w-0 items-center gap-2 sm:block sm:text-center">
                  <span aria-hidden="true" className="inline-flex shrink-0 sm:hidden">
                    <TeamLogo name={homeName} className="h-7 w-7" unframed />
                  </span>
                  <bdi data-team-side="home" className="min-w-0 break-words">
                    {teamName(homeName)}
                  </bdi>
                </span>
              </span>
            </span>
            <LiveClock game={game} />
          </Link>
        );
      })}
    </aside>
  );
}
