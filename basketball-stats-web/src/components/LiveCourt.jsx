import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import { usePreferences } from "../preferences/context";
import { buildCourtFrames } from "../utils/liveCourt";
import { advanceLiveFeed, updateLiveFeed } from "../utils/liveCourtFeed";
import { liveClock } from "../utils/liveClock";
import CourtScene from "./CourtScene";
import "./LiveCourt.css";

const subscribeVisibility = callback => { document.addEventListener("visibilitychange", callback); return () => document.removeEventListener("visibilitychange", callback); };
const subscribeMotion = callback => { const query = window.matchMedia?.("(prefers-reduced-motion: reduce)"); query?.addEventListener("change", callback); return () => query?.removeEventListener("change", callback); };
const EMPTY = [];
function feedReducer(state, action) {
  if (action.type === "tick") return advanceLiveFeed(state, action.now);
  return { ...updateLiveFeed(state, action.frames, action.now, action.reset || state?.reset || state?.visible !== action.visible), visible: action.visible, reset: action.reset };
}

export default function LiveCourt({ game, players = EMPTY, events, feedError = false }) {
  const { t, teamName, playerName } = usePreferences();
  const frames = useMemo(() => buildCourtFrames(events ?? [], players), [events, players]);
  const [feed, dispatch] = useReducer(feedReducer, null);
  const [now, setNow] = useState(Date.now);
  const [view, setView] = useState("overhead");
  const [angle, setAngle] = useState(-.18);
  const visible = useSyncExternalStore(subscribeVisibility, () => document.visibilityState !== "hidden", () => true);
  const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, () => false);
  const serverNow = game.server_now == null ? now : Number(game.server_now) + Math.max(0, now - Number(game.received_at || now));
  const clock = liveClock(game, serverNow);
  const interrupted = feedError || clock.interrupted;
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  // Recorder heartbeat health is separate from successful event delivery.
  useEffect(() => { dispatch({ type: "feed", frames, now: Date.now(), visible, reset: feedError || !visible || !Array.isArray(events) }); }, [frames, feedError, visible, events]);
  useEffect(() => {
    if (!feed?.active) return;
    const duration = feed.pending.length ? 1000 : 3000;
    const timer = setTimeout(() => dispatch({ type: "tick", now: Date.now() }), Math.max(0, feed.active.startedAt + duration - Date.now()));
    return () => clearTimeout(timer);
  }, [feed]);

  const complete = Array.isArray(events);
  const latest = frames.at(-1);
  const currentPeriod = Number(game.current_period || 1);
  const current = Number(latest?.event.period) === currentPeriod ? latest : null;
  const possession = complete && !feedError ? current?.possession : null;
  const shot = feed?.active && visible && !feedError && frames.some(frame => frame.key === feed.active.frame.key && JSON.stringify(frame.event) === JSON.stringify(feed.active.frame.event)) ? feed.active : null;
  const team = teamName("Afeka"), opponent = teamName(game.opponent_name);
  const owner = possession === "team" ? team : possession === "opponent" ? opponent : null;
  const period = currentPeriod > Number(game.quarters_count || 4) ? `OT${currentPeriod - Number(game.quarters_count || 4)}` : `Q${currentPeriod}`;
  return <section className="live-court rounded-[20px] bg-surface" aria-label={t("Live court")}>
    <header className="live-court-heading"><div><h2 className="text-xl font-bold">{t("Live court")}</h2><p className="text-sm text-muted" role="status">{t(interrupted ? "Live updates interrupted" : "LIVE")}</p></div>
      <div className="live-court-view-switch" role="group" aria-label={t("Court view")}>{[["overhead", "Top view"], ["perspective", "3D view"]].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{t(label)}</button>)}</div>
    </header>
    {!complete && <p className="p-4 text-muted">{t("Live visualization unavailable")}</p>}
    <div className="live-court-stage">
      <div className="live-court-match-hud" dir="ltr"><div className="live-court-foul-pill" aria-label={`${team}: ${current?.teamFouls ?? 0} ${t("Fouls")}`}>{complete ? current?.teamFouls ?? 0 : "–"} {t("Fouls")}</div><div className="live-court-time-pill"><span>{t(period)}</span><strong>{clock.text}</strong></div><div className="live-court-foul-pill" aria-label={`${opponent}: ${current?.opponentFouls ?? 0} ${t("Fouls")}`}>{complete ? current?.opponentFouls ?? 0 : "–"} {t("Fouls")}</div></div>
      <CourtScene shot={shot} possession={possession} angle={angle} overhead={view === "overhead"} team={team} opponent={opponent} reduced={reduced}/>
      <div className={`live-court-court-callout ${possession === "opponent" ? "live-court-callout-opponent" : ""} ${shot?.frame.position?.[0] > 14 ? "live-court-callout-left" : ""}`} aria-live="polite"><div><span className="live-court-callout-team">{owner || t("Possession unknown")}</span>{owner && <strong className="live-court-callout-action">{t("Possession")}</strong>}<span className="live-court-callout-player">{t("Inferred from recorded events")}</span></div></div>
      {shot && <div key={`${shot.frame.key}-${shot.startedAt}`} className={`live-shot-result ${shot.frame.made ? "shot-made" : "shot-missed"} ${shot.frame.position && !reduced ? "shot-flight" : ""}`} role="status"><strong>{shot.frame.made ? "✓ " : "× "}{t(shot.frame.made ? "MADE" : "MISSED")}</strong><span>{shot.frame.opponent ? opponent : team} · {playerName(shot.frame.name) || t(shot.frame.label)}</span></div>}
      <div className="live-court-scoreboard" dir="ltr"><span className="live-court-team-label">{team}</span><strong>{game.team_score ?? 0} <span>:</span> {game.opponent_score ?? 0}</strong><span className="live-court-opponent-label">{opponent}</span></div>
    </div>
    {view === "perspective" && <div className="live-court-camera p-4"><label>{t("Camera angle")}<input aria-label={t("Camera angle")} type="range" min="-.55" max=".55" step=".01" value={angle} onChange={event => setAngle(Number(event.target.value))}/></label></div>}
  </section>;
}
