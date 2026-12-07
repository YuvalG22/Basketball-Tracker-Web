export const shotEvent = frame => /^(OPP_)?(TWO|THREE|FT)_(MADE|MISS)$/.test(frame.event.type);
const signature = frame => JSON.stringify(frame.event);

export function updateLiveFeed(previous, frames, now, synchronize = false) {
  const known = new Map(frames.map(frame => [frame.key, signature(frame)]));
  if (!previous || synchronize) return { known, receivedAt: now, active: null, pending: [] };
  previous = advanceLiveFeed(previous, now);
  const valid = frame => known.get(frame.key) === previous.known.get(frame.key);
  let active = previous.active && valid(previous.active.frame) ? { ...previous.active, frame: frames.find(frame => frame.key === previous.active.frame.key) } : null;
  const incoming = frames.filter(frame => !previous.known.has(frame.key) && shotEvent(frame));
  let pending = [...previous.pending.filter(valid), ...incoming].slice(-3);
  if (incoming.length && active && now - active.startedAt >= 1000) active = null;
  if (!active && pending.length) active = { frame: pending[0], startedAt: now }, pending = pending.slice(1);
  return { known, receivedAt: now, active, pending };
}

export function advanceLiveFeed(state, now) {
  if (!state?.active) return state;
  const age = now - state.active.startedAt;
  if (age >= 1000 && state.pending.length) return { ...state, active: { frame: state.pending[0], startedAt: now }, pending: state.pending.slice(1) };
  if (age >= 3000) return { ...state, active: null };
  return state;
}
