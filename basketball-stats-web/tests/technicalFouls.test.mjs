import test from "node:test";
import assert from "node:assert/strict";
import { teamStatsFromEvents } from "../src/utils/teamStats.js";

test("only player technicals contribute to team foul totals", () => {
  const types = ["PF", "TECH_PLAYER", "TECH_BENCH", "TECH_COACH",
    "OPP_PF", "OPP_TECH_PLAYER", "OPP_TECH_BENCH", "OPP_TECH_COACH"];
  const stats = teamStatsFromEvents({}, types.map(type => ({ type })));
  assert.equal(stats.afeka.fouls, 2);
  assert.equal(stats.opponent.fouls, 2);
  assert.equal(stats.afeka.fouls_drawn, 0);
});
