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
  const next=frames([e(1,"TWO_MADE"),e(2,"THREE_MISS",{shot_x:2,shot_y:4}),e(3,"REB_OFF")]);
  state=updateLiveFeed(state,next,3000);assert.equal(state.active.frame.key,"2");
  const started=state.active.startedAt;state=updateLiveFeed(state,next,3500);assert.equal(state.active.startedAt,started);
  const corrected=frames([e(1,"TWO_MADE"),e(2,"THREE_MADE",{shot_x:2,shot_y:4}),e(3,"REB_OFF")]);
  assert.equal(updateLiveFeed(state,corrected,4000).active,null);
  assert.equal(updateLiveFeed(state,base,4000).active,null);
  assert.equal(updateLiveFeed(state,next,4000,true).active,null);
  assert.equal(updateLiveFeed(state,next,15000).active,null);
});
test("shot queue stays bounded and advances automatically without holding scores", () => {
  let state=updateLiveFeed(null,[],0);
  state=updateLiveFeed(state,frames(Array.from({length:8},(_,i)=>e(i+1,"TWO_MADE"))),3000);
  assert.equal(state.active.frame.key,"6");assert.equal(state.pending.length,2);
  assert.equal(advanceLiveFeed(state,8999).active.frame.key,"6");
  state=advanceLiveFeed(state,9000);assert.equal(state.active.frame.key,"7");
  state=advanceLiveFeed(state,15000);assert.equal(state.active.frame.key,"8");
  assert.equal(advanceLiveFeed(state,20999).active.frame.key,"8");
  assert.equal(advanceLiveFeed(state,21000).active,null);
});

test("incoming shots and repeated polls do not shorten the six-second shot display", () => {
  let state=updateLiveFeed(null,[],0);
  const first=frames([e(1,'TWO_MADE')]);
  state=updateLiveFeed(state,first,1000);
  const both=frames([e(1,'TWO_MADE'),e(2,'OPP_THREE_MADE')]);
  state=updateLiveFeed(state,both,2500);
  assert.equal(state.active.frame.key,'1');
  assert.equal(state.active.startedAt,1000);
  state=updateLiveFeed(state,both,6999);
  assert.equal(state.active.frame.key,'1');
  state=advanceLiveFeed(state,7000);
  assert.equal(state.active.frame.key,'2');
  assert.equal(state.active.startedAt,7000);
  assert.equal(advanceLiveFeed(state,12999).active.frame.key,'2');
  assert.equal(advanceLiveFeed(state,13000).active,null);
});

test("slow successful polls still animate newly received shots without replaying old ones", () => {
  const base=frames([e(1,"TWO_MADE")]);
  let state=updateLiveFeed(null,base,0);
  const next=frames([e(1,"TWO_MADE"),e(2,"THREE_MISS"),e(3,"REB_OFF")]);
  state=updateLiveFeed(state,next,15000);
  assert.equal(state.active.frame.key,"2");
  state=updateLiveFeed(state,next,15500);
  assert.equal(state.active.startedAt,15000);
  state=updateLiveFeed(state,frames([e(1,"TWO_MADE"),e(2,"THREE_MISS"),e(3,"REB_OFF"),e(4,"TWO_MADE")]),30000);
  assert.equal(state.active.frame.key,"4");
});

