import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { pendingLiveFoul } from "../src/utils/liveFoul.js";
import { buildCourtFrames } from "../src/utils/liveCourt.js";
import { updateLiveFeed } from "../src/utils/liveCourtFeed.js";

const foul = {id:"foul",sync_key:"foul-key",type:"OPP_PF",period:1,clock_sec_remaining:500,created_at:1};
const sequence = {phase:"attempt",team:"team",period:1,foulKey:"foul-key",attempt:1,total:2,shooterName:"Player One"};
const shot = (number,total,type="FT_MISS",extra={}) => ({id:`ft-${number}`,type,period:1,clock_sec_remaining:500,
  created_at:number+1,free_throw_number:number,free_throw_total:total,player_name:"Player One",...extra});

test("recorded attempts advance announced sequences during heartbeat delay, without inventing awards", () => {
  for (const total of [1,2,3]) for (const team of ["team","opponent"]) {
    const state={...sequence,team,total};
    const game={status:"LIVE",current_period:1,live_foul:state};
    const events=[{...foul,type:team==="team"?"OPP_PF":"PF"}];
    assert.equal(pendingLiveFoul(game,buildCourtFrames(events)).attempt,1);
    for (let number=1;number<=total;number++) {
      events.push(shot(number,total,team==="team"?"FT_MISS":"OPP_FT_MADE"));
      assert.equal(pendingLiveFoul(game,buildCourtFrames(events))?.attempt ?? null,number===total?null:number+1);
    }
  }
  assert.equal(pendingLiveFoul({current_period:1,live_foul:null},buildCourtFrames([foul])),null);
  assert.equal(pendingLiveFoul({current_period:2,live_foul:sequence},[]),null);
  assert.equal(pendingLiveFoul({status:"FINISHED",live_foul:sequence},[]),null);
  assert.equal(pendingLiveFoul({live_foul:sequence},buildCourtFrames([foul,shot(1,2,"OPP_FT_MADE")])).attempt,1,'opponent attempts cannot advance our sequence');
  assert.equal(pendingLiveFoul({live_foul:sequence},buildCourtFrames([foul,shot(1,3)])).attempt,1,'unrelated totals cannot advance a sequence');
});

test("sequenced free throw misses are released immediately without a rebound", () => {
  for (const type of ["FT_MISS","OPP_FT_MISS"]) for (const number of [1,2]) {
    const state=updateLiveFeed(updateLiveFeed(null,[],0),buildCourtFrames([shot(number,2,type)]),1000);
    assert.equal(state.active.frame.event.type,type);
    assert.equal(state.waiting.length,0);
  }
});

