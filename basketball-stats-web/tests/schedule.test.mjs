import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createServer } from "vite";
import { availableSeasons, seasonGames, scheduledGameTime } from "../src/utils/schedule.js";
import { completedGames } from "../src/utils/gameStats.js";
let vite;
before(async () => { vite = await createServer({server:{middlewareMode:true}, appType:"custom"}); });
after(async () => { await vite?.close(); });
const fixture = {id:"fixture", status:"SCHEDULED", season:"26/27", opponent_name:"Future opponent", round_number:1, is_home_game:true, game_date_epoch:Date.parse("2026-11-26T00:00:00+02:00")};
const legacy = {...fixture, id:"legacy", status:"FINISHED",has_events:true, season:undefined, opponent_name:"Legacy opponent", team_score:12, opponent_score:10};
const live = {...fixture, id:"live", status:"LIVE", opponent_name:"Live opponent", team_score:3, opponent_score:5, is_home_game:false};
const games = [fixture,legacy,live];
async function render(url, data=games, language="en", page="GamesPage") {
  const {default:Page} = await vite.ssrLoadModule(`/src/pages/${page}.jsx`);
  const { PreferencesContext } = await vite.ssrLoadModule("/src/preferences/context.js");
  const client = new QueryClient(); client.setQueryData(["schedule-games"], data);
  try { return renderToStaticMarkup(React.createElement(QueryClientProvider,{client},React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(PreferencesContext.Provider,{value:{language,theme:"light"}},React.createElement(Page))))); }
  finally { client.clear(); }
}

test("postponed fixtures stay visible without scores, kickoff or summary and are skipped as next game", async () => {
  const postponed = {...fixture, status:"POSTPONED", game_date_epoch:Date.parse("2026-12-24T21:00:00+02:00")};
  const next = {...fixture, id:"next", game_date_epoch:Date.parse("2027-02-26T10:45:00+02:00")};
  const rows = [postponed, next, {...legacy, season:"26/27"}];
  assert.deepEqual(seasonGames(rows,"26/27").map(g=>g.id), ["next","fixture","legacy"]);
  assert.equal(seasonGames(rows,"26/27").find(g=>g.status==="SCHEDULED").id,"next");
  const home = await render("/", [postponed, {...next,opponent_name:"Shenkar"}], "en", "HomePage");
  assert.match(home, /Shenkar/);
  assert.doesNotMatch(home, /Future opponent/);
  assert.equal(scheduledGameTime(postponed), null);
  assert.deepEqual(completedGames(rows).map(g=>g.id), ["legacy"]);
  const html = await render("/games", [postponed]);
  assert.match(html, /Postponed/); assert.match(html, /Original date/);
  assert.doesNotMatch(html, /href="\/games\/fixture"|21:00|>0<|aria-label="(?:Win|Loss|Draw)"/);
  const hebrew = await render("/games", [postponed], "he");
  assert.match(hebrew, /נדחה/); assert.match(hebrew, /תאריך מקורי/);
  const restored = {...postponed, status:"SCHEDULED", game_date_epoch:next.game_date_epoch-1000};
  assert.equal(seasonGames([next,restored],"26/27").find(g=>g.status==="SCHEDULED").id,"fixture");
});
test("seasons include current and legacy; filtering excludes deleted games and orders by date", () => {
  assert.deepEqual(availableSeasons(games), ["26/27","25/26"]);
  assert.deepEqual(seasonGames(games,"25/26").map(g=>g.id), ["legacy"]);
  assert.equal(seasonGames([...games,{...fixture,is_deleted:true}],"all").length,3);
  assert.deepEqual(seasonGames([fixture,{...live,game_date_epoch:fixture.game_date_epoch+1}],"26/27").map(g=>g.id),["fixture","live"]);
  assert.deepEqual(completedGames(games).map(g=>g.id),["legacy"]);
});
test("current season links live games while scheduled games have no result links or win badges", async () => {
  const html = await render("/games");
  assert.match(html, /href="\/games\/live"/);
  assert.match(html, /Scheduled/); assert.match(html, /Live opponent/); assert.match(html, /26[/.]11[/.]2026/);
  assert.match(html, /—/); assert.doesNotMatch(html, /Legacy opponent|href="\/games\/fixture"|aria-label="(?:Win|Loss|Draw)"/);
  assert.match(html, /value="26\/27" selected/);
});
test("URL selector restores legacy and all seasons; finished games keep summary links", async () => {
  const legacyHtml = await render("/games?season=25%2F26");
  assert.match(legacyHtml,/Legacy opponent/); assert.match(legacyHtml,/href="\/games\/legacy"/);
  assert.doesNotMatch(legacyHtml,/Future opponent/);
  const all = await render("/games?season=all");
  for (const text of ["Legacy opponent","Future opponent","Live opponent"]) assert.ok(all.includes(text));
  assert.match(await render("/games",[legacy]), /No games in this season/);
});
test("Games tab fetches all statuses independently of the completed game feed", async () => {
  const {apiClient} = await vite.ssrLoadModule("/src/api/apiClient.js");
  const {getScheduleGames} = await vite.ssrLoadModule("/src/api/gamesApi.js");
  const original = apiClient.defaults.adapter;
  apiClient.defaults.adapter = async config => {
    assert.equal(config.params?.status,undefined);
    return {data:[...games,{...fixture,is_deleted:true}],status:200,statusText:"OK",headers:{},config};
  };
  try { assert.equal((await getScheduleGames()).length,3); }
  finally { apiClient.defaults.adapter = original; }
});

