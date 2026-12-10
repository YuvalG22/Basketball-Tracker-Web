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
  readyCourtEvent,
  sequencedFreeThrow,
} from "../utils/liveCourtFeed";
import { pendingLiveFoul } from "../utils/liveFoul";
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
      action.reset || action.hold || state?.reset || state?.visible !== action.visible,
    ),
    visible: action.visible,
    reset: action.reset,
  };
}

function CourtScore({ game, team, opponent, highlight }) {
  return (
    <strong className="live-shot-score" dir="ltr" aria-label={`${team} ${game.team_score ?? 0}, ${opponent} ${game.opponent_score ?? 0}`}>
      <span className={highlight === "team" ? "live-shot-score-highlight" : undefined}>
        {game.team_score ?? 0}
      </span>
      {" : "}
      <span className={highlight === "opponent" ? "live-shot-score-highlight" : undefined}>
        {game.opponent_score ?? 0}
      </span>
    </strong>
  );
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
  const liveFoul = useMemo(() => pendingLiveFoul(game, frames), [game, frames]);
  const hasFoulState = Object.hasOwn(game, "live_foul");
  const feedFrames = useMemo(() => hasFoulState ? frames.filter(frame =>
    !foulEvent(frame) && !(sequencedFreeThrow(frame) && frame.event.free_throw_number < frame.event.free_throw_total)
  ) : frames, [frames, hasFoulState]);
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
      frames: feedFrames,
      now: Date.now(),
      visible,
      reset: feedError || !visible || !Array.isArray(events),
      hold: !!liveFoul,
    });
  }, [feedFrames, feedError, visible, events, liveFoul]);
  useEffect(() => {
    if (!feed?.active) return;
    const timer = setTimeout(
      () => dispatch({ type: "tick", now: Date.now() }),
      Math.max(0, feed.active.startedAt + SHOT_DISPLAY_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [feed]);

  const complete = Array.isArray(events);
  const currentPeriod = Number(game.current_period || 1);
  const possession = ["team", "opponent"].includes(game.possession) ? game.possession : null;
  const active =
    feed?.active &&
    visible &&
    !feedError &&
    !liveFoul &&
    (!hasFoulState || !foulEvent(feed.active.frame)) &&
    readyCourtEvent(frames, feed.active.frame) &&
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
  const foulCalloutTeam = liveFoul?.phase === "waiting"
    ? (liveFoul.team === "team" ? "opponent" : "team")
    : liveFoul?.team;
  const freeThrowResults = liveFoul?.results ?? EMPTY;
  const lastFreeThrow = freeThrowResults.at(-1);
  const owner =
    possession === "team" ? team : possession === "opponent" ? opponent : null;
  const rebound = shotRebound(frames, shot?.frame);
  const freeThrowShooter = shot && sequencedFreeThrow(shot.frame) && !shotRebound(frames, shot.frame);
  const shotPerson = shot?.frame.made || freeThrowShooter
    ? playerName(shot.frame.name) || t("Not recorded")
    : rebound ? playerName(rebound.name) || (rebound.opponent ? opponent : team) : t("Not recorded");
  const shotPersonLabel = t(freeThrowShooter ? "Shooter" : shot?.frame.made ? "Scorer" : "Rebound");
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
          possession={active || liveFoul ? null : possession}
          angle={-0.18}
          overhead
          reduced={reduced}
        />
        {!active && !liveFoul && owner && (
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
        {liveFoul && (
          <div
            className={`live-shot-result live-free-throw-sequence ${foulCalloutTeam === "opponent" ? "live-shot-result-right" : ""}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="live-shot-team">{foulCalloutTeam === "opponent" ? opponent : team}</span>
            <strong className="live-shot-outcome">{t(liveFoul.phase === "waiting" ? "Foul" : "Free throws")}</strong>
            <span className="live-free-throw-shooter">
              {liveFoul.phase === "shooter" ? t("Waiting for shooter") : liveFoul.shooterName ? `${t("Shooter")}: ${playerName(liveFoul.shooterName)}` : null}
            </span>
            <strong className="live-free-throw-attempt">
              {liveFoul.phase === "waiting" ? t("Waiting for free throws") : `${t("Free throw")} ${liveFoul.attempt} ${t("of")} ${liveFoul.total}`}
            </strong>
            {freeThrowResults.length > 0 && (
              <>
                <div className="live-free-throw-results">
                  {freeThrowResults.map(result => (
                    <div key={result.key} className={`live-free-throw-result ${result.made ? "shot-made" : "shot-missed"}`}>
                      <span aria-hidden="true">{result.made ? "✓" : "✕"}</span>
                      <span>{t("Free throw")} {result.event.free_throw_number} {t("of")} {result.event.free_throw_total}</span>
                      <strong>{t(result.made ? "MADE" : "MISSED")}</strong>
                    </div>
                  ))}
                </div>
                <CourtScore game={game} team={team} opponent={opponent} highlight={lastFreeThrow.made ? liveFoul.team : null} />
              </>
            )}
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
            {sequencedFreeThrow(shot.frame) && (
              <span className="live-free-throw-attempt">{t("Free throw")} {shot.frame.event.free_throw_number} {t("of")} {shot.frame.event.free_throw_total}</span>
            )}
            <span className="live-shot-person">{shotPersonLabel}: {shotPerson}</span>
            <CourtScore game={game} team={team} opponent={opponent} highlight={shot.frame.made ? (shot.frame.opponent ? "opponent" : "team") : null} />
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
