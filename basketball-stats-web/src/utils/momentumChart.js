// Keep the event ledger intact; only the drawing collapses simultaneous scores.
export function prepareMomentumChart(points, periodLength = 600, regulationPeriods = 4, recordedPeriods = 0, game = null) {
  const length = Number(periodLength) || 600;
  const live = game?.status === "LIVE";
  const currentPeriod = Math.max(1, Number(game?.current_period) || 1);
  const periods = Math.max(Number(regulationPeriods) || 4, Number(recordedPeriods) || 0,
    live ? currentPeriod : 0, ...points.map(point => point.period));
  const duration = periods * length;
  const endSecond = live
    ? (currentPeriod - 1) * length + length - Math.max(0, Math.min(length, Number(game.clock_sec_remaining) || 0))
    : duration;
  const visiblePoints = live ? points.filter(point => point.gameSecond <= endSecond) : points;
  const byTime = new Map();
  for (const point of visiblePoints) byTime.set(point.gameSecond, { ...point, recordedPoint: point });
  const data = [...byTime.values()].sort((a, b) => a.gameSecond - b.gameSecond);
  const last = data.at(-1);
  if (last && last.gameSecond < endSecond) data.push({ ...last, gameSecond: endSecond });
  const limit = Math.max(5, Math.ceil(Math.max(0, ...visiblePoints.map(point => Math.abs(point.scoreDiff))) / 5) * 5);
  return { data, duration, periods, limit, length, hasScores: visiblePoints.length > 1 };
}
