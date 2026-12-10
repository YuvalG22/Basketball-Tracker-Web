// The recorder decides whether free throws are awarded. Events can only advance
// an already announced sequence while its next heartbeat is in flight.
export function pendingLiveFoul(game, frames) {
  const state = game.live_foul;
  if (!state || typeof state.foulKey !== "string" || game.status === "FINISHED" || state.period !== Number(game.current_period || 1) ||
      !["team", "opponent"].includes(state.team) || !["waiting", "shooter", "attempt"].includes(state.phase)) return null;
  if (state.phase === "waiting") return state;
  if (!Number.isInteger(state.attempt) || !Number.isInteger(state.total) ||
      state.total < 1 || state.total > 3 || state.attempt < 1 || state.attempt > state.total) return null;
  const foulIndex = frames.findIndex(frame => frame.event.sync_key === state.foulKey);
  if (foulIndex < 0) return state;
  let attempt = state.attempt;
  const results = new Map();
  for (const frame of frames.slice(foulIndex + 1)) {
    if (Number(frame.event.period) !== state.period ||
        /^(OPP_)?(PF|TECH_PLAYER|TECH_BENCH|TECH_COACH|TWO_(MADE|MISS)|THREE_(MADE|MISS))$/.test(frame.event.type)) break;
    if (frame.opponent !== (state.team === "opponent") || !/^(OPP_)?FT_(MADE|MISS)$/.test(frame.event.type) ||
        frame.event.free_throw_total !== state.total) continue;
    const recorded = frame.event.free_throw_number;
    if (!Number.isInteger(recorded) || recorded < 1 || recorded > state.total) continue;
    results.set(recorded, frame);
    if (recorded >= attempt) attempt = recorded + 1;
  }
  return attempt > state.total ? null : { ...state, attempt,
    results: [...results.values()].sort((a, b) => a.event.free_throw_number - b.event.free_throw_number) };
}
