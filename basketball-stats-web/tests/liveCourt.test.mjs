import test from "node:test";
import assert from "node:assert/strict";
import { buildCourtFrames, courtShotPosition, courtEventLabel, projectCourtPoint, shotArc, shotFloorPath, shotRebound } from "../src/utils/liveCourt.js";

const event = (id, type, remaining, extra = {}) => ({ id, type, period: 1, clock_sec_remaining: remaining, ...extra });

test("court retains all actions in clock order, excludes deletions and counts linked scoring once", () => {
  const frames = buildCourtFrames([
    event("assist", "AST", 500, { created_at: 12, action_group_id: "shot" }),
    event("shot", "THREE_MADE", 500, { created_at: 11, action_group_id: "shot", team_score_at_event: 99 }),
    event("steal", "OPP_STL", 550, { created_at: 6, action_group_id: "turnover" }),
    event("turnover", "TOV", 550, { created_at: 5, action_group_id: "turnover" }),
    event("miss", "OPP_TWO_MISS", 560), event("rebound", "REB_DEF", 559),
    event("deleted", "TWO_MADE", 590, { is_deleted: true }),
    event("pending-delete", "TWO_MADE", 590, { sync_status: "PENDING_DELETE" }),
    event("shot", "THREE_MADE", 500),
    event("overtime", "OPP_FT_MADE", 30, { period: 5 }),
  ]);
  assert.deepEqual(frames.map(frame => frame.key), ["miss", "rebound", "turnover", "steal", "shot", "assist", "overtime"]);
  assert.deepEqual(frames.map(frame => [frame.teamScore, frame.opponentScore]), [[0,0],[0,0],[0,0],[0,0],[3,0],[3,0],[3,1]]);
  assert.equal(frames[3].label, "Steal");
});

test("same-clock recording order preserves bigint source IDs and ISO timestamps", () => {
  const frames = buildCourtFrames([
    event("second", "TWO_MADE", 500, { created_at: "2026-01-01T00:00:00Z", local_id: "9007199254740993" }),
    event("first", "OPP_THREE_MADE", 500, { created_at: "2026-01-01T00:00:00Z", local_id: "9007199254740992" }),
  ]);
  assert.deepEqual(frames.map(frame => frame.key), ["first", "second"]);
  assert.equal(frames[0].opponentScore, 3);
  assert.equal(frames[0].teamScore, 0);
});

test("only valid recorded field-goal locations appear and match the Android full court", () => {
  assert.deepEqual(courtShotPosition({ type: "TWO_MADE", shot_x: 7.5, shot_y: 1.575 }), [1.575, 7.5]);
  assert.deepEqual(courtShotPosition({ type: "OPP_THREE_MISS", shot_x: "3", shot_y: "7" }), [21, 3]);
  for (const shot of [
    { type: "TWO_MADE", shot_x: null, shot_y: 4 },
    { type: "TWO_MADE", shot_x: 16, shot_y: 4 },
    { type: "TWO_MADE", shot_x: 4, shot_y: Infinity },
    { type: "REB_OFF", shot_x: 4, shot_y: 4 },
    { type: "FT_MADE", shot_x: 4, shot_y: 4 },
  ]) assert.equal(courtShotPosition(shot), null);
});

test("lineup follows recorded substitutions without assigning player positions", () => {
  const frames = buildCourtFrames([
    event("enter", "SUB_IN", 600, { player_remote_id: "p1" }),
    event("foul", "PF", 550, { player_remote_id: "p1" }),
    event("exit", "SUB_OUT", 500, { player_remote_id: "p1" }),
  ], [{ player_id: "p1", player_name: "Player One", player_number: 7 }]);
  assert.deepEqual(frames[0].onCourt, [{ name: "Player One", number: 7 }]);
  assert.equal(frames[1].name, "Player One");
  assert.equal(frames[1].position, null);
  assert.deepEqual(frames[2].onCourt, []);
  assert.equal(courtEventLabel("OPP_REB_D"), "Defensive rebound");
  assert.equal(courtEventLabel("FUTURE_EVENT"), "FUTURE EVENT");
});

test("perspective camera projects court boundaries and elevated baskets to finite coordinates", () => {
  for (const angle of [-0.55, 0, 0.55]) for (const top of [false, true]) {
    for (const point of [[0,0], [28,0], [28,15], [0,15], [1.575,7.5,3.05]]) {
      const projected = projectCourtPoint(point, angle, top);
      assert.ok(projected.every(Number.isFinite));
      assert.ok(projected[0] > 0 && projected[0] < 960);
      assert.ok(projected[1] > 0 && projected[1] < 520);
    }
  }
  assert.ok(projectCourtPoint([1.575,7.5,3.05])[1] < projectCourtPoint([1.575,7.5,0])[1]);
});

