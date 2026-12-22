import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("player game card keeps team scores aligned and links field-goal rows to map markers", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  const root = createRoot(document.getElementById("root"));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { PlayerGameDialog } = await vite.ssrLoadModule("/src/components/PlayerGameLog.jsx");
    const { PreferencesContext } = await vite.ssrLoadModule("/src/preferences/context.js");
    const base = { player_remote_id: "p1", period: 1, clock_sec_remaining: 450, shot_x: 5, shot_y: 6, team_score_at_event: 12, opponent_score_at_event: 9 };
    const events = [
      { ...base, id: "miss", type: "THREE_MISS", clock_sec_remaining: 420 },
      { ...base, id: "make", type: "TWO_MADE" },
      { ...base, id: "ft", type: "FT_MADE" },
      { ...base, id: "other", type: "TWO_MADE", player_remote_id: "p2" },
      { ...base, id: "opponent", type: "OPP_TWO_MADE", player_remote_id: "p1" },
      { ...base, id: "deleted", type: "TWO_MISS", is_deleted: true },
      { ...base, id: "overtime", type: "THREE_MADE", period: 5, clock_sec_remaining: 65 },
      { ...base, id: "no-location", type: "TWO_MISS", period: 5, shot_x: null, shot_y: null, clock_sec_remaining: null, team_score_at_event: null, opponent_score_at_event: null },
    ];
    const game = { game_id: "g1", opponent_name: "Visitors", team_score: 80, opponent_score: 72,
      periods: [{ period: 1 }, { period: 5 }] };
    client.setQueryData(["game-details", "g1"], { liveEvents: events });
    const render = async (language, home) => act(async () => root.render(
      React.createElement(QueryClientProvider, { client },
        React.createElement(PreferencesContext.Provider, { value: { language } },
          React.createElement(PlayerGameDialog, { game: { ...game, is_home_game: home }, playerId: "p1", playerName: "Player", onClose() {} }))),
    ));
    const click = async node => act(async () => node.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    const rows = () => [...document.querySelectorAll("[data-shot-row]")];
    for (const language of ["en", "he"]) for (const home of [true, false]) {
      await render(language, home);
      const heading = document.querySelector("[data-player-game-score]");
      assert.equal(heading.dir, language === "he" ? "rtl" : "ltr");
      assert.equal(heading.firstElementChild.dataset.teamSide, "home");
      assert.equal(heading.querySelector('[data-team-side="home"] > div').textContent, home ? "80" : "72");
      assert.equal(heading.querySelector('[data-team-side="away"] > div').textContent, home ? "72" : "80");
      assert.match(heading.querySelector(`[data-team-side="${home ? "away" : "home"}"]`).textContent, /Visitors/);
      const score = rows()[0].querySelector('[aria-label]');
      assert.equal(score.dir, language === "he" ? "rtl" : "ltr");
      assert.equal(score.querySelector('[data-team-side="home"]').textContent, home ? "12" : "9");
    }
    await render("en", true);
    assert.deepEqual(rows().map(row => row.dataset.shotRow), ["make", "miss", "overtime", "no-location"]);
    assert.match(rows()[0].textContent, /2PT made.*Q1.*7:30/);
    assert.match(rows()[1].textContent, /3PT missed.*Q1.*7:00/);
    assert.match(rows()[2].textContent, /OT1.*1:05/);
    assert.match(rows()[3].textContent, /—/);
    const marker = id => document.querySelector(`[data-shot-id="${id}"]`);
    assert.equal(document.querySelectorAll("[data-shot-id]").length, 3, "unlocated shots stay in the list only");
    await click([...document.querySelectorAll("button")].find(button => button.textContent === "Makes"));
    assert.equal(marker("miss"), null);
    await act(async () => rows()[1].dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true })));
    assert.equal(marker("miss").dataset.highlighted, "true", "hover reveals a missed shot even with Makes selected");
    assert.equal(marker("make").style.opacity, "0.35");
    await act(async () => rows()[1].dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true })));
    assert.equal(marker("miss"), null, "leaving the row restores the shot filter");
    await act(async () => rows()[0].focus());
    assert.equal(marker("make").dataset.highlighted, "true", "keyboard focus highlights the shot");
    await act(async () => rows()[0].blur());
    await click(rows()[2]);
    assert.equal(marker("overtime").dataset.highlighted, "true", "tap highlights the shot");
    await click([...document.querySelectorAll("button")].find(button => button.textContent === "Q1"));
    assert.deepEqual(rows().map(row => row.dataset.shotRow), ["make", "miss"]);
    assert.equal(document.querySelector('[data-highlighted="true"]'), null, "period changes clear hidden selections");
    await act(async () => client.setQueryData(["game-details", "g1"], {
      game: { team_score: 3, opponent_score: 3 },
      liveEvents: [
        { ...base, id: "basket", type: "TWO_MADE", clock_sec_remaining: 500, team_score_at_event: 99 },
        { ...base, id: "free-throw", type: "FT_MADE", clock_sec_remaining: 490 },
        { ...base, id: "visitors", type: "OPP_THREE_MADE", clock_sec_remaining: 480 },
        { ...base, id: "miss-without-score", type: "TWO_MISS", clock_sec_remaining: 470, team_score_at_event: null, opponent_score_at_event: null },
      ],
    }));
    await render("en", true);
    const missScore = document.querySelector('[data-shot-row="miss-without-score"] [aria-label="Score"]');
    assert.equal(missScore.querySelector('[data-team-side="home"]').textContent, "3", "miss scores include preceding field goals and free throws");
    assert.equal(missScore.querySelector('[data-team-side="away"]').textContent, "3", "opponent scoring contributes to the score");
    assert.equal(document.querySelector('[data-shot-row="basket"] [data-team-side="home"]').textContent, "2", "complete feeds correct stale snapshots");
  } finally {
    await act(async () => root.unmount());
    client.clear();
    await vite.close();
    dom.window.close();
  }
});