test("scheduled fixtures appear first in ascending date and round order, completed results stay newest first", () => {
  const next = {...fixture,id:"next",round_number:2,game_date_epoch:fixture.game_date_epoch+86400000};
  const laterRound = {...fixture,id:"later-round",round_number:3};
  const recentResult = {...legacy,id:"recent-result",season:"26/27",game_date_epoch:fixture.game_date_epoch+1};
  assert.deepEqual(seasonGames([next,recentResult,laterRound,fixture,{...legacy,season:"26/27"}],"26/27").map(g=>g.id),
    ["fixture","later-round","next","recent-result","legacy"]);
});

test("already imported Hebrew opponents display in English on the English Games page", async () => {
  const html = await render("/games", [{...fixture,opponent_name:"המרכז האקדמי לוינסקי וינגייט"}]);
  assert.match(html, /Levinsky-Wingate Academic Center/);
  assert.doesNotMatch(html, /[\u0590-\u05ff]/);
});

test("eventless results remain visible without summary links", async () => {
  const html = await render("/games?season=all", [{...legacy,has_events:false}]);
  assert.match(html,/Legacy opponent/); assert.match(html,/No stats available/);
  assert.doesNotMatch(html,/href="\/games\/legacy"/);
});

test("updated fixtures show published Jerusalem start times and hide unknown midnight placeholders", async () => {
  const updated = { ...fixture, game_date_epoch: Date.parse('2026-11-27T10:45:00+02:00') };
  const evening = { ...fixture, id:'evening', round_number:2, game_date_epoch: Date.parse('2026-12-03T21:00:00+02:00') };
  assert.equal(scheduledGameTime(updated), '10:45');
  assert.equal(scheduledGameTime(evening), '21:00');
  assert.equal(scheduledGameTime(fixture), null);
  assert.equal(scheduledGameTime({ ...updated, status:'FINISHED' }), null);
  assert.equal(scheduledGameTime({ ...updated, game_date_epoch:'invalid' }), null);
  const html = await render('/games', [updated, evening, {...fixture,id:'unknown'}]);
  assert.match(html, /27[/.]11[/.]2026/);
  assert.match(html, /dateTime="10:45"/i);
  assert.match(html, /dateTime="21:00"/i);
  assert.doesNotMatch(html, /00:00/);
});