test("court foul badges count recorded personal and player technical fouls in the current period", () => {
  const frames = buildCourtFrames([
    event("foul", "PF", 580), event("drawn", "PF_DRAWN", 579),
    event("opp-foul", "OPP_PF", 570), event("technical", "TECH_PLAYER", 560),
    event("bench", "TECH_BENCH", 550), event("coach", "OPP_TECH_COACH", 540),
    event("new-period", "PERIOD_START", 600, { period: 2 }),
    event("opp-technical", "OPP_TECH_PLAYER", 580, { period: 2 }),
    event("removed", "PF", 570, { period: 2, is_deleted: true }),
  ]);
  assert.deepEqual([frames[5].teamFouls, frames[5].opponentFouls], [2, 1]);
  assert.deepEqual([frames[6].teamFouls, frames[6].opponentFouls], [0, 0]);
  assert.deepEqual([frames[7].teamFouls, frames[7].opponentFouls], [0, 1]);
});

test("shot shadows stay on the floor beneath both teams' arcs in either view", () => {
  for (const opponent of [false, true]) for (const overhead of [false, true]) for (const angle of [-.55, 0, .55]) {
    const frame = { position: opponent ? [20, 4] : [8, 11], opponent };
    const parse = path => path.split(" ").map(point => point.slice(1).split(",").map(Number));
    const arc = parse(shotArc(frame, angle, overhead));
    const shadow = parse(shotFloorPath(frame, angle, overhead));
    assert.equal(shadow.length, arc.length);
    assert.deepEqual(shadow[0], projectCourtPoint(frame.position, angle, overhead));
    assert.deepEqual(shadow.at(-1), projectCourtPoint([opponent ? 26.425 : 1.575, 7.5], angle, overhead));
    shadow.forEach(([x, y], i) => {
      assert.equal(x, arc[i][0]);
      assert.ok(y >= arc[i][1], 'the shadow stays below the elevated ball');
    });
  }
  assert.equal(shotFloorPath({}, 0, true), null);
});

test("missed shots show their linked rebound and resolve the recorded player's name", () => {
  const frames = buildCourtFrames([
    event('miss','OPP_THREE_MISS',550,{action_group_id:'shot-a'}),
    event('unrelated','OPP_REB_D',549,{action_group_id:'other'}),
    event('block','BLK',548,{action_group_id:'shot-a'}),
    event('rebound','REB_DEF',547,{action_group_id:'shot-a',player_remote_id:'p1'}),
    event('other-period','OPP_REB_O',546,{period:2,action_group_id:'shot-a'}),
  ],[{player_id:'p1',player_name:'Rebound Player'}]);
  assert.equal(shotRebound(frames,frames[0]).key,'rebound');
  assert.equal(shotRebound(frames,frames[0]).name,'Rebound Player');
  assert.equal(shotRebound(frames,frames[0]).opponent,false);
  assert.equal(shotRebound(frames,{...frames[0],event:{...frames[0].event,action_group_id:'missing'}}),null,'unrelated rebounds are not substituted for a missing linked rebound');
  assert.equal(shotRebound(frames,{...frames[0],event:{...frames[0].event,type:'OPP_THREE_MADE'}}),null);
});

test("legacy rebound matching stops at another play or period and excludes deletions", () => {
  for(const type of ['TWO_MISS','THREE_MISS','OPP_TWO_MISS','OPP_THREE_MISS','FT_MISS']) {
    const frames=buildCourtFrames([event('miss',type,550),event('block','BLK',549),event('rebound','OPP_REB_O',548)]);
    assert.equal(shotRebound(frames,frames[0]).key,'rebound');
  }
  for(const barrier of ['TWO_MADE','THREE_MISS','FT_MISS','TOV','STL','PF','PERIOD_END']) {
    const frames=buildCourtFrames([event('miss','TWO_MISS',550),event('barrier',barrier,549),event('rebound','REB_OFF',548)]);
    assert.equal(shotRebound(frames,frames[0]),null,barrier);
  }
  const frames=buildCourtFrames([event('miss','TWO_MISS',550),event('deleted','REB_OFF',549,{is_deleted:true}),event('next-period','REB_OFF',548,{period:2})]);
  assert.equal(shotRebound(frames,frames[0]),null);
  assert.equal(shotRebound(frames),null);
});

