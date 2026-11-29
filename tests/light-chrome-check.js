// Light themes: the status colors, the "dry" note, the Sun & Moon arc, the Stocks previous-close line, Tempo's cycle
// text, the page dots and the Picture caption must all be readable. Measured on the real pixels of the page, so a
// translucent tile over a texture or a gradient counts as drawn. Text needs 4.5:1; lines and dots 3:1.
// Run with: node tests/light-chrome-check.js   (needs Playwright + Chromium)
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { root, until, makeDataDir, startServer, runSuite, fixtures } = require("./pw-helper");

const LIGHT = ["light", "kitchen-table", "family-planner", "minimal", "newspaper", "mid-century", "japandi", "nordic"];
const NOW = "2026-11-19T12:00:00";      // noon in the browser's own time zone, so the sun is up whatever the machine's zone is
const FREEZE = "(() => { const R = Date, T = new R(" + JSON.stringify(NOW) + ").getTime(); class FD extends R { constructor(...a) { if (a.length === 0) super(T); else super(...a); } static now() { return T; } } window.Date = FD; })();\n";

// in the page: a pixel sampler over a picture of the page, and the contrast of a CSS color over a pixel
async function sampler(shot) {
  const img = new Image(); img.src = shot; await img.decode();
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = (x, y) => Array.from(g.getImageData(Math.round(x), Math.round(y), 1, 1).data).slice(0, 3);
  const lin = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
  const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const rgb = c => { const m = (String(c).match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);      // "none" draws nothing
    return { c: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 }; };
  const over = (css, under, extra = 1) => { const { c, a } = rgb(css); const k = a * extra; return [0, 1, 2].map(i => c[i] * k + under[i] * (1 - k)); };
  window.__m = { px, ratio, rgb, over };
}
const probe = (fn, arg) => async page => { const shot = "data:image/png;base64," + (await page.screenshot()).toString("base64"); await page.evaluate(sampler, shot); return page.evaluate(fn, arg); };