test("court holds tablet attempts through time, polls and remounts, and clears on no FTs or cancellation",async(context)=>{
  const dom=new JSDOM('<div id="root"></div>',{url:"http://localhost",pretendToBeVisual:true});
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:"custom"});
  const root=createRoot(document.getElementById("root"));
  try {
    const {default:LiveCourt}=await vite.ssrLoadModule("/src/components/LiveCourt.jsx");
    const {PreferencesContext}=await vite.ssrLoadModule("/src/preferences/context.js");
    context.mock.timers.enable({apis:["Date","setTimeout","setInterval"],now:Date.now()});
    const game={id:"live",status:"LIVE",possession:"team",current_period:1,clock_sec_remaining:500,
      opponent_name:"Visitors",team_score:0,opponent_score:0};
    const render=async(events,live_foul,language="en",key="court",scores={})=>act(async()=>root.render(
      React.createElement(PreferencesContext.Provider,{value:{language}},React.createElement(LiveCourt,{key,game:{...game,live_foul,...scores},events:[...events]}))));
    const card=()=>document.querySelector(".live-free-throw-sequence");
    await render([],null);
    assert.ok(document.querySelector(".possession-highlight"));
    const waiting={...sequence,phase:"waiting",attempt:null,total:null,shooterName:null};
    await render([foul],waiting);
    assert.match(card().textContent,/FoulWaiting for free throws/);
    assert.equal(card().querySelector(".live-shot-team").textContent,"Visitors","the foul names the fouling team before the free throw award");
    assert.equal(document.querySelector(".possession-highlight, .live-court-court-callout, .live-foul-result"),null);
    await act(async()=>context.mock.timers.tick(30000));
    assert.ok(card(),"foul setup does not expire into possession");
    await render([foul],null);
    assert.ok(card() === null);
    assert.ok(document.querySelector(".live-court-court-callout"),"no FTs immediately restores possession");
    for (const total of [1,2,3]) {
      const state={...sequence,total};
      const events=[foul];
      await render(events,{...state,phase:"shooter",shooterName:null});
      assert.match(card().textContent,/Waiting for shooter/);
      await render(events,state);
      assert.match(card().textContent,new RegExp(`Afeka CollegeFree throwsShooter: Player OneFree throw 1 of ${total}`));
      for (let attempt=1;attempt<=total;attempt++) {
        const progress={...state,attempt};
        await render(events,progress);
        await act(async()=>context.mock.timers.tick(60000));
        await render(events,progress);
        assert.match(card().textContent,new RegExp(`Free throw ${attempt} of ${total}`),"attempt never advances on a timer");
        await render(events,progress,"en",`reload-${total}-${attempt}`);
        assert.match(card().textContent,new RegExp(`Free throw ${attempt} of ${total}`),"reload restores the pending attempt");
        events.push(shot(attempt,total,attempt===total?"FT_MADE":"FT_MISS"));
        await render(events,progress,"en",`reload-${total}-${attempt}`);
        if (attempt<total) assert.match(card().textContent,new RegExp(`Free throw ${attempt+1} of ${total}`),"recorded miss advances immediately without rebound");
        else assert.ok(card() === null,"recording the final result ends the sequence");
      }
      await render(events,null);
      await act(async()=>context.mock.timers.tick(6000));
      assert.ok(document.querySelector(".live-court-court-callout"));
    }
    await render([foul],sequence);
    await render([foul],null);
    assert.ok(document.querySelector(".live-court-court-callout"),"cancel clears the sequence immediately");
    await render([{...foul,type:"PF"}],{...sequence,team:"opponent",shooterName:null});
    assert.match(card().textContent,/VisitorsFree throwsFree throw 1 of 2/);
    assert.ok(card().classList.contains("live-shot-result-right"));
    assert.doesNotMatch(card().textContent,/Player One/);
    await render([foul],sequence,"he");
    assert.match(card().textContent,/מתוך/);
    assert.match(card().textContent,/זורק/);
    await render([foul,shot(2,2)],null);
    assert.equal(document.querySelector(".live-shot-outcome").textContent,"Free throw missed","a final FT miss appears before its rebound");

    for (const team of ["team","opponent"]) {
      const prefix=team==="team"?"":"OPP_";
      const source={...foul,type:team==="team"?"OPP_PF":"PF"};
      const state={...sequence,team,total:3};
      const scores={team_score:10,opponent_score:20};
      await render([source],state,"en","results",scores);
      assert.equal(document.querySelectorAll(".live-free-throw-result").length,0,"unrecorded attempts have no outcome");
      assert.ok(!card().querySelector(".live-shot-score"));
      const made=shot(1,3,`${prefix}FT_MADE`);
      scores[team==="team"?"team_score":"opponent_score"]++;
      const expectedScore=team==="team"?"11 : 20":"10 : 21";
      await render([source,made],{...state,attempt:2},"en","results",scores);
      assert.match(card().querySelector(".live-free-throw-result.shot-made").textContent,/✓Free throw 1 of 3MADE/);
      assert.equal(card().querySelector(".live-shot-score").textContent,expectedScore,"a made FT shows the server's updated score");
      const highlighted=card().querySelector(".live-shot-score-highlight");
      assert.equal(highlighted.textContent,team==="team"?"11":"21","only the scoring side is highlighted");
      await act(async()=>context.mock.timers.tick(30000));
      await render([source,made],{...state,attempt:2},"en","results",scores);
      assert.equal(card().querySelectorAll(".live-free-throw-result").length,1,"polls do not duplicate recorded results");
      assert.equal(card().querySelector(".live-shot-score").textContent,expectedScore,"the result and score remain while waiting for the next attempt");
      const missed=shot(2,3,`${prefix}FT_MISS`);
      await render([source,made,missed],{...state,attempt:3},"en","results",scores);
      assert.match(card().querySelector(".live-free-throw-result.shot-missed").textContent,/✕Free throw 2 of 3MISSED/);
      assert.equal(card().querySelectorAll(".live-free-throw-result").length,2);
      assert.equal(card().querySelector(".live-shot-score").textContent,expectedScore,"a miss leaves the score unchanged");
      assert.ok(!card().querySelector(".live-shot-score-highlight"),"a miss does not highlight a scoring side");
      await render([source,made,missed],{...state,attempt:3},"en","results-reloaded",scores);
      assert.equal(card().querySelectorAll(".live-free-throw-result").length,2,"reload preserves both outcomes");
      await render([source,{...made,type:`${prefix}FT_MISS`},missed],{...state,attempt:3},"en","results-reloaded",{team_score:10,opponent_score:20});
      assert.equal(card().querySelectorAll(".live-free-throw-result.shot-made").length,0,"corrected attempts update the displayed outcome");
      assert.equal(card().querySelector(".live-shot-score").textContent,"10 : 20");
      await render([source,made],{...state,attempt:3},"en","results-reloaded",scores);
      assert.equal(card().querySelectorAll(".live-free-throw-result").length,1,"deleted attempts leave the result list");
      await render([source,made,missed],{...state,attempt:3},"he","results-reloaded",scores);
      assert.match(card().querySelector(".live-free-throw-result.shot-made").textContent,/נקלע/);
      assert.match(card().querySelector(".live-free-throw-result.shot-missed").textContent,/הוחטא/);
      scores[team==="team"?"team_score":"opponent_score"]++;
      await render([source,made,missed,shot(3,3,`${prefix}FT_MADE`)],null,"en","results-reloaded",scores);
      assert.ok(!card());
      assert.equal(document.querySelector(".live-shot-outcome").textContent,"Free throw made");
      assert.equal(document.querySelector(".live-free-throw-attempt").textContent,"Free throw 3 of 3");
      assert.equal(document.querySelector(".live-shot-score").textContent,team==="team"?"12 : 20":"10 : 22","the final make also shows the updated score");
      await render([source],null,"en","results-reloaded",scores);
      assert.equal(document.querySelectorAll(".live-free-throw-result").length,0,"clearing a sequence removes its outcomes");
    }
  } finally {
    await act(async()=>root.unmount());context.mock.timers.reset();await vite.close();dom.window.close();
  }
});
