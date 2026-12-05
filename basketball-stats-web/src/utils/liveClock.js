export function liveClock(game, now = Date.now()) {
  const age = Math.max(0, now - Number(game.last_recorder_contact_at || 0));
  const interrupted = game.status === 'LIVE' && age >= 15000;
  // Display the last confirmed game time, rather than estimating a countdown.
  const seconds = Math.max(0, Number(game.clock_sec_remaining)) || 0;
  return { interrupted, seconds, text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` };
}
