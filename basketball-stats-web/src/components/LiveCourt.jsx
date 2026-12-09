import {
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from "react";
import { usePreferences } from "../preferences/context";
import { buildCourtFrames, shotRebound } from "../utils/liveCourt";
import {
  advanceLiveFeed,
  updateLiveFeed,
  SHOT_DISPLAY_MS,
  shotEvent,
  foulEvent,
} from "../utils/liveCourtFeed";
import { liveClock } from "../utils/liveClock";
import CourtScene from "./CourtScene";
import "./LiveCourt.css";

const subscribeVisibility = (callback) => {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
};
const subscribeMotion = (callback) => {
  const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  query?.addEventListener("change", callback);
  return () => query?.removeEventListener("change", callback);
};
const EMPTY = [];
function feedReducer(state, action) {
  if (action.type === "tick") return advanceLiveFeed(state, action.now);
  return {
    ...updateLiveFeed(
      state,
      action.frames,
      action.now,
      action.reset || state?.reset || state?.visible !== action.visible,
    ),
    visible: action.visible,
    reset: action.reset,
  };
}

export default function LiveCourt({
  game,
  players = EMPTY,
  events,
  feedError = false,
}) {
  const { t, teamName, playerName } = usePreferences();
  const frames = useMemo(
    () => buildCourtFrames(events ?? [], players),
    [events, players],
  );
  const [feed, dispatch] = useReducer(feedReducer, null);
  const [now, setNow] = useState(Date.now);
  const visible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => true,
  );
  const reduced = useSyncExternalStore(
    subscribeMotion,
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    () => false,
  );
  const serverNow =
    game.server_now == null
      ? now
      : Number(game.server_now) +
        Math.max(0, now - Number(game.received_at || now));
  const clock = liveClock(game, serverNow);
  const interrupted = feedError || clock.interrupted;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  // Recorder heartbeat health is separate from successful event delivery.
  useEffect(() => {
    dispatch({
      type: "feed",
      frames,
      now: Date.now(),
      visible,
      reset: feedError || !visible || !Array.isArray(events),
    });
  }, [frames, feedError, visible, events]);
  useEffect(() => {
    if (!feed?.active) return;
    const timer = setTimeout(
      () => dispatch({ type: "tick", now: Date.now() }),
      Math.max(0, feed.active.startedAt + SHOT_DISPLAY_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [feed]);

  const complete = Array.isArray(events);
  const latest = frames.at(-1);
  const currentPeriod = Number(game.current_period || 1);
  const current =
    Number(latest?.event.period) === currentPeriod ? latest : null;
  const possession = complete && !feedError ? current?.possession : null;
  const active =
    feed?.active &&
    visible &&
    !feedError &&
    (foulEvent(feed.active.frame) || feed.active.frame.made || shotRebound(frames, feed.active.frame)) &&
    frames.some(
      (frame) =>
        frame.key === feed.active.frame.key &&
        JSON.stringify(frame.event) === JSON.stringify(feed.active.frame.event),
    )
      ? feed.active
      : null;
  const shot = active && shotEvent(active.frame) ? active : null;
  const foul = active && foulEvent(active.frame) ? active : null;
  const team = teamName("Afeka"),
    opponent = teamName(game.opponent_name);
  const owner =
    possession === "team" ? team : possession === "opponent" ? opponent : null;
  const rebound = shotRebound(frames, shot?.frame);
  const shotPerson = shot?.frame.made
    ? playerName(shot.frame.name) || t("Not recorded")
    : rebound ? playerName(rebound.name) || (rebound.opponent ? opponent : team) : t("Not recorded");
  const shotPersonLabel = t(shot?.frame.made ? "Scorer" : "Rebound");
  const shotScore = `${game.team_score ?? 0} : ${game.opponent_score ?? 0}`;
  const period =
    currentPeriod > Number(game.quarters_count || 4)
      ? `OT${currentPeriod - Number(game.quarters_count || 4)}`
      : `Q${currentPeriod}`;
  return (
    <section
      className="live-court"
      aria-label={t("Live court")}
    >
      <span className="sr-only" role="status">
        {!complete ? t("Live visualization unavailable") : interrupted ? t("Live updates interrupted") : null}
      </span>
      <div className="live-court-stage">
        <div className="live-court-match-hud" dir="ltr">
          <div className="live-court-time-pill">
            <span>{t(period)}</span>
            <strong>{clock.text}</strong>
          </div>
        </div>
        <CourtScene
          shot={shot}
          possession={active ? null : possession}
          angle={-0.18}
          overhead
          reduced={reduced}
        />
        {!active && owner && (
          <div
            className={`live-court-court-callout ${possession === "opponent" ? "live-court-callout-opponent live-court-callout-left" : ""}`}
            aria-live="polite"
            dir="ltr"
          >
            <div dir="auto">
              <span className="live-court-callout-team">{owner}</span>
              <strong className="live-court-callout-action">
                {t("Possession")}
              </strong>
            </div>
          </div>
        )}
        {shot && (
          <div
            key={`${shot.frame.key}-${shot.startedAt}`}
            className={`live-shot-result ${shot.frame.opponent ? "live-shot-result-right" : ""} ${shot.frame.made ? "shot-made" : "shot-missed"} ${shot.frame.position && !reduced ? "shot-flight" : ""}`}
            role="status"
            title={playerName(shot.frame.name) || undefined}
            aria-label={`${shot.frame.opponent ? opponent : team}: ${t(shot.frame.label)} · ${shotScore} · ${shotPersonLabel}: ${shotPerson}`}
          >
            <span className="live-shot-team">
              {shot.frame.opponent ? opponent : team}
            </span>
            <strong className="live-shot-outcome">{t(shot.frame.label)}</strong>
            <span className="live-shot-person">{shotPersonLabel}: {shotPerson}</span>
            <strong className="live-shot-score" dir="ltr" aria-label={`${team} ${game.team_score ?? 0}, ${opponent} ${game.opponent_score ?? 0}`}>
              <span className={shot.frame.made && !shot.frame.opponent ? "live-shot-score-highlight" : undefined}>
                {game.team_score ?? 0}
              </span>
              {" : "}
              <span className={shot.frame.made && shot.frame.opponent ? "live-shot-score-highlight" : undefined}>
                {game.opponent_score ?? 0}
              </span>
            </strong>
          </div>
        )}
        {foul && (
          <div
            key={`${foul.frame.key}-${foul.startedAt}`}
            className={`live-shot-result live-foul-result ${foul.frame.opponent ? "live-shot-result-right" : ""}`}
            role="status"
          >
            <span className="live-shot-team">{foul.frame.opponent ? opponent : team}</span>
            <strong className="live-shot-outcome">{t(foul.frame.label)}</strong>
            {foul.frame.name && <span className="live-shot-person">{playerName(foul.frame.name)}</span>}
          </div>
        )}
      </div>
    </section>
  );
}
