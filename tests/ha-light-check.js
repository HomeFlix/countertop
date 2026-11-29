// The Home and Sensor tiles' controls must be readable on every light theme: toggles, − / + buttons, chips, buttons and
// the text on the accent. It draws the tiles against a stand-in Home Assistant (tests/fake_ha.py --extras), takes a
// picture of the page and measures the real pixels, so a translucent tile over a texture or a gradient counts as drawn.
//   text 4.5:1 (3:1 when it is 24px or larger); a toggle against the tile 3:1.
// Run with: node tests/ha-light-check.js   (needs Playwright + Chromium)
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, startFakeHA, runSuite } = require("./pw-helper");

const LIGHT = ["light", "kitchen-table", "family-planner", "minimal", "newspaper", "mid-century", "japandi", "nordic"];
const DARK = [];       // dark themes are untouched by this fix and not measured here

// runs in the page: measures every control it finds in the picture (a data URL of the page)
async function measure(shot) {
  const img = new Image(); img.src = shot; await img.decode();
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = (x, y) => Array.from(g.getImageData(Math.round(x), Math.round(y), 1, 1).data).slice(0, 3);
  const lin = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
  const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const over = (c, under) => { const m = c.match(/[\d.]+/g).map(Number), a = m.length > 3 ? m[3] : 1; return [0, 1, 2].map(i => m[i] * a + under[i] * (1 - a)); };
  const out = [];
  const sels = [".tg", ".tg.on", ".step button", ".cbtn", ".cbtn.on", ".chip", ".chip.on", ".run", ".msg.ask"];
  for (const sel of sels) {
    for (const el of document.querySelectorAll("[data-type=ha] " + sel + ",[data-type=hasensor] " + sel)) {
      if (sel === ".tg" && el.classList.contains("on") || sel === ".cbtn" && el.classList.contains("on") || sel === ".chip" && el.classList.contains("on")) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const my = r.top + r.height / 2, rec = { sel, text: (el.textContent || "").trim().slice(0, 14) };
      if (sel.startsWith(".tg")) {
        const track = px(sel === ".tg" ? r.right - 4 : r.left + 4, my), card = px(r.left - 6, my);
        rec.kind = "toggle"; rec.ratio = ratio(track, card);
      } else {
        const fill = px(r.left + 4, my), cs = getComputedStyle(el);
        rec.kind = "text"; rec.ratio = ratio(over(cs.color, fill), fill); rec.big = parseFloat(cs.fontSize) >= 24;
      }
      out.push(rec);
    }
  }
  return out;
}

async function main() {
  await runSuite("ha-light-check", async ({ openContext, onCleanup }) => {
    const ha = await startFakeHA({ extras: true });
    onCleanup(() => ha.stop());
    const data = makeDataDir("ha-light", {
      setup(dir, cfg) {
        const srcFile = path.join(dir, "sources.json");
        const sources = fs.existsSync(srcFile) ? JSON.parse(fs.readFileSync(srcFile, "utf8")) : {};
        sources.homeassistant = [{ id: "ha1", name: "Home", url: ha.url, token: "countertop-test" }];
        fs.writeFileSync(srcFile, JSON.stringify(sources));
        const m = cfg.modules;
        m.tiles.settings.items.push(
          { id: "lab_ha", type: "ha", settings: { src: "ha1", entities: ["light.kitchen", "switch.fountain", "scene.movie_night", "vacuum.robot", "media_player.living_room", "climate.living_room", "sensor.outside_temperature", "alarm_control_panel.home", "lock.front_door"] } },
          { id: "lab_sensor", type: "hasensor", settings: { src: "ha1", entity: "sensor.outside_temperature", control: "climate.living_room" } });
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [{ id: "c1", mod: "lab_ha", x: 0, y: 0, w: 26, h: 32 }, { id: "c2", mod: "lab_sensor", x: 27, y: 0, w: 20, h: 20 }];
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 } });
    const failures = [], seen = {};
    for (const theme of LIGHT.concat(DARK)) {
      const page = await ctx.newPage();
      await page.goto(srv.base + "/dash/content?still=1&theme=builtin-" + theme, { waitUntil: "load" });
      await until(() => page.evaluate(() => document.querySelectorAll("[data-type=ha] .hr").length >= 8 && !!document.querySelector("[data-type=hasensor] .step")), theme + " tiles", 15000);
      await page.addStyleTag({ content: "#hint,#gear,#dots{display:none!important}" });
      await page.waitForTimeout(600);
      const shot = "data:image/png;base64," + (await page.screenshot()).toString("base64");
      const res = await page.evaluate(measure, shot);
      for (const r of res) {
        seen[r.sel] = (seen[r.sel] || 0) + 1;
        const need = r.kind === "toggle" ? 3 : r.big ? 3 : 4.5;
        if (r.ratio < need) failures.push(theme + " " + r.sel + (r.text ? " “" + r.text + "”" : "") + " " + r.ratio.toFixed(2) + " (needs " + need + ")");
      }
      await page.close();
    }
    for (const sel of [".tg", ".tg.on", ".step button", ".cbtn", ".chip", ".run"]) assert.ok(seen[sel] >= LIGHT.length, "the check never drew " + sel + " (" + (seen[sel] || 0) + ")");
    assert.deepEqual(failures, [], "controls that are hard to see:\n  " + failures.join("\n  "));
    console.log("✓ Home and Sensor controls are readable on " + LIGHT.length + " light themes (" + Object.entries(seen).map(([k, v]) => k + " ×" + v).join(", ") + ")");
  });
}
main().catch(e => { console.error(e); process.exitCode = 1; });
