import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";
import { filterPlays, periodLabel, scoreLabel, assistingPlayer } from "../src/utils/playByPlay.js";
import { findTeam, teams } from "../src/utils/teamLogos.js";
import { buildMomentumPoints, gameClockLabel, momentumAxisClock } from "../src/utils/gameStats.js";
import { existsSync, readFileSync } from "node:fs";
import { teamStatsFromEvents } from "../src/utils/teamStats.js";

let vite, dom, root, container, PreferencesContext;
const renderClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
before(async () => {
  dom = new JSDOM('<!doctype html><button id="opener">Open</button><div id="root"></div>', { url: "http://localhost" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, top: 0, left: 0, right: 320, bottom: 176, width: 320, height: 176 }; };
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  // jsdom does not implement the browser's native modal methods.
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  container = document.getElementById("root");
  root = createRoot(container);
  vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  ({ PreferencesContext } = await vite.ssrLoadModule("/src/preferences/context.js"));
});
after(async () => { await act(async () => root.unmount()); await vite.close(); renderClient.clear(); dom.window.close(); });
const game = { id: "one", opponent_name: "Long opponent name", quarters_count: 4, quarter_length_sec: 600,
  game_date_epoch: 1, is_home_game: false, team_score: 101, opponent_score: 120 };
const events = [
  { id: "start", type: "PERIOD_START", period: 1 },
  { id: "a", type: "TWO_MADE", period: 1, clock_sec_remaining: 500, player_name: "First Player", assist_player_name: "Assistant" },
  { id: "b", type: "OPP_THREE_MADE", period: 5, clock_sec_remaining: 60 },
];
// Existing component fixtures assert English labels explicitly.
function renderInEnglish(element) {
  root.render(React.createElement(QueryClientProvider, { client: renderClient }, React.createElement(PreferencesContext.Provider, { value: { language: "en", theme: "light" } }, element)));
}
async function render(module, props, key = "one") {
  const { default: Component } = await vite.ssrLoadModule(module);
  try { await act(async () => renderInEnglish(React.createElement(QueryClientProvider, { client: renderClient }, React.createElement(Component, { ...props, key })))); } catch (error) { throw error.errors?.[0] ?? error; }
}
async function click(element) { await act(async () => element.click()); }

test("PIR displays signed game totals and follows the selected quarter", async () => {
  const players = [
    {player_id:'pir-a',player_name:'PIR A',pir:5,defensive_rebounds:0,offensive_rebounds:0},
    {player_id:'pir-b',player_name:'PIR B',pir:-2,defensive_rebounds:0,offensive_rebounds:0},
  ];
  await render('/src/components/BoxScore.jsx',{game,players,events:[],lineupEvents:[]},'pir-box');
  const index = [...container.querySelectorAll('thead th')].findIndex(cell=>cell.textContent==='PIR');
  assert.ok(index>0);
  assert.equal(container.querySelectorAll('tbody tr')[1].cells[index].textContent,'-2');
  assert.equal(container.querySelector('tfoot tr').cells[index].textContent,'3');
  const {PlayerGameDialog} = await vite.ssrLoadModule('/src/components/PlayerGameLog.jsx');
  await act(async () => renderInEnglish(React.createElement(PlayerGameDialog,{
    game:{...game,pir:5,shots_rejected:1,periods:[{period:2,pir:-2,shots_rejected:1}]},
    playerName:'PIR A',onClose(){},
  })));
  const value = label => [...container.querySelectorAll('dt')].find(node=>node.textContent===label).nextElementSibling.textContent;
  assert.equal(value('PIR'),'5');
  assert.equal(value('Shots rejected'),'1');
  await click([...container.querySelectorAll('button')].find(button=>button.textContent==='Q2'));
  assert.equal(value('PIR'),'-2');
  assert.equal(value('Shots rejected'),'1');
});

test("box score omits fouls drawn while player quarters and team stats display them", async () => {
  const players = [
    {player_id:'drawn-a',player_name:'Drawer A',fouls:1,fouls_drawn:2,defensive_rebounds:0,offensive_rebounds:0},
    {player_id:'drawn-b',player_name:'Drawer B',fouls:4,fouls_drawn:3,defensive_rebounds:0,offensive_rebounds:0},
  ];
  await render('/src/components/BoxScore.jsx',{game,players,events:[],lineupEvents:[]},'drawn-box');
  const headings = [...container.querySelectorAll('thead th')].map(cell => cell.textContent);
  const pf = headings.indexOf('PF');
  assert.equal(headings.includes('FD'),false);
  assert.equal(container.querySelector('[title="Fouls drawn"]'),null);
  assert.ok(pf > 0);
  assert.equal(container.querySelector('tbody tr').cells[pf].textContent,'1');
  assert.equal(container.querySelector('tfoot tr').cells[pf].textContent,'5');
  const {PlayerGameDialog} = await vite.ssrLoadModule('/src/components/PlayerGameLog.jsx');
  await act(async () => renderInEnglish(React.createElement(PlayerGameDialog,{
    game:{...game,fouls:1,fouls_drawn:3,periods:[{period:2,fouls:0,fouls_drawn:2}]},playerName:'Drawer A',onClose(){},
  })));
  const drawnValue = () => [...container.querySelectorAll('dt')].find(node=>node.textContent==='Fouls drawn').nextElementSibling.textContent;
  assert.equal(drawnValue(),'3');
  await click([...container.querySelectorAll('button')].find(button=>button.textContent==='Q2'));
  assert.equal(drawnValue(),'2');
  const stats = teamStatsFromEvents({},[{type:'PF_DRAWN'},{type:'PF_DRAWN'},{type:'PF'},
    {type:'PF_DRAWN',is_deleted:true}]);
  assert.equal(stats.afeka.fouls_drawn,2);
  assert.equal(stats.afeka.fouls,1);
  await render('/src/components/TeamStats.jsx',{stats,opponentName:'Opponent'},'drawn-team');
  assert.ok(container.querySelector('[data-stat="fouls_drawn"]').textContent.includes('Fouls drawn'));
});

test("play by play includes made shots for both teams and excludes every non-scoring event", async () => {
  const scoringTypes = ['TWO_MADE','THREE_MADE','FT_MADE','OPP_TWO_MADE','OPP_THREE_MADE','OPP_FT_MADE'];
  const otherTypes = ['PERIOD_START','PERIOD_END','TWO_MISS','THREE_MISS','FT_MISS','OPP_TWO_MISS','OPP_THREE_MISS','OPP_FT_MISS','PF','OPP_PF','PF_DRAWN','ASSIST','DREB','OREB','TURNOVER','STEAL','BLOCK','SUB_IN','SUB_OUT','TIMEOUT'];
  const plays = [...scoringTypes,...otherTypes].map((type,index) => ({
    id:type,type,period:1,clock_sec_remaining:600-index,player_name:scoringTypes.includes(type) ? `Scorer ${type}` : `Hidden ${type}`,
  }));
  plays.push({...plays[0],id:'deleted',is_deleted:true,player_name:'Deleted scorer'});
  await render('/src/components/PlayByPlay.jsx',{events:plays,players:[],game},'scoring-timeline');
  assert.equal(container.querySelectorAll('tbody tr').length,6);
  for (const type of scoringTypes) assert.ok(container.textContent.includes(`Scorer ${type}`),type);
  assert.doesNotMatch(container.textContent,/Hidden|Deleted scorer|START Q1|END Q1/);
  assert.deepEqual(filterPlays(plays,'all').map(event => event.type),scoringTypes);
  await render('/src/components/PlayByPlay.jsx',{events:plays.filter(event => otherTypes.includes(event.type)),players:[],game},'empty-scoring-timeline');
  assert.match(container.textContent,/No scoring events recorded for this period/);
  assert.equal(container.querySelector('table'),null);
});

test("league route shows compact standings and point differences in both languages", async () => {
  const { MemoryRouter } = await import('react-router-dom');
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
  const { PreferencesContext } = await vite.ssrLoadModule('/src/preferences/context.js');
  const { leagueStandings } = await vite.ssrLoadModule('/src/data/leagueStandings.js');
  const hebrewTeams = ['מכללת אפקה', 'אוניברסיטת רייכמן', 'שנקר', 'המכללה למינהל', 'אוניברסיטת בר אילן', 'אוניברסיטת אריאל', 'לוינסקי וינגייט', 'אוניברסיטת תל-אביב', 'מכון טכנולוגי חולון', 'סמי שמעון'];
  const records = [
    [3, 2, 1, 193, 179, 5], [3, 2, 1, 180, 174, 5],
    [2, 2, 0, 169, 107, 4], [2, 2, 0, 130, 108, 4],
    [3, 1, 2, 186, 196, 4], [2, 1, 1, 129, 107, 3],
    [3, 0, 3, 150, 249, 3], [1, 1, 0, 89, 72, 2],
    [2, 0, 2, 143, 157, 2], [1, 0, 1, 0, 20, 0],
  ];
  try {
    for (const language of ['en', 'he']) {
      await act(async () => renderInEnglish(React.createElement(PreferencesContext.Provider, { value: { language, theme: 'light' } },
        React.createElement(MemoryRouter, { initialEntries: ['/league'] }, React.createElement(App)))));
      assert.equal(container.querySelector('h1').textContent, language === 'he' ? 'טבלת הליגה' : 'League standings');
      assert.deepEqual([...container.querySelectorAll('thead th')].map(cell => cell.textContent), language === 'he' ? ['#', 'קבוצה', 'מש׳', 'נ׳', 'ה׳', '+/-', 'נק׳'] : ['#', 'Team', 'GP', 'W', 'L', '+/-', 'Pts']);
      const rows = [...container.querySelectorAll('tbody tr')];
      assert.equal(rows.length, 10);
      assert.deepEqual(rows.map(row => row.querySelector('th').textContent), language === 'he' ? hebrewTeams : leagueStandings.map(team => team.nameEn));
      rows.forEach((row, index) => {
        assert.equal(row.cells[0].textContent, String(index + 1));
        const [played, wins, losses, pointsFor, pointsAgainst, points] = records[index];
        const difference = pointsFor - pointsAgainst;
        assert.deepEqual([...row.cells].slice(2).map(cell => cell.textContent), [String(played), String(wins), String(losses), difference > 0 ? `+${difference}` : String(difference), String(points)]);
      });
      assert.equal(container.querySelectorAll('tbody img').length, 10);
      assert.equal(container.querySelectorAll('tbody svg[role="img"]').length, 0);
      const region = container.querySelector('[role="region"]');
      assert.equal(region.getAttribute('aria-label'), language === 'he' ? 'טבלת הליגה' : 'League standings');
      assert.equal(container.querySelector('section').dir, language === 'he' ? 'rtl' : 'ltr');
      assert.equal(container.querySelectorAll('nav a').length, 5);
      const active = container.querySelector('nav a[aria-current="page"]');
      assert.equal(active.getAttribute('href'), '/league');
      assert.equal(active.textContent.trim(), language === 'he' ? 'ליגה' : 'League');
    }
  } finally { await act(async () => root.render(null)); }
});

