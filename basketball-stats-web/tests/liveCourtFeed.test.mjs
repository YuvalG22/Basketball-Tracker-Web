import test from "node:test";
import assert from "node:assert/strict";
import { buildCourtFrames, shotArc, projectCourtPoint } from "../src/utils/liveCourt.js";
import { updateLiveFeed, advanceLiveFeed } from "../src/utils/liveCourtFeed.js";
const e = (id, type, extra = {}) => ({ id, type, period: 1, clock_sec_remaining: 600 - id, ...extra });
const frames = events => buildCourtFrames(events);
test("possession follows either team's recorded events and resets on ambiguous plays", () => {
  for (const [type, expected] of [["REB_DEF","team"],["OPP_REB_O","opponent"],["STL","team"],["OPP_STL","opponent"],["TOV","opponent"],["OPP_TOV","team"],["TWO_MADE","opponent"],["OPP_THREE_MADE","team"],["THREE_MISS",null],["BLK",null],["PF",null],["FT_MADE",null],["OPP_FT_MISS",null],["TECH_BENCH",null],["PERIOD_END",null]]) {
    assert.equal(frames([e(1,"REB_DEF"),e(2,type)]).at(-1).possession,expected,type);
  }
  assert.deepEqual(frames([e(1,"TOV"),e(2,"OPP_STL"),e(3,"AST"),e(4,"SUB_IN")]).map(f=>f.possession),["opponent","opponent","opponent","opponent"]);
  assert.equal(frames([e(1,"REB_DEF"),e(2,"SUB_IN",{period:2})]).at(-1).possession,null);
});
test("initial and repeated polls do not animate history; corrections and deletion cancel shots", () => {
  const base=frames([e(1,"TWO_MADE")]);let state=updateLiveFeed(null,base,0);
  assert.equal(state.active,null);
  const next=frames([e(1,"TWO_MADE"),e(2,"THREE_MISS",{shot_x:2,shot_y:4})]);
  state=updateLiveFeed(state,next,3000);assert.equal(state.active.frame.key,"2");
  const started=state.active.startedAt;state=updateLiveFeed(state,next,3500);assert.equal(state.active.startedAt,started);
  const corrected=frames([e(1,"TWO_MADE"),e(2,"THREE_MADE",{shot_x:2,shot_y:4})]);
  assert.equal(updateLiveFeed(state,corrected,4000).active,null);
  assert.equal(updateLiveFeed(state,base,4000).active,null);
  assert.equal(updateLiveFeed(state,next,4000,true).active,null);
  assert.equal(updateLiveFeed(state,next,15000).active,null);
});
test("shot queue stays bounded and advances automatically without holding scores", () => {
  let state=updateLiveFeed(null,[],0);
  state=updateLiveFeed(state,frames(Array.from({length:8},(_,i)=>e(i+1,"TWO_MADE"))),3000);
  assert.equal(state.active.frame.key,"6");assert.equal(state.pending.length,2);
  state=advanceLiveFeed(state,4000);assert.equal(state.active.frame.key,"7");
  state=advanceLiveFeed(state,5000);assert.equal(state.active.frame.key,"8");
  assert.equal(advanceLiveFeed(state,7999).active.frame.key,"8");
  assert.equal(advanceLiveFeed(state,8000).active,null);
});

test("slow successful polls still animate newly received shots without replaying old ones", () => {
  const base=frames([e(1,"TWO_MADE")]);
  let state=updateLiveFeed(null,base,0);
  const next=frames([e(1,"TWO_MADE"),e(2,"THREE_MISS")]);
  state=updateLiveFeed(state,next,15000);
  assert.equal(state.active.frame.key,"2");
  state=updateLiveFeed(state,next,15500);
  assert.equal(state.active.startedAt,15000);
  state=updateLiveFeed(state,frames([e(1,"TWO_MADE"),e(2,"THREE_MISS"),e(3,"TWO_MADE")]),30000);
  assert.equal(state.active.frame.key,"3");
});
test("shot arcs connect recorded coordinates to the correct projected rim", () => {
  for(const opponent of [false,true])for(const overhead of [false,true]){
    const frame=frames([e(1,opponent?'OPP_TWO_MADE':'TWO_MISS',{shot_x:3,shot_y:6})])[0];
    const arc=shotArc(frame,0,overhead);
    assert.ok(arc.startsWith('M'+projectCourtPoint(frame.position,0,overhead).join(',')));
    assert.ok(arc.endsWith('L'+projectCourtPoint([opponent?26.425:1.575,7.5,overhead?0:3.05],0,overhead).join(',')));
  }
  assert.equal(shotArc(frames([e(1,'FT_MADE')])[0],0,true),null);
});
