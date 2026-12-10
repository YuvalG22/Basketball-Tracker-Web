import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { buildCourtFrames } from "../src/utils/liveCourt.js";
import { updateLiveFeed } from "../src/utils/liveCourtFeed.js";

test("live details fetch fresh complete events from older servers even when all statistics metadata exists", async () => {
  const vite = await createServer({server:{middlewareMode:true,hmr:false},appType:"custom"});
  try {
    const {apiClient} = await vite.ssrLoadModule("/src/api/apiClient.js");
    const {getGameDetails} = await vite.ssrLoadModule("/src/api/gamesApi.js");
    const game={id:"live",status:"LIVE",has_events:true,team_score:0,opponent_score:0};
    let log=[{id:"r",game_remote_id:"live",type:"REB_DEF",period:1,clock_sec_remaining:580}];
    let feedRequests=0,fail=false,native=false;
    apiClient.defaults.adapter=async config=>{
      let data;
      if(config.url==="/events"){
        feedRequests++;
        if(fail)throw new Error("Offline");
        data=[...log,{id:"other",game_remote_id:"other",type:"TOV"},{id:"deleted",game_remote_id:"live",type:"OPP_STL",is_deleted:true}];
      } else data={game:{...game},teamStats:{},shots:[],events:[],...(native?{liveEvents:log}:{})};
      return {data,status:200,statusText:"OK",headers:{},config};
    };
    const first=await getGameDetails("live");
    assert.equal(first.liveEvents.length,1);
    let frames=buildCourtFrames(first.liveEvents);
    assert.equal(Object.hasOwn(frames.at(-1),"possession"),false);
    let feed=updateLiveFeed(null,frames,0);
    log=[...log,{id:"t",game_remote_id:"live",type:"TOV",period:1,clock_sec_remaining:570}];
    const turnover=await getGameDetails("live");
    frames=buildCourtFrames(turnover.liveEvents);
    assert.equal(Object.hasOwn(frames.at(-1),"possession"),false);
    feed=updateLiveFeed(feed,frames,3000);
    log=[...log,{id:"s",game_remote_id:"live",type:"OPP_THREE_MADE",period:1,clock_sec_remaining:560,shot_x:3,shot_y:7}];
    const shot=await getGameDetails("live");
    frames=buildCourtFrames(shot.liveEvents);
    feed=updateLiveFeed(feed,frames,6000);
    assert.equal(feed.active.frame.key,"s");
    assert.deepEqual(feed.active.frame.position,[21,3]);
    assert.equal(Object.hasOwn(frames.at(-1),"possession"),false);
    assert.equal(feedRequests,3,"each poll fetches fresh events, without a 30-second cache");
    fail=true;
    const offline=await getGameDetails("live");
    assert.equal(offline.liveFeedError,true);
    assert.equal(offline.liveEvents,undefined,"failure is not an empty, successful log");
    fail=false;
    assert.equal((await getGameDetails("live")).liveFeedError,false);
    const requests=feedRequests;
    native=true;
    assert.equal((await getGameDetails("live")).liveEvents.length,3);
    assert.equal(feedRequests,requests,"modern responses avoid redundant fallback requests");
  } finally { await vite.close(); }
});

test("legacy API availability uses real events, shares the fallback feed, and never mistakes lookup failure for no stats", async () => {
  const vite = await createServer({server:{middlewareMode:true},appType:"custom"});
  try {
    const {apiClient} = await vite.ssrLoadModule("/src/api/apiClient.js");
    const {getGames,getScheduleGames,getGameDetails} = await vite.ssrLoadModule("/src/api/gamesApi.js");
    const {canOpenSummary} = await vite.ssrLoadModule("/src/components/GameSummaryLink.jsx");
    const games=[{id:"recorded",status:"FINISHED",team_score:2,opponent_score:0},{id:"empty",status:"FINISHED"},{id:"subs",status:"FINISHED"}];
    const events=[{game_remote_id:"recorded",type:"TWO_MADE",shot_x:7,shot_y:4},{game_remote_id:"recorded",type:"TWO_MISS"},{game_remote_id:"empty",type:"TWO_MADE",is_deleted:true},{game_remote_id:"subs",type:"SUB_IN"}];
    let fail=true, feedRequests=0;
    apiClient.defaults.adapter = async config => {
      let data;
      if(config.url==="/events") { feedRequests++; if(fail) throw new Error("Offline"); data=events; }
      else if(config.url==="/games") data=games;
      else data={game:games.find(game=>config.url.endsWith(game.id)),events:[],players:[],lineupEvents:[]};
      return {data,status:200,statusText:"OK",headers:{},config};
    };
    const unknown=await getGames();
    assert.equal(unknown[0].has_events,undefined);
    assert.equal(canOpenSummary(unknown[0]),true);
    fail=false;
    const recorded=await getGames();
    assert.deepEqual(recorded.map(game=>game.has_events),[true,false,true]);
    assert.equal(canOpenSummary(recorded[0]),true);
    assert.equal(canOpenSummary(recorded[1]),false);
    assert.equal(canOpenSummary(recorded[2]),true);
    await getScheduleGames();
    const details=await getGameDetails("recorded");
    assert.equal(details.game.has_events,true);
    assert.equal(details.shots.length,1);
    assert.equal(details.shots[0].shot_x,7);
    assert.equal(details.teamStats.afeka.two.attempts,2);
    assert.equal((await getGameDetails("empty")).game.has_events,false);
    assert.equal(feedRequests,2,"one failed request followed by one shared successful fallback");
    apiClient.defaults.adapter=async config=>({data:[{...games[0],has_events:false}],status:200,statusText:"OK",headers:{},config});
    assert.equal((await getGames())[0].has_events,false,"explicit server metadata remains authoritative");
    assert.equal(canOpenSummary({status:"LIVE",has_events:true}),true);
  } finally { await vite.close(); }
});