test("league schedule filters compose, reset rounds across stages, and preserve unknown playoff details", async () => {
  const { default: LeaguePage } = await vite.ssrLoadModule('/src/pages/LeaguePage.jsx');
  await act(async () => renderInEnglish(React.createElement(LeaguePage)));
  const matchRows = () => [...container.querySelectorAll('[data-match-id]')];
  const choose = async (index, value) => {
    await act(async () => {
      const select = container.querySelectorAll('select')[index];
      select.value = value;
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  };
  const clear = async () => click([...container.querySelectorAll('button')].find(button => button.textContent === 'Clear filters'));
  assert.equal(matchRows().length, 51);
  assert.match(container.querySelector('[data-match-id="eajCcu"]').textContent, /20.*0.*Forfeit/);
  assert.equal(container.querySelectorAll('[data-match-id] a').length, 0);
  await choose(0, 'fcevcK');
  assert.equal(matchRows().length, 9);
  assert.ok(matchRows().every(row => row.textContent.includes('Afeka College')));
  await choose(3, 'finished');
  assert.equal(matchRows().length, 3);
  await choose(3, 'scheduled');
  assert.equal(matchRows().length, 6);
  assert.ok(matchRows().every(row => row.textContent.includes('—')));
  await clear();
  await choose(3, 'finished');
  assert.equal(matchRows().length, 11);
  await clear();
  await choose(2, '9');
  assert.equal(matchRows().length, 5);
  await choose(1, 'פלייאוף');
  assert.equal(container.querySelectorAll('select')[2].value, 'all');
  assert.equal(matchRows().length, 6);
  assert.match(container.textContent, /Seed 1 · Group 1/);
  assert.match(container.textContent, /Semi-final 1 winner/);
  assert.match(container.textContent, /Time to be confirmed/);
  assert.match(container.textContent, /Venue to be confirmed/);
  await choose(3, 'finished');
  assert.equal(matchRows().length, 0);
  assert.match(container.textContent, /No games match these filters/);
  await clear();
  assert.equal(matchRows().length, 51);
  await act(async () => root.render(null));
});

test("summary defaults to box score and supports click and keyboard tab selection", async () => {
  await render("/src/components/GameDetails.jsx", { game, players: [], events });
  const tabs = [...container.querySelectorAll('[role="tab"]')];
  const panels = [...container.querySelectorAll('[role="tabpanel"]')];
  assert.deepEqual(tabs.map(tab => tab.textContent), ["Box Score", "Play by Play", "Team Stats", "Shot map"]);
  assert.equal(tabs[0].getAttribute("aria-selected"), "true");
  assert.deepEqual(panels.map(panel => panel.hidden), [false, true, true, true]);
  await click(tabs[1]);
  assert.deepEqual(panels.map(panel => panel.hidden), [true, false, true, true]);
  assert.match(panels[1].textContent, /First Player/);
  document.documentElement.dir = "ltr";
  await act(async () => tabs[1].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  assert.equal(tabs[2].getAttribute("aria-selected"), "true");
  assert.equal(document.activeElement, tabs[2]);
  await act(async () => tabs[2].dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true })));
  assert.equal(tabs[0].getAttribute("aria-selected"), "true");
  document.documentElement.dir = "rtl";
  await act(async () => tabs[0].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
  assert.equal(tabs[1].getAttribute("aria-selected"), "true");
  await render("/src/components/GameDetails.jsx", { game: {...game, team_score:102}, players: [], events });
  assert.equal(container.querySelectorAll('[role="tab"]')[1].getAttribute("aria-selected"), "true");
  await render("/src/components/GameDetails.jsx", { game: {...game,id:"different"}, players: [], events });
  assert.equal(container.querySelectorAll('[role="tab"]')[0].getAttribute("aria-selected"), "true");
});

test("wide summary separates play by play from statistics and adapts when resized", async () => {
  const previous = window.matchMedia;
  let wide = true;
  const listeners = new Set();
  window.matchMedia = query => ({
    matches: query === "(min-width: 1280px)" && wide,
    addEventListener: (_, callback) => listeners.add(callback),
    removeEventListener: (_, callback) => listeners.delete(callback),
  });
  try {
    await render("/src/components/GameDetails.jsx", { game, players: [], events });
    const overview = () => container.querySelector('.game-summary-overview');
    const statistics = () => container.querySelector('.game-summary-statistics');
    const tabs = () => [...statistics().querySelectorAll('[role="tab"]')];
    assert.deepEqual(tabs().map(tab => tab.textContent), ["Box Score", "Team Stats", "Shot map"]);
    assert.ok(overview().querySelector('.game-result'));
    assert.ok(overview().querySelector('.momentum-chart'));
    assert.ok(overview().querySelector('.play-by-play'));
    assert.equal(statistics().querySelector('.play-by-play'), null);
    assert.equal(container.querySelectorAll('.play-by-play').length, 1);
    await click(tabs()[1]);
    assert.equal(tabs()[1].getAttribute('aria-selected'), 'true');
    assert.ok(overview().querySelector('.play-by-play'));
    const resize = async value => act(async () => { wide = value; listeners.forEach(callback => callback()); });
    await resize(false);
    assert.deepEqual(tabs().map(tab => tab.textContent), ["Box Score", "Play by Play", "Team Stats", "Shot map"]);
    assert.equal(overview().querySelector('.play-by-play'), null);
    await click(tabs()[1]);
    await resize(true);
    assert.equal(tabs()[0].getAttribute('aria-selected'), 'true');
    assert.ok(overview().querySelector('.play-by-play'));
    await resize(false);
    assert.equal(tabs()[1].getAttribute('aria-selected'), 'true');
    assert.equal(container.querySelectorAll('.play-by-play').length, 1);
  } finally {
    await act(async () => root.render(null));
    window.matchMedia = previous;
  }
});

test("Hebrew player labels and an open performance dialog switch language without changing source data", async () => {
  const { PreferencesContext } = await vite.ssrLoadModule('/src/preferences/context.js');
  const { default: GameDetails } = await vite.ssrLoadModule('/src/components/GameDetails.jsx');
  const players = [
    { player_id: 'he-noam', player_name: 'Noam Groundland', points: 2 },
    { player_id: 'he-guy', player_name: 'Guy Shturman', points: 0 },
    { player_id: 'he-unknown', player_name: 'Unknown Player', points: 0 },
  ].map(player => Object.freeze({ ...player, defensive_rebounds: 0, offensive_rebounds: 0 }));
  const plays = [
    { id: 'he-score', type: 'TWO_MADE', period: 1, clock_sec_remaining: 500, player_name: 'Noam Groundland', assist_player_name: 'Ido David' },
    { id: 'he-assist', type: 'TWO_MADE', period: 1, clock_sec_remaining: 400, player_name: 'Unknown Player', assisted_by_player_remote_id: 'he-guy' },
  ].map(Object.freeze);
  const source = JSON.stringify({ players, plays });
  renderClient.setQueryData(['player-details', 'he-noam'], { games: [] });
  const showLanguage = async language => act(async () => renderInEnglish(
    React.createElement(QueryClientProvider, { client: renderClient },
      React.createElement(PreferencesContext.Provider, { value: { language, theme: 'light' } },
        React.createElement(GameDetails, { game, players, events: plays, lineupEvents: [] })))
  ));
  try {
    await showLanguage('he');
    const box = container.querySelector('[role="tabpanel"]');
    assert.match(box.textContent, /נועם גרונדלנד/);
    assert.match(box.textContent, /גיא שטורמן/);
    assert.match(box.textContent, /Unknown Player/);
    assert.equal(container.querySelector('.play-assist'), null);
    assert.equal(box.querySelector('svg[aria-label]'), null);
    assert.match(box.querySelector('button[aria-haspopup="dialog"]').textContent, /נועם גרונדלנד/);
    await click(box.querySelector('button[aria-haspopup="dialog"]'));
    const dialog = container.querySelector('dialog[open]');
    assert.match(dialog.textContent, /נועם גרונדלנד/);
    for (const language of ['en', 'he']) {
      await showLanguage(language);
      assert.equal(container.querySelector('dialog[open]'), dialog);
      assert.ok(dialog.textContent.includes(language === 'he' ? 'נועם גרונדלנד' : 'Noam Groundland'));
    }
    assert.equal(JSON.stringify({ players, plays }), source);
  } finally {
    await act(async () => root.render(null));
    renderClient.removeQueries({ queryKey: ['player-details', 'he-noam'] });
  }
});

test("timeline filters periods and overtime and shows an empty period", async () => {
  await render("/src/components/PlayByPlay.jsx", { game, events });
  const button = text => [...container.querySelectorAll("button")].find(element => element.textContent === text);
  assert.match(container.textContent, /First Player/);
  assert.doesNotMatch(container.textContent, /Assist: Assistant/);
  assert.ok(container.querySelector("table.play-table"));
  assert.equal(container.querySelector("table.play-table").dir, "rtl");
  assert.deepEqual([...container.querySelectorAll("thead th")].map(cell => cell.textContent), [game.opponent_name, "", "Afeka College"]);
  assert.equal(container.querySelector(".play-card"), null);
  assert.equal(container.querySelector("img"), null);
  assert.ok(container.querySelector('[data-team-side="home"] .play-home'));
  assert.ok(container.querySelector('[data-team-side="away"] .play-away'));
  assert.equal(container.querySelectorAll(".play-clock").length, 2);
  const center = container.querySelector("tbody td.play-score");
  assert.equal(center.children[0].getAttribute("aria-label"), "Score");
  assert.ok(center.children[1].classList.contains("play-clock"));
  assert.match(center.children[1].textContent, /Q1.*8:20/);
  assert.equal(container.querySelector('[data-team-side="away"]').textContent.includes("First Player"), true);
  assert.equal(container.querySelector('[data-team-side="away"] .play-points').textContent, "+2");
  assert.equal(container.querySelector('[data-team-side="home"] .play-points-opponent').textContent, "+3");
  await click(button("OT1"));
  assert.doesNotMatch(container.textContent, /First Player/);
  assert.equal(container.querySelector('.play-points').textContent, "+3");
  assert.equal(button("OT1").getAttribute("aria-pressed"), "true");
  await click(button("Q2"));
  assert.match(container.textContent, /No scoring events recorded/);
  await click(button("All periods"));
  assert.equal(container.querySelectorAll('tbody tr').length, 2);
  assert.doesNotMatch(container.textContent, /START Q1/);
  assert.match(container.textContent, /First Player/);
});

test("all teams have logo sources, aliases match and unknown teams fall back", async () => {
  for (const name of ["Afeka", "Ariel", "Bar Ilan", "HIT", "Reichman", "SCE", "Tel Aviv University", "Wingate"]) {
    assert.ok(findTeam(name), name);
  }
  assert.equal(findTeam("  BAR-ILAN  ").id, "biu");
  assert.equal(findTeam("אפקה").id, "afeka");
  assert.equal(findTeam("Not a real college"), undefined);
  for (const team of teams) {
    if (team.imageUrl) assert.equal(new URL(team.imageUrl).protocol, 'https:');
    else assert.ok(existsSync(`public/teams/${team.file}`));
  }
  for (const name of ['College of Management', 'Shenkar', 'TAU']) {
    await render('/src/components/TeamLogo.jsx', { name });
    const logo = container.querySelector('img');
    assert.equal(logo.getAttribute('src'), findTeam(name).imageUrl);
    assert.ok(logo.parentElement.classList.contains('bg-white'));
    assert.ok(logo.parentElement.classList.contains('rounded-full'));
  }
  assert.equal(findTeam('שנקר').id, 'shenkar');
  assert.equal(findTeam('המסלול האקדמי המכללה למינהל').id, 'colman');
  await render("/src/components/TeamLogo.jsx", { name: "Afeka" });
  assert.equal(container.querySelector("img").getAttribute("src"), "/teams/afeka.svg");
  await act(async () => container.querySelector("img").dispatchEvent(new window.Event("error")));
  assert.match(container.querySelector("svg").getAttribute("aria-label"), /unavailable/);
});

test("player portraits fall back when absent, broken or Android-local", async () => {
  await render("/src/components/PlayerAvatar.jsx", { player: { name: "Player", number: 12, photo_url: "https://example.com/photo.png" } });
  assert.ok(container.querySelector("img"));
  await act(async () => container.querySelector("img").dispatchEvent(new window.Event("error")));
  assert.ok(container.querySelector("svg"));
  await render("/src/components/PlayerAvatar.jsx", { player: { name: "Player", photo_url: "content://android/photo/1" } });
  assert.equal(container.querySelector("img"), null);
  assert.match(container.querySelector("svg").getAttribute("aria-label"), /Player/);
});

test("momentum ignores non-scoring events and stale snapshots and retains same-clock scoring order", () => {
  const input = [
    { type: "FT_MADE", period: 1, clock_sec_remaining: 500, team_score_at_event: 99 },
    { type: "OPP_THREE_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "AST", period: 1, clock_sec_remaining: 500 },
    { type: "TWO_MISS", period: 1, clock_sec_remaining: 400 },
  ];
  const points = buildMomentumPoints(input);
  assert.deepEqual(points.map(point => point.scoreDiff), [0, 1, -2]);
  assert.equal(points.at(-1).teamScore, 1);
  assert.equal(points.at(-1).opponentScore, 3);
});

test("score labels respect home and away orientation and missing snapshots", () => {
  const event = { team_score_at_event: "9", opponent_score_at_event: "12" };
  assert.equal(scoreLabel(event, true), "9 – 12");
  assert.equal(scoreLabel(event, false), "12 – 9");
  assert.equal(scoreLabel({ ...event, team_score_at_event: null }, false), "—");
  assert.equal(periodLabel(5, 4), "OT1");
  assert.deepEqual(filterPlays(events, 1).map(event => event.id), ["a"]);
});

test("dialog opens, locks page scrolling, handles Escape and restores focus", async () => {
  const opener = document.getElementById("opener");
  opener.focus();
  let closed = false;
  await render("/src/components/Dialog.jsx", { title: "Statistics", children: React.createElement("button", null, "Close"), onClose: () => { closed = true; } });
  const dialog = container.querySelector("dialog");
  assert.ok(dialog.hasAttribute("open"));
  assert.equal(document.body.style.overflow, "hidden");
  await act(async () => dialog.dispatchEvent(new window.Event("cancel", { cancelable: true })));
  assert.ok(closed);
  await act(async () => root.render(null));
  assert.equal(document.body.style.overflow, "");
  assert.ok(document.activeElement === opener, "focus returns to the game row");
});


test("assisting player resolves from the recorded name or roster identity", () => {
  assert.equal(assistingPlayer({ assist_player_name: "Named Assistant" }), "Named Assistant");
  assert.equal(assistingPlayer({ assisted_by_player_remote_id: "p2" }, [{ player_id: "p2", player_name: "Roster Assistant" }]), "Roster Assistant");
  assert.equal(assistingPlayer({ assisted_by_player_remote_id: "unknown" }, []), null);
  assert.equal(assistingPlayer({}), null);
});

test("momentum labels show countdown clocks, period boundaries and overtime", () => {
  assert.equal(gameClockLabel(2, 484), "Q2 8:04");
  assert.equal(gameClockLabel(5, 59), "OT1 0:59");
  assert.equal(momentumAxisClock(0, 600, 4, 4), "Q1 10:00");
  assert.equal(momentumAxisClock(600, 600, 4, 4), "Q2 10:00");
  assert.equal(momentumAxisClock(2400, 600, 4, 4), "Q4 0:00");
  const point = buildMomentumPoints([{ type: "TWO_MADE", period: 2, clock_sec_remaining: 484 }]).at(-1);
  assert.equal(gameClockLabel(point.period, point.clockSecRemaining), "Q2 8:04");
});


test("theme selector switches light and dark, migrates saved themes, and keeps Hebrew", async () => {
  const { MemoryRouter } = await import("react-router-dom");
  const { default: Provider } = await vite.ssrLoadModule("/src/preferences/PreferencesProvider.jsx");
  const { default: Layout } = await vite.ssrLoadModule("/src/layout/MainLayout.jsx");
  globalThis.localStorage = window.localStorage;
  localStorage.clear();
  localStorage.setItem("basketball-language", "en");
  localStorage.setItem("basketball-theme", "system");
  window.matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
  const app = key => React.createElement(QueryClientProvider, {client: renderClient}, React.createElement(Provider, { key }, React.createElement(MemoryRouter, { initialEntries: ["/games"] }, React.createElement(Layout))));
  try {
    window.eval(readFileSync(new URL('../public/preferences-init.js', import.meta.url), 'utf8'));
    assert.equal(document.documentElement.lang, "he");
    assert.equal(document.documentElement.dir, "rtl");
    assert.equal(document.documentElement.dataset.theme, "light");
    await act(async () => root.render(app("initial")));
    assert.equal(document.documentElement.lang, "he");
    assert.equal(document.documentElement.dir, "rtl");
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.match(container.textContent, /משחקים/);
    assert.equal(container.querySelectorAll("select").length, 0);
    assert.equal(container.querySelector('[aria-current="page"]').getAttribute("href"), "/games");
    const themeButton = label => [...container.querySelectorAll('[role="group"] button')].find(button => button.textContent.trim() === label);
    assert.equal(themeButton("בהיר").getAttribute("aria-pressed"), "true");
    await click(themeButton("כהה"));
    assert.equal(document.documentElement.dataset.theme, "dark");
    assert.equal(localStorage.getItem("basketball-theme"), "dark");
    assert.equal(themeButton("כהה").getAttribute("aria-pressed"), "true");
    window.eval(readFileSync(new URL('../public/preferences-init.js', import.meta.url), 'utf8'));
    assert.equal(document.documentElement.dataset.theme, "dark");
    await act(async () => root.render(app("remount")));
    assert.equal(document.documentElement.lang, "he");
    assert.equal(document.documentElement.dataset.theme, "dark");
    assert.equal(themeButton("כהה").getAttribute("aria-pressed"), "true");
    assert.equal(container.querySelectorAll('[role="group"] button').length, 2);
    for (const [saved, expected] of [["sofascore", "dark"], ["midnight", "dark"], ["ember", "dark"], ["violet", "dark"], ["sand", "light"]]) {
      localStorage.setItem("basketball-theme", saved);
      window.eval(readFileSync(new URL('../public/preferences-init.js', import.meta.url), 'utf8'));
      assert.equal(document.documentElement.dataset.theme, expected);
      await act(async () => root.render(app(saved)));
      assert.equal(document.documentElement.dataset.theme, expected);
      assert.equal(localStorage.getItem("basketball-theme"), expected);
      assert.equal(document.documentElement.dir, "rtl");
      assert.equal(themeButton(expected === "dark" ? "כהה" : "בהיר").getAttribute("aria-pressed"), "true");
    }
    await click(themeButton("בהיר"));
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.equal(localStorage.getItem("basketball-theme"), "light");
  } finally { await act(async () => root.render(null)); localStorage.clear(); delete globalThis.localStorage; }
});

test("preferences safely default when browser storage is unavailable", async () => {
  const { default: Provider } = await vite.ssrLoadModule("/src/preferences/PreferencesProvider.jsx");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  try {
    await act(async () => root.render(React.createElement(Provider, null, "Content")));
    assert.equal(document.documentElement.lang, "he");
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.equal(container.textContent, "Content");
  } finally { await act(async () => root.render(null)); delete globalThis.localStorage; }
});

test("player game log lists all stats and opens a centered performance dialog", async () => {
  const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
  const { default: Log } = await vite.ssrLoadModule("/src/components/PlayerGameLog.jsx");
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["games"], [{ id: "g1", team_score: "90", opponent_score: "100", is_home_game: false, is_playoff: true, playoff_stage: "QUARTER_FINAL", playoff_game_number: 1 }, { id: "g2", team_score: "100", opponent_score: "90" }]);
  const stats = { points: 19, rebounds: 8, defensive_rebounds: 6, offensive_rebounds: 2, assists: 4, steals: 2, blocks: 1, turnovers: 3, two_made: 5, two_miss: 2, three_made: 2, three_miss: 3, ft_made: 3, ft_miss: 1 };
  const games = [{ ...stats, game_id: "g1", opponent_name: "Visitors", round_number: 3, shots: [{ type: "TWO_MADE", shot_x: 5, shot_y: 6 }, { type: "THREE_MISS", shot_x: 7, shot_y: 9 }] }, { ...stats, game_id: "g2", opponent_name: "Others", round_number: 4 }];
  try {
    await act(async () => renderInEnglish(React.createElement(QueryClientProvider, { client }, React.createElement(Log, { games }))));
    assert.equal(container.querySelectorAll(".player-log-table tbody tr").length, 2);
    assert.equal(container.querySelectorAll('[aria-label="Loss"]').length, 1);
    assert.equal(container.querySelectorAll('[aria-label="Win"]').length, 1);
    const opener = container.querySelector('[aria-haspopup="dialog"]');
    for (const label of ["BLK", "TOV", "FG", "2PT", "3PT", "FT"]) assert.ok(container.querySelector("thead").textContent.includes(label), label);
    assert.match(opener.closest("tr").textContent, /L 90-100/);
    assert.ok(opener.closest("tr").textContent.includes("7/12 (58%)"));
    assert.match(container.querySelector("thead").textContent, /PIR/);
    assert.doesNotMatch(container.querySelector("thead").textContent, /DREB|OREB|FG%/);
    opener.focus();
    await click(opener);
    let dialog = container.querySelector("dialog");
    assert.ok(dialog.classList.contains("stats-card-dialog"));
    assert.equal(dialog.classList.contains("stats-drawer"), false);
    assert.match(dialog.textContent, /Quarterfinal.*Game 1/);
    assert.match(opener.textContent, /Quarterfinal.*Game 1/);
    for (const label of ["Player statistics", "Shooting", "Shot map", "3/4 (75%)"]) assert.ok(dialog.textContent.includes(label), label);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length, 2);
    await click([...dialog.querySelectorAll("button")].find(el => el.textContent.trim() === "Makes"));
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length, 1);
    await click([...dialog.querySelectorAll("button")].find(el => el.textContent.trim() === "Close"));
    assert.equal(container.querySelector("dialog"), null);
    assert.equal(document.activeElement, opener);
  } finally { await act(async () => root.render(null)); client.clear(); }
});

