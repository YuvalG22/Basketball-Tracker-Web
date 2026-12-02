import test from "node:test";
import assert from "node:assert/strict";

import { buildTeamStats, teamStatsFromEvents } from "../src/utils/teamStats.js";
test("opponent assists count separately from our assists", () => {
  const stats = buildTeamStats({}, [{ type: "AST", count: "2" }, { type: "OPP_AST", count: "3" }]);
  assert.equal(stats.afeka.assists, 2);
  assert.equal(stats.opponent.assists, 3);
});

test("event fallback excludes deleted opponent assists and preserves scores", () => {
  const stats = teamStatsFromEvents({ team_score: 2, opponent_score: 3 }, [
    { type: "TWO_MADE" }, { type: "AST" },
    { type: "OPP_THREE_MADE" }, { type: "OPP_AST" },
    { type: "OPP_AST", is_deleted: true },
  ]);
  assert.equal(stats.afeka.assists, 1);
  assert.equal(stats.opponent.assists, 1);
  assert.equal(stats.afeka.points, 2);
  assert.equal(stats.opponent.points, 3);
});
