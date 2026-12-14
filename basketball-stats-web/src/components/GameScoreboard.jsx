import { useEffect, useState } from "react";
import { LiveClock } from "./LiveGames";
import TeamLogo from "./TeamLogo";
import { usePreferences } from "../preferences/context";

export function StickyGameHeader({ scoreboardRef, ...props }) {
  const [visible, setVisible] = useState(false);
  const { t } = usePreferences();

  useEffect(() => {
    const scoreboard = scoreboardRef.current;
    if (!scoreboard || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(scoreboard);
    return () => observer.disconnect();
  }, [scoreboardRef]);

  return <div className="sticky top-0 z-40 h-0">
    {visible && <div role="region" aria-label={t("Score")} className="rounded-b-2xl border border-t-0 border-line bg-surface px-3 pb-1 pt-[calc(0.25rem+env(safe-area-inset-top))] shadow-lg">
      <GameScoreboard {...props} compact />
    </div>}
  </div>;
}

export default function GameScoreboard({ game, homeTeamName, awayTeamName, homeScore, awayScore, events = [], compact = false }) {
  const { t, teamName } = usePreferences();
  const live = game.status === "LIVE";
  const periodFouls = events.filter(event => !event.is_deleted && Number(event.period) === Number(game.current_period));
  const teamFouls = periodFouls.filter(event => ["PF", "TECH_PLAYER"].includes(event.type)).length;
  const opponentFouls = periodFouls.filter(event => ["OPP_PF", "OPP_TECH_PLAYER"].includes(event.type)).length;
  const score = <div dir="ltr" className={`whitespace-nowrap font-black tracking-tight tabular-nums ${compact ? "text-2xl leading-8 sm:text-3xl sm:leading-9" : "text-4xl sm:text-5xl"} ${live ? "text-[#E23A3A]" : "text-ink"}`}>
    {awayScore} - {homeScore}
  </div>;
  const team = (name, fouls) => <div className={`flex min-w-0 items-center justify-self-center ${compact ? "max-w-full gap-1" : "flex-col"}`}>
    <TeamLogo name={name} className={compact ? "h-6 w-6" : "h-14 w-14 sm:h-20 sm:w-20"} unframed={compact} />
    <div title={compact ? teamName(name) : undefined} className={`max-w-full text-center font-black text-ink ${compact ? "min-w-0 truncate text-xs sm:text-sm" : "mt-3 break-words text-sm sm:text-lg"}`}>
      {teamName(name)}
    </div>
    {live && !compact && <div role="img" aria-label={`${teamName(name)}: ${t("Team fouls")}: ${fouls}`} title={`${t("Team fouls")}: ${fouls}`} className="mt-2 flex gap-1.5">
      {Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" className={`h-2.5 w-2.5 rounded-full border ${index < fouls ? "border-danger bg-danger" : "border-muted/40 bg-muted/15"}`} />)}
    </div>}
  </div>;

  return <div dir="ltr" className={`mx-auto grid w-full max-w-xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center ${compact ? "gap-2 sm:gap-3" : "gap-3 sm:gap-4"}`}>
    {team(awayTeamName, game.is_home_game ? opponentFouls : teamFouls)}
    <div className={`text-center ${live ? "self-stretch" : ""}`}>
      {live ? <LiveClock game={game} compact={compact}>{score}</LiveClock> : <>{score}<div className={`${compact ? "text-xs leading-4" : "mt-2 text-sm"} font-bold text-muted`}>{t("FINAL")}</div></>}
    </div>
    {team(homeTeamName, game.is_home_game ? teamFouls : opponentFouls)}
  </div>;
}