test("box score preserves column and roster order without sorting controls", async () => {
  const players = [
    { player_id:'a',player_name:'Alpha',points:10 }, { player_id:'b',player_name:'Beta',points:2 }, { player_id:'c',player_name:'Gamma',points:30 },
  ].map(player => ({ ...player, defensive_rebounds:2,offensive_rebounds:1,assists:1,steals:0,blocks:0,fouls:3,turnovers:2,two_made:2,two_miss:1,three_made:1,three_miss:2,ft_made:0,ft_miss:0 }));
  await render('/src/components/BoxScore.jsx', { game,players,events:[],lineupEvents:[] }, 'sort-cycle');
  assert.deepEqual([...container.querySelectorAll('thead th')].map(el=>el.textContent), ['Player','MIN','PTS','REB','AST','STL','BLK','FG','Threes','FT','TO','PF','PIR','+/-']);
  assert.equal(container.querySelector('tbody tr').lastElementChild.textContent, '—');
  const names=()=>[...container.querySelectorAll('tbody tr')].map(row=>row.cells[0].querySelector('bdi').textContent);
  assert.deepEqual(names(),['Alpha','Beta','Gamma']);
  assert.equal(container.querySelectorAll('thead button').length,0);
  assert.equal(container.querySelectorAll('thead [aria-sort]').length,0);
  assert.ok(container.querySelector('tbody').textContent.includes('3/6'));
});

