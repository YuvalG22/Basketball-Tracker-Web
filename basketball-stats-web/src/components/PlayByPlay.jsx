import { usePreferences } from "../preferences/context";
import { useState } from "react";
import { filterPlays, periodLabel, scoreLabel, scoringAction, assistingPlayer } from "../utils/playByPlay";
export default function PlayByPlay({
  events,
  game,
  players = []
}) {
  const {
    t,
    teamName,
    playerName,
    language
  } = usePreferences();
  const [period, setPeriod] = useState("all");
  const regulation = Number(game.quarters_count) || 4;
  const periods = [...new Set([...Array.from({
    length: regulation
  }, (_, index) => index + 1), ...events.map(event => Number(event.period)).filter(value => value > 0)])].sort((a, b) => a - b);
  const visible = filterPlays(events, period);
  return <section className="play-by-play overflow-hidden rounded-[20px] bg-surface" aria-label={t("Play by Play")} style={{
    "--play-home": game.is_home_game ? "var(--momentum-team)" : "var(--momentum-opponent)",
    "--play-away": game.is_home_game ? "var(--momentum-opponent)" : "var(--momentum-team)"
  }}>
      <header className="border-b border-line p-4">
        <h2 className="text-xl font-bold">{t("Play by Play")}</h2>
        <p className="mt-1 text-xs text-muted">{t("Home team on the right, away team on the left")}</p>
        <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={t("Filter by period")}>
          {["all", ...periods].map(value => <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)} className={`min-h-11 border-b-2 px-3 text-sm font-semibold ${period === value ? "border-accent text-accent" : "border-transparent text-muted"}`}>
              {value === "all" ? t("All periods") : t(periodLabel(value, regulation))}
            </button>)}
        </div>
      </header>
      <div className="play-list" role="region" aria-label={t("Recorded plays")} tabIndex={0}>
        {visible.length === 0 ? <p className="p-4 text-sm text-muted">{t("No scoring events recorded for this period.")}</p> : <table className="play-table" dir="rtl">
            <caption className="sr-only">{t("Recorded plays, home team on the right and away team on the left")}</caption>
            <colgroup><col /><col className="play-score-column" /><col /></colgroup>
            <thead><tr>
              <th scope="col" className="play-home-heading">{teamName(game.is_home_game ? "Afeka" : game.opponent_name)}</th>
              <th scope="col" className="play-score" aria-label={t("Score / Time")} />
              <th scope="col" className="play-away-heading">{teamName(game.is_home_game ? game.opponent_name : "Afeka")}</th>
            </tr></thead>
            <tbody>
              {visible.map((event, index) => {
            const label = periodLabel(Number(event.period), regulation);
            const opponent = event.type.startsWith("OPP_");
            const homeSide = opponent ? !game.is_home_game : game.is_home_game;
            const scores = scoreLabel(event, game.is_home_game).split(" \u2013 ");
            const scoringColor = opponent ? "play-score-opponent" : "play-score-afeka";
            const seconds = Math.max(0, Number(event.clock_sec_remaining) || 0);
            const assistName = playerName(assistingPlayer(event, players));
            const points = event.type.endsWith("THREE_MADE") ? 3 : event.type.endsWith("TWO_MADE") ? 2 : 1;
            const action = <>
                  <span className="play-scorer-line">
                    <span className="play-scorer" dir={language === "he" ? "rtl" : "ltr"}>{playerName(event.player_name) ?? teamName(opponent ? game.opponent_name : "Afeka")}</span>
                    <span className={`play-points ${opponent ? "play-points-opponent" : ""}`} dir="ltr" aria-label={t(scoringAction(event.type))}>+{points}</span>
                  </span>
                  <span className="play-assist">{assistName ? <>{t("Assist:")}{" "}<span className="font-medium">{assistName}</span></> : "\u00a0"}</span>
                </>;
            return <tr key={event.id ?? index} data-team-side={homeSide ? "home" : "away"}>
                    <td className={`play-home ${homeSide ? "play-active" : ""}`} dir={language === "he" ? "rtl" : "ltr"}>{homeSide ? action : null}</td>
                    <td className="play-score">
                      <span dir="rtl" className="inline-flex items-center gap-1" aria-label={t("Score")}>{scores.length === 2 ? <><span dir="ltr" className={homeSide ? scoringColor : undefined}>{scores[0]}</span>{" \u2013 "}<span dir="ltr" className={!homeSide ? scoringColor : undefined}>{scores[1]}</span></> : scores[0]}</span>
                      <span className="play-clock">{t(label)} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
                    </td>
                    <td className={`play-away ${!homeSide ? "play-active" : ""}`} dir={language === "he" ? "rtl" : "ltr"}>{!homeSide ? action : null}</td>
                  </tr>;
          })}
            </tbody>
          </table>}
      </div>
    </section>;
}
