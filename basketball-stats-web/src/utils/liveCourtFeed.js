import { shotRebound } from "./liveCourt.js";

export const shotEvent = frame => /^(OPP_)?(TWO|THREE|FT)_(MADE|MISS)$/.test(frame.event.type);
export const foulEvent = frame => /^(OPP_)?(PF|TECH_PLAYER|TECH_BENCH|TECH_COACH)$/.test(frame.event.type);
export const SHOT_DISPLAY_MS = 6000;
const signature = frame => JSON.stringify(frame.event);

export function updateLiveFeed(previous, frames, now, synchronize = false) {
  const known = new Map(frames.map(frame => [frame.key, signature(frame)]));
  if (!previous || synchronize) return { known, receivedAt: now, active: null, pending: [], waiting: [] };
  previous = advanceLiveFeed(previous, now);
  const valid = frame => known.get(frame.key) === previous.known.get(frame.key);
  const ready = frame => foulEvent(frame) || frame.made || !!shotRebound(frames, frame);
  let active = previous.active && valid(previous.active.frame) && ready(previous.active.frame) ? { ...previous.active, frame: frames.find(frame => frame.key === previous.active.frame.key) } : null;
  const incoming = frames.filter(frame => !previous.known.has(frame.key) && (shotEvent(frame) || foulEvent(frame)));
  const candidates = [...(previous.waiting ?? []).filter(valid), ...incoming];
  const waiting = candidates.filter(frame => !ready(frame)).slice(-3);
  let pending = [...previous.pending.filter(frame => valid(frame) && ready(frame)), ...candidates.filter(ready)].slice(-3);
  if (!active && pending.length) active = { frame: pending[0], startedAt: now }, pending = pending.slice(1);
  return { known, receivedAt: now, active, pending, waiting };
}

export function advanceLiveFeed(state, now) {
  if (!state?.active) return state;
  const age = now - state.active.startedAt;
  if (age >= SHOT_DISPLAY_MS && state.pending.length) return { ...state, active: { frame: state.pending[0], startedAt: now }, pending: state.pending.slice(1) };
  if (age >= SHOT_DISPLAY_MS) return { ...state, active: null };
  return state;
}