test("box score totals aggregate both lineup groups, shooting, rebounds and recorded minutes", async () => {
  const players = Array.from({ length: 6 }, (_, index) => ({
    player_id: `total-${index}`, player_name: `Total Player ${index}`, player_number: index,
    points: index < 5 ? '9' : 0, rebounds: index < 5 ? 3 : 0, assists: 1,
    defensive_rebounds: 2, offensive_rebounds: 1, steals: 0, blocks: 1, turnovers: 2, fouls: 3,
    two_made: 3, two_miss: 1, three_made: index < 5 ? 1 : undefined, three_miss: 2, ft_made: 0, ft_miss: 0,
  }));
  await render('/src/components/BoxScore.jsx', {
    game: { ...game, team_score: 45, opponent_score: 0 }, players,
    events: [{ type: 'PERIOD_END', period: 4, clock_sec_remaining: 0 }],
    lineupEvents: [
      ...players.slice(0, 5).map(player => ({ type: 'SUB_IN', player_id: player.player_id, period: 1, clock_sec_remaining: 600 })),
      { type: 'SUB_OUT', player_id: players[0].player_id, period: 4, clock_sec_remaining: 60 },
      { type: 'SUB_IN', player_id: players[5].player_id, period: 4, clock_sec_remaining: 60 },
    ],
  }, 'box-totals');
  const cells = [...container.querySelectorAll('tfoot tr > *')];
  assert.deepEqual(cells.map(cell => cell.textContent), ['Totals', '200:00', '45', '15', '6', '0', '6', '23/41', '5/17', '0/0', '12', '18', '—', '+45']);
  assert.equal(container.querySelector('tbody button').textContent, '0Total Player 0');
  assert.equal(container.querySelector('tbody button').dir, 'ltr');
  assert.equal(container.querySelectorAll('tbody img, tbody svg').length, 0);
  assert.doesNotMatch(container.querySelector('tbody').textContent, /#/);
  assert.equal(container.querySelector('h2').parentElement.textContent, 'Box Score');
  assert.equal(container.querySelectorAll('tbody button[aria-haspopup="dialog"]').length, 6);
});

test("Hebrew box score labels threes and leaves unknown totals unavailable", async () => {
  const { default: Box } = await vite.ssrLoadModule('/src/components/BoxScore.jsx');
  const players = [{ player_id: 'he-box', player_name: 'שחקן', player_number: 12, points: 0, rebounds: 0, defensive_rebounds: 0, offensive_rebounds: 0 }];
  await act(async () => root.render(React.createElement(QueryClientProvider, { client: renderClient },
    React.createElement(PreferencesContext.Provider, { value: { language: 'he', theme: 'light' } },
      React.createElement(Box, { game: { ...game, team_score: null, opponent_score: null }, players, events: [], lineupEvents: [] })))));
  assert.ok([...container.querySelectorAll('thead th')].some(cell => cell.textContent === 'שלשות'));
  assert.equal(container.querySelector('table').dir, 'rtl');
  assert.equal(container.querySelector('table').classList.contains('tabular-nums'), false);
  assert.doesNotMatch(container.querySelector('thead').textContent, /הגנה|התקפה/);
  const totals = container.querySelector('tfoot tr');
  assert.equal(totals.cells[0].textContent, 'סה״כ');
  assert.equal(totals.cells[1].textContent, '—');
  assert.equal(totals.lastElementChild.textContent, '—');
});

test("box score rows open the selected player's current game statistics and shot map", async () => {
  const players = [
    { player_id: 81, player_name: 'Box Starter', player_number: 8, points: 9, rebounds: 3, assists: 2, fouls: 1, two_made: 3, two_miss: 1, three_made: 1 },
    { player_id: 82, player_name: 'Box Bench', player_number: 12, points: 0, rebounds: 0, assists: 0, fouls: 0, defensive_rebounds: 0, offensive_rebounds: 0 },
  ];
  renderClient.setQueryData(['player-details', '81'], { games: [
    { game_id: 'different-game', points: 99, shots: [{ type: 'THREE_MADE', shot_x: 1, shot_y: 1 }] },
    { game_id: game.id, defensive_rebounds: 2, offensive_rebounds: 1, shots: [
      { type: 'TWO_MADE', shot_x: 6, shot_y: 4 }, { type: 'TWO_MISS', shot_x: 8, shot_y: 5 },
    ] },
  ] });
  renderClient.setQueryData(['player-details', '82'], { games: [{ game_id: game.id, shots: [] }] });
  try {
    await render('/src/components/GameDetails.jsx', {
      game: { ...game, opponent_score: 0 }, players,
      events: [{ type: 'THREE_MADE', period: 1, clock_sec_remaining: 500 }, { type: 'PERIOD_END', period: 4, clock_sec_remaining: 0 }],
      lineupEvents: [{ type: 'SUB_IN', player_id: 81, period: 1, clock_sec_remaining: 600 }],
    }, 'clickable-box-score');
    const rows = container.querySelectorAll('[role="tabpanel"] table tbody tr');
    // A statistic cell opens the dialog just like the player name does.
    await click(rows[0].cells[2]);
    let dialog = container.querySelector('dialog[open]');
    assert.ok(dialog);
    assert.match(dialog.textContent, /Box Starter/);
    assert.match(dialog.textContent, /Points9/);
    assert.match(dialog.textContent, /Defensive Rebounds2/);
    assert.match(dialog.textContent, /Offensive Rebounds1/);
    assert.match(dialog.textContent, /Minutes40:00/);
    assert.match(dialog.textContent, /\+\/-\+3/);
    assert.deepEqual([...dialog.querySelector('dl').querySelectorAll('dt')].slice(-2).map(label => label.textContent), ['Fouls', '+/-']);
    assert.match(dialog.textContent, /Field goals4\/5 \(80%\)/);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length, 2);
    await act(async () => dialog.dispatchEvent(new window.Event('cancel', { cancelable: true })));
    assert.equal(container.querySelector('dialog'), null);
    const opener = rows[1].querySelector('button[aria-haspopup="dialog"]');
    opener.focus();
    await click(opener);
    dialog = container.querySelector('dialog[open]');
    assert.match(dialog.textContent, /Box Bench/);
    assert.match(dialog.textContent, /Points0/);
    assert.match(dialog.textContent, /Minutes0:00/);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length, 0);
    await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Close'));
    assert.equal(container.querySelector('dialog'), null);
    assert.equal(document.activeElement, opener);
  } finally {
    await act(async () => root.render(null));
    for (const id of ['81', '82']) renderClient.removeQueries({ queryKey: ['player-details', id] });
  }
});

