// A tile's CSS can react to data-room (World clocks stack its rows in a narrow, tall box), so the fitter must set data-room
// BEFORE it fits the content. Resizing a box across a room threshold used to fit against the previous size's room and leave
// the tile overflowing. Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/room-order-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { makeDataDir, startServer, runSuite } = require("./pw-helper");

const PLACES = ["London, Europe/London", "Tokyo, Asia/Tokyo", "Sydney, Australia/Sydney", "Paris, Europe/Paris", "Denver, America/Denver", "Cairo, Africa/Cairo", "Lima, America/Lima", "Oslo, Europe/Oslo"];

async function main() {
  const ok = await runSuite("room-order-check", async ({ openContext, onCleanup }) => {
    const data = makeDataDir("room", { setup: (dir, cfg) => {
      cfg.modules.tiles.settings.items.push({ id: "world1", type: "worldclock", settings: { places: PLACES } });
      cfg.modules.pages.settings.items = [{ id: "main", name: "Main", on: true, cols: 48, slots: [{ id: "w1", x: 0, y: 0, w: 10, h: 16, mod: "world1" }] }];
    } });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, trace: false });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
    await page.waitForSelector(".slot > .card.m-world");
    const out = await page.evaluate(async () => {
      const el = document.querySelector(".slot > .card.m-world"), sl = el.parentNode, bad = [];
      sl.style.cssText += ";position:fixed;left:0;top:0;z-index:9;";
      const wait = () => new Promise(r => setTimeout(r, 300));
      const state = () => ({ room: el.dataset.room || "", cls: ["wide", "tall", "big"].filter(k => el.classList.contains("ad-" + k)).join(" "), over: el.scrollHeight > el.clientHeight + 1,
        shown: [...el.querySelectorAll(".wc")].filter(x => !x.classList.contains("cut") && getComputedStyle(x).display !== "none").length });
      // box sizes in pixels, each step crossing the "tall" threshold (height / width >= 1.2) one way or the other
      const steps = [[400, 300], [200, 260], [400, 300], [200, 330], [320, 200], [200, 320], [260, 340], [900, 300], [900, 90], [150, 500], [400, 300]];
      for (const [w, h] of steps) {
        sl.style.width = w + "px"; sl.style.height = h + "px"; await wait();
        const real = state();
        el.removeAttribute("data-room"); roomFor(el); cardFit(el); const settled = state();      // a fit from scratch: what the box should show
        if (real.over && !settled.over) bad.push(w + "x" + h + ": overflows after the resize (" + real.room + ", " + real.shown + " rows) but not in a fresh fit");
        if (real.cls !== real.room) bad.push(w + "x" + h + ": shape classes '" + real.cls + "' differ from data-room '" + real.room + "'");
        if (real.room !== settled.room || real.shown !== settled.shown) bad.push(w + "x" + h + ": resize fit " + JSON.stringify(real) + " differs from a fresh fit " + JSON.stringify(settled));
      }
      return bad;
    });
    assert.deepEqual(out, [], "fitted against a stale data-room:\n" + out.join("\n"));
    // the shared drawing pieces render in the real page, in a wide/shallow and a tall/narrow box, with the theme's track color
    const drawn = await page.evaluate(() => {
      const bad = [], pieces = { ring: DRAWLIB.ring(.4), arc: DRAWLIB.arc(.4), bar: DRAWLIB.bar({ min: 0, max: 10, from: 2, to: 7, now: 5 }), dots: DRAWLIB.dots(5, { cols: 5, rows: 3 }), lane: DRAWLIB.lane({ from: 0, to: 24, blocks: [[8, 10], [13, 15]], now: 9 }) };
      for (const [w, h] of [[600, 40], [40, 600], [200, 200]]) for (const k in pieces) {
        const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:" + w + "px;height:" + h + "px"; box.innerHTML = pieces[k]; document.body.appendChild(box);
        const sv = box.firstChild, r = sv.getBoundingClientRect(), tr = sv.querySelector("path,line,circle");
        if (!(r.width > 0 && r.height > 0 && r.width <= w + 1 && r.height <= h + 1)) bad.push(k + " in " + w + "x" + h + " is " + r.width + "x" + r.height);
        if (!tr || !/--track/.test(tr.getAttribute("stroke") || "")) bad.push(k + " draws its first element without the track color");
        if (sv.querySelectorAll("*").length > DRAWLIB.BUDGET[k] - 1) bad.push(k + " is over its node budget");
        box.remove();
      }
      return bad;
    });
    assert.deepEqual(drawn, [], "drawing pieces:\n" + drawn.join("\n"));
    assert.deepEqual(errors, [], "page errors:\n" + errors.join("\n"));
    console.log("room-order-check: ok");
  });
  process.exit(ok === false ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
