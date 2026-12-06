import test from "node:test";
import assert from "node:assert/strict";
import { buildMomentumPoints } from "../src/utils/gameStats.js";
import { prepareMomentumChart } from "../src/utils/momentumChart.js";
import { englishTeamName, AFEKA_NAME_HE } from "../src/utils/teamNames.js";
import { findTeam } from "../src/utils/teamLogos.js";
import { translate } from "../src/preferences/translations.js";

test("chart collapses simultaneous scoring only for drawing and retains the exact event for tooltips", () => {
  const points = buildMomentumPoints([
    { type: "TWO_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "OPP_THREE_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "FT_MADE", period: 1, clock_sec_remaining: 400 },
  ]);
  const original = structuredClone(points);
  const chart = prepareMomentumChart(points);
  assert.deepEqual(chart.data.map(p => [p.gameSecond, p.scoreDiff]), [[0, 0], [100, -1], [200, 0], [2400, 0]]);
  assert.deepEqual(chart.data[1].recordedPoint, points[2]);
  assert.deepEqual(chart.data.at(-1).recordedPoint, points.at(-1));
  assert.equal(chart.data.at(-1).recordedPoint.clockSecRemaining, 400);
  assert.deepEqual(points, original);
  assert.equal(chart.hasScores, true);
});

test("chart includes non-scoring overtime periods and rounds symmetric lead limits", () => {
  const points = buildMomentumPoints(Array.from({ length: 4 }, (_, i) => ({ type: "THREE_MADE", period: 1, clock_sec_remaining: 500 - i })));
  const chart = prepareMomentumChart(points, "600", 4, 6);
  assert.equal(chart.duration, 3600);
  assert.equal(chart.periods, 6);
  assert.equal(chart.limit, 15);
  assert.equal(chart.data.at(-1).scoreDiff, 12);
  const overtime = prepareMomentumChart(buildMomentumPoints([{ type: "OPP_TWO_MADE", period: 5, clock_sec_remaining: 20 }]));
  assert.equal(overtime.periods, 5);
  assert.equal(overtime.duration, 3000);
  assert.equal(overtime.limit, 5);
  assert.equal(prepareMomentumChart(buildMomentumPoints([])).hasScores, false);
});

test("live momentum ends at the confirmed game clock and leaves future time unplotted", () => {
  const points = buildMomentumPoints([
    { type: "TWO_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "OPP_THREE_MADE", period: 2, clock_sec_remaining: 500 },
  ]);
  const game = { status: "LIVE", current_period: 2, clock_sec_remaining: 300, is_clock_running: false };
  const chart = prepareMomentumChart(points, 600, 4, 4, game);
  assert.equal(chart.duration, 2400);
  assert.deepEqual(chart.data.map(point => [point.gameSecond, point.scoreDiff]), [[0, 0], [100, 2], [700, -1], [900, -1]]);
  assert.equal(prepareMomentumChart(points, 600, 4, 4, { ...game, is_clock_running: true }).data.at(-1).gameSecond, 900);
  assert.equal(prepareMomentumChart(points, 600, 4, 4, { ...game, clock_sec_remaining: 240 }).data.at(-1).gameSecond, 960);
  assert.equal(prepareMomentumChart(points, 600, 4, 4, { ...game, status: "FINISHED" }).data.at(-1).gameSecond, 2400);
  const rewound = prepareMomentumChart(points, 600, 4, 4, { ...game, current_period: 1, clock_sec_remaining: 400 });
  assert.deepEqual(rewound.data.map(point => [point.gameSecond, point.scoreDiff]), [[0, 0], [100, 2], [200, 2]]);
});

test("live momentum follows period boundaries and scoreless overtime", () => {
  const points = buildMomentumPoints([{ type: "TWO_MADE", period: 1, clock_sec_remaining: 500 }]);
  for (const [period, remaining, end] of [[1, 0, 600], [2, 600, 600], [5, 300, 2700], [5, 0, 3000]]) {
    const chart = prepareMomentumChart(points, 600, 4, 4, { status: "LIVE", current_period: period, clock_sec_remaining: remaining });
    assert.equal(chart.data.at(-1).gameSecond, end);
    assert.equal(chart.periods, Math.max(4, period));
    assert.equal(chart.data.at(-1).scoreDiff, 2);
  }
});

test("old and new college aliases share canonical localized names and the same logo identity", () => {
  for (const alias of ["Afeka", "Afeka College", "אפקה", "מכללת אפקה", "Afeka – Tel Aviv Academic College of Engineering"]) {
    assert.equal(findTeam(alias).id, "afeka");
    assert.equal(englishTeamName(alias), "Afeka College");
  }
  assert.equal(translate("Afeka", "en"), "Afeka College");
  assert.equal(translate("Afeka", "he"), AFEKA_NAME_HE);
  assert.equal(translate("Afeka College", "he"), "מכללת אפקה");
});