test("recorded starters and minutes are shared across box score, player cards and game dialog", async () => {
  const { default: Provider } = await vite.ssrLoadModule('/src/timing/MinutesProvider.jsx');
  const { default: Minutes } = await vite.ssrLoadModule('/src/components/PlayerMinutes.jsx');
  const { default: Log } = await vite.ssrLoadModule('/src/components/PlayerGameLog.jsx');
  const { default: Box } = await vite.ssrLoadModule('/src/components/BoxScore.jsx');
  const players=Array.from({length:6},(_,index)=>({player_id:String(index+1),player_name:'Player '+(index+1),defensive_rebounds:index<5?2:0,offensive_rebounds:index<5?1:0,fouls:index<5?3:0}));
  const detail={game:{...game,id:'timed',opponent_score:0},players,events:[{type:'PERIOD_END',period:4,clock_sec_remaining:0}],lineupEvents:players.slice(0,5).map(player=>({type:'SUB_IN',player_id:player.player_id,period:1,clock_sec_remaining:600}))};
  detail.events.push({id:'score',local_id:10,type:'THREE_MADE',period:1,clock_sec_remaining:500,created_at:10});
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['games'],[detail.game]);client.setQueryData(['game-details','timed'],detail);
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},React.createElement(Provider,null,
      React.createElement(Minutes,{playerId:'1'}),React.createElement(Box,detail),React.createElement(Log,{playerId:'1',games:[{game_id:'timed',opponent_name:'Visitors'}]})
    ))));
    assert.match(container.textContent,/Minutes per game 40:00/);
    const groups=[...container.querySelectorAll('th[scope="rowgroup"]')].map(el=>el.textContent);
    assert.deepEqual(groups,['Bench']);
    assert.match(container.querySelector('tbody').textContent,/40:00/);
    assert.equal(container.querySelector('tbody tr').lastElementChild.textContent, '+3');
    assert.equal(container.querySelectorAll('tbody')[1].querySelector('tr:last-child').lastElementChild.textContent, '0');
    const opener=container.querySelector('.player-log-table [aria-haspopup="dialog"]');
    assert.ok(opener.closest('tr').textContent.includes('40:00'));
    assert.equal(opener.closest('tr').querySelector('[data-compact-label="+/-"]').textContent, '+3');
    await click(opener);
    assert.match(container.querySelector('dialog').textContent,/Minutes40:00/);
    assert.match(container.querySelector('dialog').textContent,/Fouls3/);
    assert.match(container.querySelector('dialog').textContent,/\+\/-\+3/);
  } finally { await act(async()=>root.render(null));client.clear(); }
});

test("untracked opponent scoring stays unavailable per game and contributes zero to season totals", async () => {
  const { default: Provider } = await vite.ssrLoadModule('/src/timing/MinutesProvider.jsx');
  const { default: Box } = await vite.ssrLoadModule('/src/components/BoxScore.jsx');
  const { default: Log } = await vite.ssrLoadModule('/src/components/PlayerGameLog.jsx');
  const { MinutesContext } = await vite.ssrLoadModule('/src/timing/context.js');
  const { useContext } = React;
  function Totals() {
    const { plusMinusTotals } = useContext(MinutesContext);
    return React.createElement('output', null, JSON.stringify(plusMinusTotals));
  }
  const player = { player_id: 'untracked', player_name: 'Player', points: 3, defensive_rebounds: 0, offensive_rebounds: 0, fouls: 0 };
  const detail = { game: { ...game, id: 'untracked-game', opponent_score: 59 }, players: [player],
    events: [{ type: 'THREE_MADE', period: 1, clock_sec_remaining: 500 }, { type: 'PERIOD_END', period: 4, clock_sec_remaining: 0 }],
    lineupEvents: [{ type: 'SUB_IN', player_id: player.player_id, period: 1, clock_sec_remaining: 600 }] };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['games'], [detail.game]);
  client.setQueryData(['game-details', detail.game.id], detail);
  client.setQueryData(['player-details', player.player_id], { games: [] });
  try {
    await act(async () => renderInEnglish(React.createElement(QueryClientProvider, { client }, React.createElement(Provider, null,
      React.createElement(Box, detail), React.createElement(Log, { playerId: player.player_id, player, playerName: player.player_name, games: [{ game_id: detail.game.id }] }), React.createElement(Totals)
    ))));
    assert.equal(container.querySelector('tbody tr').lastElementChild.textContent, '—');
    assert.equal(container.querySelector('.player-log-table [data-compact-label="+/-"]').textContent, '—');
    assert.equal(container.querySelector('output').textContent, '{"untracked":0}');
    for (const opener of container.querySelectorAll('button[aria-haspopup="dialog"]')) {
      await click(opener);
      const dialog = container.querySelector('dialog');
      const label = [...dialog.querySelectorAll('dt')].find(element => element.textContent === '+/-');
      assert.equal(label.nextElementSibling.textContent, '—');
      await act(async () => dialog.dispatchEvent(new window.Event('cancel', { cancelable: true })));
    }
  } finally { await act(async () => root.render(null)); client.clear(); }
});

test("season MPG has a dedicated ranking card with numeric time sorting", async () => {
  const { default: Page } = await vite.ssrLoadModule('/src/pages/SeasonStatsPage.jsx');
  const { MinutesContext } = await vite.ssrLoadModule('/src/timing/context.js');
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['season-stats','26/27'],[
    {player_id:'low',player_name:'Low',gp:2}, {player_id:'high',player_name:'High',gp:2},
    {player_id:'unknown',player_name:'Unknown',gp:1}, {player_id:'third',player_name:'Third',gp:1},
  ]);
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},React.createElement(MinutesContext.Provider,{value:{games:{},averages:{},seasons:{"26/27":{averages:{low:2401,high:2459,third:600}}}}},React.createElement(MemoryRouter,null,React.createElement(Page))))));
    const heading=[...container.querySelectorAll('h2')].find(el=>el.textContent==='Minutes per game');
    const card=heading.parentElement.parentElement.parentElement;
    assert.ok(card.textContent.indexOf('High')<card.textContent.indexOf('Low'));
    assert.match(card.textContent,/40:59/);
    assert.match(card.textContent,/40:01/);
    assert.equal(card.textContent.includes('Unknown'),false);
    const points=[...container.querySelectorAll('h2')].find(el=>el.textContent==='Points').parentElement.parentElement.parentElement;
    assert.doesNotMatch(points.textContent,/MPG|Minutes per game|40:59/);
    await click(card.querySelector('button'));
    const dialog=container.querySelector('dialog');
    assert.ok(dialog.textContent.indexOf('High')<dialog.textContent.indexOf('Low'));
    assert.ok(dialog.textContent.indexOf('Third')<dialog.textContent.indexOf('Unknown'));
  } finally { await act(async()=>root.render(null));client.clear(); }
});