test("misses wait for their recorded rebound and then receive a full six-second display", () => {
  for(const type of ['TWO_MISS','OPP_THREE_MISS','FT_MISS']){
    const miss=e(1,type,{action_group_id:'shot'});
    let state=updateLiveFeed(null,[],0);
    state=updateLiveFeed(state,frames([miss]),1000);
    assert.equal(state.active,null);
    assert.equal(state.waiting[0].key,'1');
    state=updateLiveFeed(state,frames([miss]),20000);
    assert.equal(state.active,null,'waiting does not expire into an incomplete shot');
    const wrong=e(2,'OPP_REB_D',{action_group_id:'other'});
    state=updateLiveFeed(state,frames([miss,wrong]),21000);
    assert.equal(state.active,null,'unrelated rebounds do not release the miss');
    const rebound=e(3,'REB_DEF',{action_group_id:'shot'});
    state=updateLiveFeed(state,frames([miss,wrong,rebound]),22000);
    assert.equal(state.active.frame.key,'1');
    assert.equal(state.active.startedAt,22000);
    assert.equal(state.waiting.length,0);
    assert.equal(advanceLiveFeed(state,27999).active.frame.key,'1');
    state=advanceLiveFeed(state,28000);
    assert.equal(state.active,null);
    assert.equal(updateLiveFeed(state,frames([miss,wrong,rebound]),29000).active,null,'polls do not replay completed misses');
  }
});

test("waiting misses do not block makes or replay historical, deleted, corrected or reconnected shots", () => {
  const miss=e(1,'THREE_MISS',{action_group_id:'shot'}), rebound=e(3,'OPP_REB_D',{action_group_id:'shot'});
  let waiting=updateLiveFeed(updateLiveFeed(null,[],0),frames([miss]),1000);
  const made=updateLiveFeed(waiting,frames([miss,e(2,'TWO_MADE')]),2000);
  assert.equal(made.active.frame.key,'2','made shots appear immediately');
  for(const reset of [
    updateLiveFeed(null,frames([miss]),0),
    updateLiveFeed(waiting,frames([miss]),2000,true),
    updateLiveFeed(waiting,[],2000),
    updateLiveFeed(waiting,frames([{...miss,type:'TWO_MISS'}]),2000),
  ]){
    const current=reset.known.has('1')?frames([miss,rebound]):frames([rebound]);
    assert.equal(updateLiveFeed(reset,current,3000).active,null);
  }
  waiting=updateLiveFeed(waiting,frames([miss,rebound]),5000);
  assert.equal(updateLiveFeed(waiting,frames([miss]),5500).active,null,'removing the rebound cancels an incomplete card');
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

test("personal and technical fouls queue with shots, without replaying history or duplicate foul-drawn records", () => {
  for (const prefix of ['', 'OPP_']) for (const type of ['PF', 'TECH_PLAYER', 'TECH_BENCH', 'TECH_COACH']) {
    const foul = e(2, prefix + type);
    let state = updateLiveFeed(null, frames([e(1, 'PF')]), 0);
    assert.equal(state.active, null);
    const plays = frames([e(1, 'PF'), foul, e(3, 'PF_DRAWN')]);
    state = updateLiveFeed(state, plays, 1000);
    assert.equal(state.active.frame.key, '2');
    assert.equal(state.waiting.length, 0);
    assert.equal(state.pending.length, 0);
    state = updateLiveFeed(state, plays, 2000);
    assert.equal(state.active.startedAt, 1000);
    assert.equal(updateLiveFeed(state, frames([e(1, 'PF'), {...foul, is_deleted: true}]), 2500).active, null);
    assert.equal(updateLiveFeed(state, frames([e(1, 'PF'), {...foul, player_name: 'Corrected'}]), 2500).active, null);
    assert.equal(updateLiveFeed(state, plays, 2500, true).active, null);
    state = advanceLiveFeed(state, 7000);
    assert.equal(updateLiveFeed(state, plays, 8000).active, null);
  }
  const plays = frames([e(1, 'TWO_MADE'), e(2, 'OPP_PF'), e(3, 'FT_MADE')]);
  let state = updateLiveFeed(updateLiveFeed(null, [], 0), plays, 1000);
  assert.equal(state.active.frame.key, '1');
  assert.deepEqual(state.pending.map(frame => frame.key), ['2', '3']);
  state = advanceLiveFeed(state, 7000);
  assert.equal(state.active.frame.event.type, 'OPP_PF');
  state = advanceLiveFeed(state, 13000);
  assert.equal(state.active.frame.event.type, 'FT_MADE');
});
