// The Rain radar tile's look-ahead: with fake radar pictures of rain drifting east, the tile adds faded "Forecast ·
// estimate" frames that carry the rain further east, and the "Look ahead: Off" setting takes them away again.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/radar-forecast-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { sleep, until, makeDataDir, startServer, runSuite } = require("./pw-helper");

const HOST = "https://radar.test";
const LAT = 39.7047, LON = -105.0814;                                 // the demo home
const HX = (LON + 180) / 360 * 256 * 128, HY = (0.5 - Math.log((1 + Math.sin(LAT * Math.PI / 180)) / (1 - Math.sin(LAT * Math.PI / 180))) / (4 * Math.PI)) * 256 * 128;

async function main() {
  await runSuite("radar-forecast-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("radar");
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());

    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 800 }, useFixtures: true, label: "radar" });
    const cors = { "access-control-allow-origin": "*" };
    await ctx.route("https://tile.openstreetmap.org/**", r => r.fulfill({ contentType: "image/svg+xml", headers: cors, body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>' }));
    // eight pictures, ten minutes apart, the rain moving 12 map pixels (zoom 7) east each time
    await ctx.route(HOST + "/**", r => {
      const m = new URL(r.request().url()).pathname.match(/^\/f(\d)\/256\/(\d+)\/(\d+)\/(\d+)\//);
      const [i, , tx, ty] = m.slice(1).map(Number);
      const cx = HX + (i - 7) * 12 - tx * 256, cy = HY - ty * 256;
      r.fulfill({ contentType: "image/svg+xml", headers: cors, body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="' + cx + '" cy="' + cy + '" r="45" fill="#2a8cff"/></svg>' });
    });
    const now = Math.floor(Date.now() / 1000);
    // the demo fixtures answer /radar from this (as the README screenshots do)
    await ctx.addInitScript(r => { window.__DEMO_RADAR = r; }, { host: HOST, nowcast: [], error: null, past: Array.from({ length: 8 }, (_, i) => ({ time: now - (7 - i) * 600, path: "/f" + i })) });

    const errors = [];
    const page = await ctx.newPage();
    watchErrors(page, errors, { prefix: "radar" });
    await page.goto(srv.base + "/dash/content?preview=1&solo=radar&still=0", { waitUntil: "load" });
    const label = () => page.locator(".v-radar .rtime").innerText();
    const shared = () => page.evaluate(() => { const f = document.querySelector(".v-radar .frames").lastElementChild; return { t: f.style.transform, o: f.style.opacity }; });

    // the estimate shows up: a "Forecast … estimate" label, with the picture moved east (right) and not up or down
    let seen = null;
    await until(async () => {
      const t = await label();
      if (!/^Forecast .*estimate$/.test(t)) return false;
      seen = await shared();
      return /translate\(\d+px, ?0px\)/.test(seen.t) && +seen.o > 0;
    }, "an estimated forecast frame", 20000);
    const dx = +seen.t.match(/translate\((\d+)px/)[1];
    // 12 zoom-7 pixels = 24 screen pixels at the default zoom 8, per ten-minute step; three steps at most
    assert.ok([24, 48, 72].some(x => Math.abs(dx - x) <= 8), "forecast moved the rain " + dx + "px, expected about 24, 48 or 72");
    console.log("✓ look-ahead adds estimated, faded forecast frames that move the rain the way it was heading (" + dx + "px)");

    // all three forecast steps get played
    const steps = new Set();
    await until(async () => { const s = await shared(); if (+s.o > 0) steps.add(s.t); return steps.size >= 3; }, "three forecast steps", 20000);
    console.log("✓ plays 30 minutes of forecast frames");

    // Look ahead: Off removes them
    await page.evaluate(() => { const v = document.querySelector(".v-radar").parentElement._v; v.s.lookahead = "Off"; v.mapKey = null; v.show(); });
    await sleep(500);
    const labels = new Set();
    for (let i = 0; i < 25; i++) { labels.add(await label()); await sleep(300); }
    assert.ok(![...labels].some(t => /Forecast|estimate/.test(t)), "forecast still shown with Look ahead off: " + [...labels].join(" | "));
    assert.equal(await page.locator(".v-radar .frames > div").count(), 8, "only the eight past pictures remain");
    console.log("✓ Look ahead: Off shows only the past pictures");

    assert.deepEqual(errors, []);
  });
}

main().catch(e => { console.error(e); process.exit(1); });