test("season PIR ranks averages numerically, including zero, negatives and unavailable data", async () => {
  const { default: Page } = await vite.ssrLoadModule('/src/pages/SeasonStatsPage.jsx');
  const { MinutesContext } = await vite.ssrLoadModule('/src/timing/context.js');
  const client = new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['season-stats','26/27'], [
    {player_id:'positive',player_name:'Positive',gp:2,pir:5},
    {player_id:'negative',player_name:'Negative',gp:2,pir:-7},
    {player_id:'zero',player_name:'Zero',gp:1,pir:0},
    {player_id:'unknown',player_name:'Unknown',gp:1},
  ]);
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},
      React.createElement(MinutesContext.Provider,{value:{games:{},averages:{},seasons:{"26/27":{averages:{}}}}},
        React.createElement(MemoryRouter,null,React.createElement(Page))))));
    const heading = [...container.querySelectorAll('h2')].find(el=>el.textContent==='Performance index rating');
    const card = heading.parentElement.parentElement.parentElement;
    assert.match(card.textContent,/2\.5/);
    assert.match(card.textContent,/-3\.5/);
    assert.match(card.textContent,/0\.0/);
    assert.doesNotMatch(card.textContent,/Unknown/);
    assert.ok(card.textContent.indexOf('Positive')<card.textContent.indexOf('Zero'));
    assert.ok(card.textContent.indexOf('Zero')<card.textContent.indexOf('Negative'));
    await click(card.querySelector('button'));
    const dialog=container.querySelector('dialog');
    assert.ok(dialog.textContent.indexOf('Negative')<dialog.textContent.indexOf('Unknown'));
    assert.match(dialog.textContent,/—/);
  } finally { await act(async()=>root.render(null)); client.clear(); }
});

test("season plus/minus ranks per-game averages and lists unknown values last", async () => {
  const { default: Page } = await vite.ssrLoadModule('/src/pages/SeasonStatsPage.jsx');
  const { MinutesContext } = await vite.ssrLoadModule('/src/timing/context.js');
  const client = new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['season-stats','26/27'], [
    {player_id:'positive',player_name:'Positive',gp:2},
    {player_id:'negative',player_name:'Negative',gp:2},
    {player_id:'zero',player_name:'Zero',gp:1},
    {player_id:'unknown',player_name:'Unknown',gp:1},
  ]);
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},
      React.createElement(MinutesContext.Provider,{value:{games:{},averages:{},seasons:{"26/27":{averages:{},plusMinusTotals:{positive:5,negative:-7,zero:0}}}}},React.createElement(MemoryRouter,null,React.createElement(Page))))));
    const heading = [...container.querySelectorAll('h2')].find(el=>el.textContent==='+/-');
    const card = heading.parentElement.parentElement.parentElement;
    assert.match(card.textContent,/\+2\.5/);
    assert.match(card.textContent,/-3\.5/);
    assert.match(card.textContent,/0\.0/);
    assert.doesNotMatch(card.textContent,/Unknown/);
    assert.ok(card.textContent.indexOf('Positive') < card.textContent.indexOf('Zero'));
    assert.ok(card.textContent.indexOf('Zero') < card.textContent.indexOf('Negative'));
    await click(card.querySelector('button'));
    const dialog = container.querySelector('dialog');
    assert.ok(dialog.textContent.indexOf('Negative') < dialog.textContent.indexOf('Unknown'));
    assert.match(dialog.textContent,/—/);
  } finally { await act(async()=>root.render(null)); client.clear(); }
});

test("player game dialog filters recorded quarters and overtime across stats, shooting and shot map", async () => {
  const full = {game_id:"quarters",opponent_name:"Quarter opponent",points:5,two_made:1,three_made:1,
    two_miss:1,shots:[{type:"TWO_MADE",shot_x:1,shot_y:2},{type:"THREE_MADE",shot_x:3,shot_y:4}],
    periods:[
      {period:1,points:2,rebounds:1,assists:0,two_made:1,two_miss:0,shots:[{type:"TWO_MADE",shot_x:1,shot_y:2}]},
      {period:2,points:0,rebounds:0,assists:1,two_made:0,two_miss:1,shots:[]},
      {period:5,points:3,rebounds:0,assists:0,three_made:1,shots:[{type:"THREE_MADE",shot_x:3,shot_y:4}]},
    ]};
  renderClient.setQueryData(['games'],[]);
  try {
    await render('/src/components/PlayerGameLog.jsx',{playerId:'quarter-player',playerName:'Shooter',games:[full]},'quarter-log');
    await click(container.querySelector('button[aria-haspopup="dialog"]'));
    const dialog = container.querySelector('dialog');
    const controls = dialog.querySelector('[aria-label="Filter by period"]');
    assert.ok(controls);
    assert.deepEqual([...controls.querySelectorAll('button')].map(b=>b.textContent),['All periods','Q1','Q2','OT1']);
    const choose=async label=>click([...controls.querySelectorAll('button')].find(b=>b.textContent===label));
    await choose('Q1');
    assert.match(dialog.textContent,/Points2/);
    assert.match(dialog.textContent,/Field goals1\/1 \(100%\)/);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length,1);
    assert.equal([...controls.querySelectorAll('[aria-pressed="true"]')][0].textContent,'Q1');
    await choose('Q2');
    assert.match(dialog.textContent,/Points0/); assert.match(dialog.textContent,/Assists1/);
    assert.match(dialog.textContent,/Field goals0\/1 \(0%\)/);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length,0);
    await choose('OT1'); assert.match(dialog.textContent,/Points3/);
    await choose('All periods'); assert.match(dialog.textContent,/Points5/);
    assert.equal(dialog.querySelectorAll('[style*="left:"]').length,2);
  } finally { await act(async()=>root.render(null)); }
});

test("player game dialog hides quarter filtering when no recorded period breakdown exists", async () => {
  renderClient.setQueryData(['games'],[]);
  try {
    await render('/src/components/PlayerGameLog.jsx',{playerId:'legacy-player',playerName:'Shooter',games:[{game_id:'legacy-quarter',opponent_name:'Legacy',points:8,periods:[]}]},'legacy-quarter-log');
    await click(container.querySelector('button[aria-haspopup="dialog"]'));
    const dialog=container.querySelector('dialog');
    assert.equal(dialog.querySelector('[aria-label="Filter by period"]'),null);
    assert.match(dialog.textContent,/Points8/);
  } finally { await act(async()=>root.render(null)); }
});

test("season stats fallback is explicit, manual empty season persists and ranking dialogs close on change",async()=>{
  const {default:Page}=await vite.ssrLoadModule('/src/pages/SeasonStatsPage.jsx');
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['season-stats','26/27'],[{player_id:'zero',gp:0}]);
  client.setQueryData(['season-stats','25/26'],[{player_id:'old',player_name:'Previous Player',gp:2,pts:30}]);
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},React.createElement(MemoryRouter,null,React.createElement(Page)))));
    assert.match(container.textContent,/No stats available for 26\/27. Showing 25\/26/);
    assert.match(container.textContent,/Previous Player/);
    assert.equal(container.querySelector('select').value,'25/26');
    await click([...container.querySelectorAll('button')].find(b=>b.textContent==='See all'));
    assert.ok(container.querySelector('dialog'));
    await act(async()=>{const select=container.querySelector('select');select.value='26/27';select.dispatchEvent(new window.Event('change',{bubbles:true}));});
    assert.equal(container.querySelector('dialog'),null);
    assert.match(container.textContent,/No stats available for this season/);
    assert.doesNotMatch(container.textContent,/Previous Player|Showing 25\/26/);
    assert.equal(container.querySelector('select').value,'26/27');
  } finally {await act(async()=>root.render(null));client.clear();}
});

test("player page follows team-wide season, filters all summaries and games, and preserves player identity when empty",async()=>{
  const {MemoryRouter,Routes,Route}=await import('react-router-dom');
  const {default:Page}=await vite.ssrLoadModule('/src/pages/PlayerDetailsPage.jsx');
  const {MinutesContext}=await vite.ssrLoadModule('/src/timing/context.js');
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['season-stats','26/27'],[{player_id:'teammate',gp:1}]);
  client.setQueryData(['season-stats','25/26'],[{player_id:'p',gp:2}]);
  client.setQueryData(['games'],[]);
  client.setQueryData(['player-details','p','26/27'],{player:{id:'p',name:'Identity'},averages:{},games:[]});
  client.setQueryData(['player-details','p','25/26'],{player:{id:'p',name:'Identity'},averages:{ppg:12},games:[{game_id:'old',opponent_name:'Past Opponent',two_made:6,two_miss:2,shots:[{type:'TWO_MADE',shot_x:2,shot_y:3}]}]});
  const timing={games:{},averages:{p:9999},seasons:{'26/27':{averages:{}},'25/26':{averages:{p:600}}}};
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},React.createElement(MinutesContext.Provider,{value:timing},React.createElement(MemoryRouter,{initialEntries:['/players/p']},React.createElement(Routes,null,React.createElement(Route,{path:'/players/:playerId',element:React.createElement(Page)})))))));
    assert.match(container.textContent,/Showing season 26\/27/);
    assert.match(container.textContent,/No player stats available for this season/);
    assert.match(container.textContent,/Identity/);assert.doesNotMatch(container.textContent,/Past Opponent|166:39/);
    await act(async()=>{const select=container.querySelector('select');select.value='25/26';select.dispatchEvent(new window.Event('change',{bubbles:true}));});
    assert.match(container.textContent,/Showing season 25\/26/);
    assert.match(container.textContent,/Past Opponent/);assert.match(container.textContent,/6\/8 \(75%\)/);
    assert.match(container.textContent,/10:00/);assert.doesNotMatch(container.textContent,/166:39/);
    assert.equal(container.querySelectorAll('[style*="left:"]').length,1);
    await click(container.querySelector('button[aria-haspopup="dialog"]'));
    assert.ok(container.querySelector('dialog'));
    await act(async()=>{const select=container.querySelector('select');select.value='26/27';select.dispatchEvent(new window.Event('change',{bubbles:true}));});
    assert.equal(container.querySelector('dialog'),null);assert.equal(container.querySelectorAll('[style*="left:"]').length,0);
  } finally {await act(async()=>root.render(null));client.clear();}
});