async function main() {
  await runSuite("light-chrome-check", async ({ openContext, onCleanup }) => {
    const data = makeDataDir("light-chrome", { setup(dir, cfg) {
      cfg.modules.tiles.settings.items.push({ id: "lab_img", type: "image", settings: { url: "https://pics.lab.invalid/coffee-cake.jpg", caption: "Coffee cake" } });
      const main = cfg.modules.pages.settings.items.find(p => p.id === "main");
      main.slots = [{ id: "c1", mod: "lab_img", x: 0, y: 0, w: 18, h: 12 }].concat(main.slots.slice(0, 4).map((s, i) => Object.assign({}, s, { x: 20 + i * 6, y: 0, w: 6, h: 6 })));
      main.slots.push({ id: "c9", mod: "lab_img", x: 0, y: 14, w: 6, h: 6 });
      cfg.modules.pages.settings.items.push({ id: "second", name: "Second", slots: [] });
    } });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, demoTime: NOW });
    await ctx.addInitScript(FREEZE);
    await ctx.route(u => new URL(u).host === "pics.lab.invalid", r => r.fulfill({ contentType: "image/jpeg", body: fs.readFileSync(path.join(root, "demo", "fixtures", "food", "coffee-cake.jpg")) }));
    const fail = [], seen = {};
    const solo = async (theme, type, w, h) => {
      const page = await ctx.newPage();
      await page.goto(srv.base + "/dash/content?preview=1&still=1&solo=" + type + "&w=" + w + "&h=" + h + "&theme=builtin-" + theme, { waitUntil: "load" });
      await until(() => page.evaluate(() => { const c = document.querySelector("[data-type]:not(.tc)"); return c && !c.hidden && c.clientWidth > 0; }), type, 10000);
      await page.addStyleTag({ content: "#hint,#gear,#dots{display:none!important}" });
      await page.waitForTimeout(900);
      return page;
    };
    for (const theme of LIGHT) {
      // status colors against the tile as drawn
      let page = await solo(theme, "week", 48, 12);
      let r = await probe(() => {
        const card = document.querySelector("[data-type]"), b = card.getBoundingClientRect(), bg = __m.px(b.right - 16, b.bottom - 16), cs = getComputedStyle(card);
        return ["--ok", "--info", "--warn", "--bad"].map(v => [v, __m.ratio(__m.over(cs.getPropertyValue(v).trim().startsWith("#") ? (n => "rgb(" + [n >> 16, (n >> 8) & 255, n & 255].join(",") + ")")(parseInt(cs.getPropertyValue(v).trim().slice(1), 16)) : cs.getPropertyValue(v), bg), bg)]);
      })(page);
      for (const [v, x] of r) { seen[v] = (seen[v] || 0) + 1; if (x < 4.5) fail.push(theme + " " + v + " " + x.toFixed(2) + " (needs 4.5)"); }
      await page.close();
      // the "dry" note: no box, readable text (the real class, put in the weather tile)
      page = await solo(theme, "weather", 14, 8);
      r = await probe(() => {
        const card = document.querySelector("[data-type]"), p = document.createElement("span"); p.className = "pill dry"; p.textContent = "Dry for the next 12 hours"; card.appendChild(p);
        const cs = getComputedStyle(p), b = card.getBoundingClientRect(), bg = __m.px(b.left + 16, b.top + 16);
        return { bg: cs.backgroundColor, ratio: __m.ratio(__m.over(cs.color, bg), bg) };
      })(page);
      seen.dry = (seen.dry || 0) + 1; if (r.bg !== "rgba(0, 0, 0, 0)") fail.push(theme + " dry note has a box: " + r.bg);
      await page.close();
      // Sun & Moon arc, horizon and sun
      page = await solo(theme, "sunmoon", 12, 8);
      r = await probe(() => {
        const card = document.querySelector("[data-type]"), b = card.getBoundingClientRect(), bg = __m.px(b.right - 16, b.bottom - 16), out = {};
        for (const [k, sel] of [["sa", ".arc path"], ["sd", ".arc circle"]]) { const el = card.querySelector(sel); if (el) { const cs = getComputedStyle(el); out[k] = __m.ratio(__m.over(cs.stroke, bg), bg); } }
        return out;
      })(page);
      for (const k of ["sa", "sd"]) { seen["sun " + k] = (seen["sun " + k] || 0) + (r[k] != null ? 1 : 0); if (r[k] != null && r[k] < 3) fail.push(theme + " Sun & Moon " + k + " " + r[k].toFixed(2) + " (needs 3)"); }
      await page.close();
      // Stocks previous-close line
      page = await solo(theme, "stocks", 12, 10);
      r = await probe(() => {
        const card = document.querySelector("[data-type]"), b = card.getBoundingClientRect(), bg = __m.px(b.right - 16, b.bottom - 16), el = card.querySelector("svg line");
        return el ? __m.ratio(__m.over(getComputedStyle(el).stroke, bg), bg) : null;
      })(page);
      seen.stocks = (seen.stocks || 0) + (r != null ? 1 : 0); if (r != null && r < 3) fail.push(theme + " Stocks previous-close line " + r.toFixed(2) + " (needs 3)");
      await page.close();
      // Tempo's cycle text (the real classes, put in the tile)
      page = await solo(theme, "tempo", 14, 10);
      r = await probe(() => {
        const card = document.querySelector("[data-type]"), d = document.createElement("div"); d.className = "tcyc"; d.innerHTML = '<span class="b">Blue</span><span class="w">White</span><span class="r">Red</span>'; card.appendChild(d);
        const bb = card.getBoundingClientRect(), bg = __m.px(bb.left + 16, bb.top + 16);
        return ["b", "w", "r"].map(k => [k, __m.ratio(__m.over(getComputedStyle(d.querySelector("." + k)).color, bg), bg)]);
      })(page);
      for (const [k, x] of r) { seen["tempo " + k] = (seen["tempo " + k] || 0) + 1; if (x < 4.5) fail.push(theme + " Tempo ." + k + " " + x.toFixed(2) + " (needs 4.5)"); }
      await page.close();
      // page dots and stack dots on the page, Picture caption on its picture
      page = await ctx.newPage();
      await page.goto(srv.base + "/dash/content?still=1&theme=builtin-" + theme, { waitUntil: "load" });
      await until(() => page.evaluate(() => document.querySelectorAll("#dots i").length > 1 && !!document.querySelector(".m-img .cap")), "dots and caption", 15000);
      await page.addStyleTag({ content: "#hint{display:none!important}" });
      await page.waitForTimeout(1500);
      if (process.env.LC_SHOT) await page.screenshot({ path: process.env.LC_SHOT + "-" + theme + ".png" });
      r = await probe(() => {
        const dots = [...document.querySelectorAll("#dots i")], out = {};
        const at = el => { const b = el.getBoundingClientRect(); return __m.px(b.left + b.width / 2, b.top - 10); };      // the page color just above the dot
        out.dots = dots.map(d => { const bg = at(d); return __m.ratio(__m.over(getComputedStyle(d).backgroundColor, bg), bg); });
        const cap = document.querySelector(".m-img .cap"), b = cap.getBoundingClientRect(), under = __m.px(b.left + 16, b.bottom - 6);
        out.cap = __m.ratio(__m.over(getComputedStyle(cap).color, under), under);
        return out;
      })(page);
      seen.dots = (seen.dots || 0) + r.dots.length; r.dots.forEach((x, i) => { if (x < 3) fail.push(theme + " page dot " + i + " " + x.toFixed(2) + " (needs 3)"); });
      seen.caption = (seen.caption || 0) + 1; if (r.cap < 4.5) fail.push(theme + " Picture caption " + r.cap.toFixed(2) + " (needs 4.5)");
      await page.close();
    }
    for (const k of ["--ok", "--info", "--warn", "--bad", "dry", "sun sa", "tempo b", "dots", "caption"]) assert.ok(seen[k] >= LIGHT.length, "the check never measured " + k);
    assert.ok(seen.stocks >= LIGHT.length && seen["sun sd"] >= LIGHT.length, "the Stocks line and the sun were not drawn (" + seen.stocks + ", " + seen["sun sd"] + ")");
    assert.deepEqual(fail, [], "hard to see on a light theme:\n  " + fail.join("\n  "));
    console.log("✓ status colors, the dry note, Sun & Moon, Stocks, Tempo, page dots and the Picture caption are readable on " + LIGHT.length + " light themes");
  });
}
main().catch(e => { console.error(e); process.exitCode = 1; });
