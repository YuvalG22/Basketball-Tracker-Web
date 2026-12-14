import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("compact scoreboard follows scroll visibility, live updates and game completion", async () => {
  const dom = new JSDOM('<div id="scoreboard"></div><div id="root"></div>', { url: "http://localhost" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let notify, observed, disconnected = false;
  globalThis.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe(target) { observed = target; }
    disconnect() { disconnected = true; }
  };
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const container = document.getElementById("root");
  const root = createRoot(container);
  try {
    const { StickyGameHeader, default: GameScoreboard } = await vite.ssrLoadModule("/src/components/GameScoreboard.jsx");
    const { PreferencesContext } = await vite.ssrLoadModule("/src/preferences/context.js");
    const scoreboardRef = { current: document.getElementById("scoreboard") };
    const game = { status: "LIVE", is_home_game: true, current_period: 2, quarters_count: 4, clock_sec_remaining: 300,
      last_recorder_contact_at: Date.now(), server_now: Date.now(), received_at: Date.now(), is_clock_running: true };
    const render = async (updates = {}, score = 25, events = []) => act(async () => root.render(
      React.createElement(PreferencesContext.Provider, { value: { language: "en" } },
        React.createElement(StickyGameHeader, { scoreboardRef, game: { ...game, ...updates },
          awayTeamName: updates.is_home_game === false ? "Afeka" : "Visitors",
          homeTeamName: updates.is_home_game === false ? "Visitors" : "Afeka", awayScore: 21, homeScore: score, events })),
    ));
    const scroll = async (isIntersecting, bottom) => act(async () => notify([{ isIntersecting, boundingClientRect: { bottom } }]));
    const bar = () => container.querySelector('[role="region"]');

    await render();
    assert.equal(observed, scoreboardRef.current);
    assert.equal(bar(), null, "no duplicate scoreboard before scrolling");
    await scroll(false, 900);
    assert.equal(bar(), null, "a scoreboard below the viewport does not activate the compact bar");
    await scroll(true, 20);
    assert.equal(bar(), null, "the full scoreboard is still visible");
    await scroll(false, -1);
    assert.ok(bar(), "show compact scoreboard once the full scoreboard leaves the top");
    assert.match(bar().textContent, /Visitors/);
    assert.match(bar().textContent, /21 - 25/);
    assert.equal(bar().querySelector(".live-clock-time").textContent, "5:00");
    const fouls = [
      { type: "PF", period: 2 }, { type: "TECH_PLAYER", period: 2 }, { type: "OPP_PF", period: 2 },
      { type: "TECH_COACH", period: 2 }, { type: "OPP_TECH_BENCH", period: 2 },
      { type: "OPP_PF", period: 2, is_deleted: true }, { type: "PF", period: 1 },
    ];
    const foulDots = () => [...bar().querySelectorAll('[role="img"][aria-label*="Team fouls"]')];
    await render({}, 25, fouls);
    assert.equal(foulDots().length, 0, "compact header omits foul indicators");
    assert.doesNotMatch(bar().textContent, /Running|Paused|Live updates interrupted/);
    await render({ is_home_game: false }, 25, fouls);
    assert.equal(foulDots().length, 0);
    await render({ last_recorder_contact_at: 1 }, 25, fouls);
    assert.doesNotMatch(bar().textContent, /Live updates interrupted/);
    assert.equal(bar().querySelector(".live-clock-time").textContent, "5:00");
    await render({ clock_sec_remaining: 278, current_period: 5 }, 28, fouls);
    assert.match(bar().textContent, /21 - 28/);
    assert.match(bar().textContent, /OT1/);
    assert.equal(bar().querySelector(".live-clock-time").textContent, "4:38");
    assert.equal(foulDots().length, 0);
    await render({ status: "FINISHED" }, 30);
    assert.equal(bar().querySelector(".live-clock"), null);
    assert.match(bar().textContent, /21 - 30.*FINAL/);
    await scroll(true, 40);
    assert.equal(bar(), null, "scrolling back restores the full scoreboard without a second bar");
    for (const language of ["en", "he"]) {
      await act(async () => root.render(React.createElement(PreferencesContext.Provider, { value: { language } },
        React.createElement(GameScoreboard, { game: { ...game, last_recorder_contact_at: 1 },
          awayTeamName: "Visitors", homeTeamName: "Afeka", awayScore: 21, homeScore: 25, events: fouls }))));
      const dots = [...container.querySelectorAll('[role="img"][title]')];
      assert.deepEqual(dots.map(dot => dot.querySelectorAll(".bg-danger").length), [1, 2], "full scoreboard preserves foul dots");
      assert.doesNotMatch(container.textContent, /Live updates interrupted|העדכונים החיים הופסקו/);
      assert.equal(container.querySelector(".live-clock-time").textContent, "5:00");
      const longName = language === "he" ? "שם קבוצה ארוך במיוחד לבדיקה" : "A particularly long visiting team name";
      await act(async () => root.render(React.createElement(PreferencesContext.Provider, { value: { language } },
        React.createElement(GameScoreboard, { compact: true, game,
          awayTeamName: longName, homeTeamName: "Afeka", awayScore: 121, homeScore: 125, events: fouls }))));
      assert.equal(container.querySelector(".truncate").getAttribute("title"), longName);
      assert.equal(container.querySelector(".truncate").textContent, longName);
      assert.equal(container.querySelectorAll('[role="img"][title]').length, 0);
      assert.match(container.textContent, /121 - 125/);
      assert.equal(container.querySelector(".live-clock-time").textContent, "5:00");
    }
  } finally {
    await act(async () => root.unmount());
    assert.ok(disconnected, "stop observing when leaving the page");
    await vite.close();
    dom.window.close();
    delete globalThis.IntersectionObserver;
  }
});