test("season MPG and plus/minus ignore unavailable timing in another season",async()=>{
  const {default:Provider}=await vite.ssrLoadModule('/src/timing/MinutesProvider.jsx');
  const {useMinutes}=await vite.ssrLoadModule('/src/timing/context.js');
  function Probe(){const timing=useMinutes('26/27');return React.createElement('output',null,JSON.stringify({minutes:timing.averages.p,plusMinus:timing.plusMinusTotals.p}));}
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  const player={player_id:'p',points:3};
  const current={...game,id:'timing-current',season:'26/27',opponent_score:0};
  const previous={...game,id:'timing-previous',season:'25/26'};
  client.setQueryData(['games'],[current,previous]);
  client.setQueryData(['game-details',current.id],{game:current,players:[player],events:[{type:'THREE_MADE',period:1,clock_sec_remaining:500},{type:'PERIOD_END',period:4,clock_sec_remaining:0}],lineupEvents:[{player_id:'p',type:'SUB_IN',period:1,clock_sec_remaining:600}]});
  client.setQueryData(['game-details',previous.id],{game:previous,players:[player],events:[],lineupEvents:[]});
  try {
    await act(async()=>renderInEnglish(React.createElement(QueryClientProvider,{client},React.createElement(Provider,null,React.createElement(Probe)))));
    assert.deepEqual(JSON.parse(container.querySelector('output').textContent),{minutes:2400,plusMinus:3});
  } finally {await act(async()=>root.render(null));client.clear();}
});


test("compact momentum renders a linear filled area, two background bands and a right-hand scale", async () => {
  const points = buildMomentumPoints([
    { type: "THREE_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "OPP_TWO_MADE", period: 2, clock_sec_remaining: 400 },
    { type: "OPP_THREE_MADE", period: 3, clock_sec_remaining: 300 },
    { type: "TWO_MADE", period: 5, clock_sec_remaining: 20 },
  ]);
  await render("/src/components/MomentumChart.jsx", { momentumPoints: points, opponentName: "Visitors" });
  assert.match(container.textContent, /Scoring momentum/);
  assert.match(container.textContent, /Afeka College/);
  assert.match(container.textContent, /OT1/);
  const curves = container.querySelectorAll(".recharts-area-area");
  assert.equal(curves.length, 1);
  assert.match(curves[0].getAttribute("d"), /L/);
  assert.doesNotMatch(curves[0].getAttribute("d"), /NaN|Infinity/);
  const gradients = container.querySelectorAll("linearGradient");
  assert.equal(gradients.length, 1);
  for (const gradient of gradients) {
    assert.equal(gradient.getAttribute("gradientUnits"), "userSpaceOnUse");
    assert.ok(gradient.querySelector('stop[stop-color="var(--momentum-team)"]'));
    assert.ok(gradient.querySelector('stop[stop-color="var(--momentum-opponent)"]'));
  }
  const chart = container.querySelector('.recharts-surface[role="img"]');
  assert.ok(chart);
  assert.equal(chart.hasAttribute('tabindex'), false);
  await act(async () => {
    chart.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true, clientX: 150, clientY: 70 }));
    chart.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 150, clientY: 70 }));
  });
  assert.equal(container.querySelector('.recharts-tooltip-wrapper'), null);
  assert.equal(container.querySelector('time'), null);
  assert.equal(container.querySelectorAll('.recharts-reference-area').length, 2);
  assert.equal(container.querySelectorAll('.recharts-reference-line line[stroke-dasharray]').length, 0);
});

test("quarter scores show home and away period totals with overtime and tied quarters", async () => {
  const periodScores = [
    { period: 1, home: 34, away: 28 }, { period: 2, home: 12, away: 28 },
    { period: 3, home: 16, away: 27 }, { period: 4, home: 33, away: 21 },
    { period: 5, home: 6, away: 6 },
  ];
  await render('/src/components/QuarterScores.jsx', { periodScores, regulationPeriods: 4, homeTeamName: 'Afeka', awayTeamName: 'Visitors' });
  assert.equal(container.querySelector('table').dir, 'rtl');
  assert.deepEqual([...container.querySelectorAll('thead th')].map(cell => cell.textContent), ['Q1', 'Q2', 'Q3', 'Q4', 'OT1']);
  const rows = container.querySelectorAll('tbody tr');
  assert.equal(rows[0].getAttribute('aria-label'), 'Afeka College');
  assert.equal(rows[1].getAttribute('aria-label'), 'Visitors');
  assert.deepEqual([...rows[0].cells].map(cell => cell.textContent), ['34', '12', '16', '33', '6']);
  assert.deepEqual([...rows[1].cells].map(cell => cell.textContent), ['28', '28', '27', '21', '6']);
  assert.deepEqual([...rows[0].cells].map(cell => cell.classList.contains('font-bold')), [true, false, false, true, false]);
  assert.deepEqual([...rows[1].cells].map(cell => cell.classList.contains('font-bold')), [false, true, true, false, false]);
});

test("momentum shows an empty state without scoring and retains tied finishes", async () => {
  await render("/src/components/MomentumChart.jsx", { momentumPoints: buildMomentumPoints([]), opponentName: "Visitors" });
  assert.match(container.textContent, /No scoring events recorded/);
  assert.equal(container.querySelector(".recharts-area-curve"), null);
  await render("/src/components/GameDetails.jsx", { game, players: [], events: [
    { type: "TWO_MADE", period: 1, clock_sec_remaining: 500 },
    { type: "OPP_TWO_MADE", period: 1, clock_sec_remaining: 400 },
  ] });
  assert.ok(container.querySelector(".momentum-plot"));
});

test("summary team tab compares largest leads and scoring runs and marks incomplete history unavailable", async () => {
  const plays = ['OPP_THREE_MADE','TWO_MADE','THREE_MADE','OPP_TWO_MADE','OPP_TWO_MADE','THREE_MADE'].map((type,index) => ({
    id:index,type,period:1,clock_sec_remaining:600-index,
  }));
  const recordedGame = {...game,team_score:8,opponent_score:7};
  const teamStats = teamStatsFromEvents(recordedGame,plays);
  await render('/src/components/GameDetails.jsx',{game:recordedGame,events:plays,teamStats},'lead-stats');
  await click([...container.querySelectorAll('[role="tab"]')].find(button => button.textContent==='Team Stats'));
  const panel = container.querySelector('[role="tabpanel"]:not([hidden])');
  const lead = panel.querySelector('[data-stat="largest_lead"]');
  const run = panel.querySelector('[data-stat="max_scoring_run"]');
  assert.deepEqual([...lead.querySelectorAll('span[dir="ltr"]')].map(node => node.textContent),['3','2']);
  assert.deepEqual([...run.querySelectorAll('span[dir="ltr"]')].map(node => node.textContent),['4','5']);
  assert.match(lead.textContent,/Largest lead/);
  assert.match(run.textContent,/Most points in a row/);
  assert.ok(lead.querySelector('[aria-hidden="true"]'));
  await render('/src/components/TeamStats.jsx',{stats:teamStats,game:recordedGame,events:plays.filter(event=>!event.type.startsWith('OPP_')),opponentName:game.opponent_name},'missing-scoring-stats');
  for (const key of ['largest_lead','max_scoring_run']) {
    const row = container.querySelector(`[data-stat="${key}"]`);
    assert.equal(row.querySelectorAll('[title="Not recorded"]').length,2);
    assert.equal(row.querySelector('[aria-hidden="true"]'),null);
  }
  const {default:TeamStats} = await vite.ssrLoadModule('/src/components/TeamStats.jsx');
  await act(async () => root.render(React.createElement(PreferencesContext.Provider,{value:{language:'he',theme:'light'}},
    React.createElement(TeamStats,{stats:teamStats,game:recordedGame,events:plays,opponentName:game.opponent_name}))));
  assert.match(container.querySelector('[data-stat="largest_lead"]').textContent,/יתרון שיא/);
  assert.match(container.querySelector('[data-stat="max_scoring_run"]').textContent,/רצף נקודות מרבי/);
});

