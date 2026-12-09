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
    {visible && <div role="region" aria-label={t("Score")} className="rounded-b-2xl border border-t-0 border-line bg-surface px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-lg">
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
  const score = <div dir="ltr" className={`whitespace-nowrap font-black tracking-tight tabular-nums ${compact ? "text-2xl sm:text-3xl" : "text-4xl sm:text-5xl"} ${live ? "text-[#E23A3A]" : "text-ink"}`}>
    {awayScore} - {homeScore}
  </div>;
  const team = (name, fouls) => <div className="flex min-w-0 flex-col items-center justify-self-center">
    <TeamLogo name={name} className={compact ? "h-8 w-8 sm:h-10 sm:w-10" : "h-14 w-14 sm:h-20 sm:w-20"} />
    <div className={`max-w-full break-words text-center font-black text-ink ${compact ? "mt-1 text-xs sm:text-sm" : "mt-3 text-sm sm:text-lg"}`}>
      {teamName(name)}
    </div>
    {live && <div role="img" aria-label={`${teamName(name)}: ${t("Team fouls")}: ${fouls}`} title={`${t("Team fouls")}: ${fouls}`} className={`mt-2 flex ${compact ? "gap-1" : "gap-1.5"}`}>
      {Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" className={`rounded-full border ${compact ? "h-2 w-2" : "h-2.5 w-2.5"} ${index < fouls ? "border-danger bg-danger" : "border-muted/40 bg-muted/15"}`} />)}
    </div>}
  </div>;

  return <div dir="ltr" className={`mx-auto grid w-full max-w-xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center ${compact ? "gap-2 sm:gap-3" : "gap-3 sm:gap-4"}`}>
    {team(awayTeamName, game.is_home_game ? opponentFouls : teamFouls)}
    <div className={`text-center ${live ? "self-stretch" : ""}`}>
      {live ? <LiveClock game={game} compact={compact}>{score}</LiveClock> : <>{score}<div className={`${compact ? "mt-1 text-xs" : "mt-2 text-sm"} font-bold text-muted`}>{t("FINAL")}</div></>}
    </div>
    {team(homeTeamName, game.is_home_game ? teamFouls : opponentFouls)}
  </div>;
}
