import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { MemoryRouter, useNavigate } from "react-router-dom";

test("navigation hides only on narrow game details and reveals on upward scroll or keyboard navigation", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(document.documentElement, "scrollHeight", { value: 3000 });
  let narrow = true;
  const widthListeners = new Set();
  window.matchMedia = () => ({ matches: narrow,
    addEventListener: (_, listener) => widthListeners.add(listener),
    removeEventListener: (_, listener) => widthListeners.delete(listener) });
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const container = document.getElementById("root");
  const root = createRoot(container);
  let navigate;
  try {
    const { default: BottomNav } = await vite.ssrLoadModule("/src/navigation/BottomNav.jsx");
    const { PreferencesContext } = await vite.ssrLoadModule("/src/preferences/context.js");
    function View() {
      navigate = useNavigate();
      return React.createElement(BottomNav);
    }
    await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: ["/games/one"] },
      React.createElement(PreferencesContext.Provider, { value: { language: "en" } }, React.createElement(View)))));
    const hidden = () => container.querySelector("nav").getAttribute("aria-hidden") === "true";
    const scroll = async y => act(async () => { window.scrollY = y; window.dispatchEvent(new window.Event("scroll")); });
    const resize = async value => act(async () => { narrow = value; widthListeners.forEach(listener => listener()); });
    assert.equal(hidden(), false);
    await scroll(16);
    assert.equal(hidden(), false, "visible near top");
    await scroll(20);
    await scroll(23);
    assert.equal(hidden(), false, "ignore movements below 8px");
    await scroll(24);
    assert.equal(hidden(), true, "accumulated downward movement hides nav");
    assert.ok([...container.querySelectorAll("a")].every(link => link.tabIndex === -1));
    await scroll(21);
    assert.equal(hidden(), true);
    await scroll(16);
    assert.equal(hidden(), false);
    await scroll(100);
    assert.equal(hidden(), true);
    await scroll(92);
    assert.equal(hidden(), false, "8px upward shows nav away from page top");
    await scroll(110);
    assert.equal(hidden(), true);
    await act(async () => window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Tab" })));
    assert.equal(hidden(), false, "Tab restores navigation before focus moves");
    await act(async () => container.querySelector("a").focus());
    await scroll(150);
    assert.equal(hidden(), false, "focused navigation stays visible");
    container.querySelector("a").blur();
    await scroll(180);
    assert.equal(hidden(), true);
    await resize(false);
    assert.equal(hidden(), false, "desktop resize reveals navigation");
    await scroll(240);
    assert.equal(hidden(), false);
    await resize(true);
    await scroll(260);
    assert.equal(hidden(), true);
    await act(async () => navigate("/games/two"));
    assert.equal(hidden(), false, "changing games resets visibility");
    for (const path of ["/", "/games", "/players", "/season", "/league"]) {
      await act(async () => navigate(path));
      await scroll(window.scrollY + 30);
      assert.equal(hidden(), false, `navigation stays visible on ${path}`);
    }
    await act(async () => navigate("/games/one"));
    await scroll(500);
    assert.equal(hidden(), true);
    await scroll(-20);
    assert.equal(hidden(), false, "top overscroll shows nav");
    await scroll(0);
    assert.equal(hidden(), false, "bounce does not hide nav");
    await scroll(3000);
    assert.equal(hidden(), true);
    await scroll(3000 - 5);
    assert.equal(hidden(), true, "bottom overscroll does not reveal nav");
    await scroll(3000 - window.innerHeight - 8);
    assert.equal(hidden(), false, "upward movement from page bottom reveals nav");
  } finally {
    await act(async () => root.unmount());
    assert.equal(widthListeners.size, 0);
    await vite.close();
    dom.window.close();
  }
});