test("team stats display zero counts and preserve unavailable shooting attempts", async () => {
  await render("/src/components/TeamStats.jsx", {opponentName:"Visitors",stats:{afeka:{points:60,assists:3,rebounds:0,two:{made:5,attempts:10,percentage:50}},opponent:{points:50,assists:2,rebounds:null,two:{made:4,attempts:null,percentage:null}}}});
  assert.equal(container.querySelector('[data-stat="points"]'),null);
  const comparison=container.querySelector('[data-stat="assists"]');
  assert.equal(comparison.querySelectorAll('[aria-hidden="true"] span').length,2);
  const rebounds=container.querySelector('[data-stat="rebounds"]');
  assert.deepEqual([...rebounds.querySelectorAll('span[dir="ltr"]')].map(node => node.textContent), ['0', '0']);
  assert.ok(rebounds.querySelector('[aria-hidden="true"]'));
  assert.equal(rebounds.querySelector('[title="Not recorded"]'),null);
  const shooting = container.querySelector('[data-stat="two"]');
  assert.match(shooting.textContent,/5\/10/);
  assert.match(shooting.textContent,/4\/—/);
  assert.equal(shooting.querySelectorAll('[role="img"]').length,2);
  assert.equal(shooting.querySelector('circle[pathLength]').getAttribute("stroke-dasharray"),"50 50");
  assert.equal(shooting.querySelectorAll('circle[pathLength]').length,1,"unknown opponent percentage has no filled ring");
  assert.equal(container.querySelector('[data-stat="two.attempts"]'),null);
  assert.ok(comparison.querySelector('.h-2\\.5'),"comparison bars use thicker sizing");
});

test("game shot map combines player shots, filters makes and misses, and normalizes opponent shots", async () => {
  const shots=[
    {type:"TWO_MADE",shot_x:0,shot_y:0,player_remote_id:"one"},
    {type:"THREE_MISS",shot_x:10,shot_y:5,player_remote_id:"two"},
    {type:"OPP_THREE_MADE",shot_x:9,shot_y:4},
    {type:"TWO_MADE",shot_x:null,shot_y:2},
    {type:"THREE_MADE",shot_x:40,shot_y:5},
    {type:"FT_MADE",shot_x:7,shot_y:4},
  ];
  await render("/src/components/GameShotMap.jsx", {shots,opponentName:"Visitors"});
  const count=()=>container.querySelectorAll('[style*="left:"]').length;
  assert.equal(count(),2);
  const button=label=>[...container.querySelectorAll("button")].find(button=>button.textContent===label);
  await click(button("Makes"));assert.equal(count(),1);
  await click(button("Misses"));assert.equal(count(),1);
  await click(button("Visitors"));assert.equal(count(),1);
  await click(button("Makes"));assert.equal(count(),1,"opponent makes are drawn as makes");
  await click(button("Misses"));assert.equal(count(),0);
  await render("/src/components/GameShotMap.jsx", {shots:[],opponentName:"Visitors"},"no-locations");
  assert.match(container.textContent,/No shot locations recorded/);
});


test("zone map uses all attempts, supports team changes and empty states", async () => {
  await render("/src/components/GameShotMap.jsx", { shots: [
    {type:"TWO_MADE",shot_x:7.5,shot_y:1.575},
    {type:"TWO_MISS",shot_x:7.5,shot_y:1.575},
    {type:"OPP_TWO_MADE",shot_x:7.5,shot_y:1.575},
  ], opponentName:"Visitors" }, "zone-interactions");
  const button = label => [...container.querySelectorAll("button")].find(node => node.textContent === label);
  await click(button("Makes"));
  await click(button("Zones"));
  assert.equal(container.querySelectorAll("[data-zone]").length, 12);
  assert.equal(container.querySelectorAll(".zone-stat-label").length, 10, "narrow corners use separate readable callouts");
  assert.equal(container.querySelectorAll("svg text").length, 0, "labels do not shrink with SVG coordinates");
  const cornerCallout = [...container.querySelectorAll("button")].find(node => node.textContent.includes("Left corner three"));
  await click(cornerCallout);
  assert.match(container.querySelector('[aria-live="polite"]').textContent, /Left corner three/);
  assert.match(container.querySelector('[data-zone="rim"]').getAttribute("aria-label"), /50%, 1\/2/);
  assert.equal(button("Makes"), undefined);
  await click(button("Shots"));
  assert.equal(button("Makes").getAttribute("aria-pressed"), "true");
  await click(button("Visitors"));
  await click(button("Zones"));
  assert.match(container.querySelector('[data-zone="rim"]').getAttribute("aria-label"), /100%, 1\/1/);
  await render("/src/components/ShotMap.jsx", { shots: [] }, "empty-zones");
  await click(button("Zones"));
  assert.equal(container.querySelectorAll("[data-zone]").length, 12);
  assert.match(container.querySelector('[data-zone="rim"]').getAttribute("aria-label"), /—, 0\/0/);
  assert.match(container.textContent, /No shot locations recorded/);
});

test("zone hover follows court coordinates even when a masked three-point ray is the event target", async () => {
  await render("/src/components/ShotMap.jsx", { shots: [] }, "zone-hit-testing");
  await click([...container.querySelectorAll("button")].find(node => node.textContent === "Zones"));
  const svg = container.querySelector("svg.zone-map");
  svg.getBoundingClientRect = () => ({left:40, top:60, width:300, height:280});
  const { shotZones } = await import("../src/utils/shotZones.js");
  const maskedRay = container.querySelector('[data-zone="three-1"] path');
  for (const zone of shotZones) {
    await act(async () => maskedRay.dispatchEvent(new window.MouseEvent("pointermove", {
      bubbles:true, clientX:40 + zone.anchor[0] * 20, clientY:60 + zone.anchor[1] * 20,
    })));
    assert.equal(container.querySelector(".zone-map-region-active").dataset.zone, zone.id, zone.label);
  }
  await act(async () => maskedRay.dispatchEvent(new window.MouseEvent("pointerdown", {
    bubbles:true, clientX:190, clientY:140,
  })));
  assert.equal(container.querySelector(".zone-map-region-active").dataset.zone, "paint");
  await act(async () => svg.dispatchEvent(new window.MouseEvent("pointerout", {bubbles:true})));
  assert.equal(container.querySelector(".zone-map-region-active"), null);
  const rim = container.querySelector('[data-zone="rim"]');
  await act(async () => rim.dispatchEvent(new window.FocusEvent("focusin", {bubbles:true})));
  assert.equal(container.querySelector(".zone-map-region-active").dataset.zone, "rim", "keyboard focus still highlights zones");
});

test("live summary updates preserve the selected tab and allow zero-event games", async () => {
  const live = {...game, status:'LIVE', current_period:1, clock_sec_remaining:600,
    is_clock_running:false, server_now:100000, last_recorder_contact_at:100000, received_at:Date.now()};
  const props = {game:live,players:[],events:[],lineupEvents:[],shots:[],teamStats:teamStatsFromEvents(live,[])};
  await render('/src/components/GameDetails.jsx',props,'live-update');
  assert.match(container.textContent,/LIVE/);
  await click([...container.querySelectorAll('[role="tab"]')].find(node=>node.textContent==='Play by Play'));
  await render('/src/components/GameDetails.jsx',{...props,game:{...live,team_score:2},events:[events[1]]},'live-update');
  assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent,'Play by Play');
  assert.match(container.textContent,/First Player/);
  await render('/src/components/GameDetails.jsx',{...props,game:{...live,status:'FINISHED',team_score:2},events:[events[1]]},'live-update');
  assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent,'Play by Play');
  assert.match(container.textContent,/FINAL/);
});

test("live scoreboard clock follows confirmed controls and shots, and on-court dots follow substitutions", async () => {
  const players = Array.from({length:6}, (_, index) => ({player_id:String(index+1),player_name:`Live Player ${index+1}`,defensive_rebounds:0,offensive_rebounds:0}));
  let live = {...game,status:'LIVE',current_period:1,clock_sec_remaining:600,is_clock_running:false,
    server_now:100000,last_recorder_contact_at:100000,received_at:Date.now()};
  let lineupEvents = players.slice(0,5).map(player => ({player_id:player.player_id,type:'SUB_IN',period:1,clock_sec_remaining:600}));
  const update = () => render('/src/components/GameDetails.jsx',{game:live,players,events:[],lineupEvents,teamStats:teamStatsFromEvents(live,[])},'live-indicators');
  await update();
  const clock = () => container.querySelector('.game-result .live-clock');
  const activeNames = () => [...container.querySelectorAll('tbody button')].filter(button => button.querySelector('.live-dot')).map(button => button.querySelector('bdi').textContent);
  assert.equal(clock().querySelector('.live-clock-time').textContent,'10:00');
  assert.match(clock().textContent,/Paused/);
  assert.ok(container.querySelector('.game-result').parentElement.querySelector('[title="LIVE"] .live-dot'));
  assert.equal(activeNames().length,5);
  for (const [remaining,running] of [[599,true],[575,false],[575,true],[562,true],[548,true]]) {
    live = {...live,clock_sec_remaining:remaining,is_clock_running:running};
    await update();
    assert.equal(clock().querySelector('.live-clock-time').textContent,`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`);
    assert.match(clock().textContent,running ? /Running/ : /Paused/);
  }
  lineupEvents = [...lineupEvents,
    {player_id:'1',type:'SUB_OUT',period:1,clock_sec_remaining:530,created_at:1},
    {player_id:'6',type:'SUB_IN',period:1,clock_sec_remaining:530,created_at:2}];
  await update();
  assert.deepEqual(activeNames(),['Live Player 2','Live Player 3','Live Player 4','Live Player 5','Live Player 6']);
  live = {...live,status:'FINISHED'};
  await update();
  assert.equal(container.querySelectorAll('.live-dot').length,0);
  assert.equal(clock(),null);
});
