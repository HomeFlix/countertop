// With Settings → Icons set to "No emoji" or "Simple symbols", the buttons and map markers that are the thing itself
// (play, pause, previous, next, refresh, the plane and Space station markers) must still show something, and Sun & Moon
// must name sunrise and sunset once. It draws Home, Sensor, Sun & Moon, Space station and Planes against a stand-in Home
// Assistant (tests/fake_ha.py --extras) and looks for a button or marker with nothing in it.
// Run with: node tests/icons-off-check.js   (needs Playwright + Chromium)
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, startFakeHA, runSuite } = require("./pw-helper");

const MODES = ["Emoji", "No emoji", "Simple symbols", "Line"];
const hasInk = el => !!(el.textContent || "").replace(/[\s︎️]/g, "") || !!el.querySelector("svg,img,canvas");
const blanks = () => [
  ...[...document.querySelectorAll("[data-type=ha] .cbtn,[data-type=hasensor] .cbtn")].map(e => ["button " + (e.dataset.act || "?"), e]),
  ...[...document.querySelectorAll("[data-type=iss] .iss")].map(e => ["Space station marker", e]),
  ...[...document.querySelectorAll("[data-type=planes] .pl > span")].map(e => ["plane marker", e]),
].filter(([, e]) => !((e.textContent || "").replace(/[\s︎️]/g, "") || e.querySelector("svg,img,canvas"))).map(([n]) => n);

async function main() {
  await runSuite("icons-off-check", async ({ openContext, onCleanup }) => {
    const ha = await startFakeHA({ extras: true });
    onCleanup(() => ha.stop());
    const failures = [], seen = {};
    for (const mode of MODES) {
      const data = makeDataDir("icons-off", { setup(dir, cfg) {
        const srcFile = path.join(dir, "sources.json");
        const sources = fs.existsSync(srcFile) ? JSON.parse(fs.readFileSync(srcFile, "utf8")) : {};
        sources.homeassistant = [{ id: "ha1", name: "Home", url: ha.url, token: "countertop-test" }];
        fs.writeFileSync(srcFile, JSON.stringify(sources));
        const m = cfg.modules; m.general.settings.emoji = mode;
        m.tiles.settings.items.push(
          { id: "t_ha", type: "ha", settings: { src: "ha1", entities: ["media_player.living_room", "vacuum.robot", "vacuum.garage_bot", "sensor.outside_temperature", "scene.movie_night"] } },
          { id: "t_sensor", type: "hasensor", settings: { src: "ha1", entity: "sensor.outside_temperature", control: "climate.living_room" } });
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [{ id: "c1", mod: "t_ha", x: 0, y: 0, w: 22, h: 26 }, { id: "c2", mod: "t_sensor", x: 23, y: 0, w: 12, h: 14 }];
      } });
      const srv = await startServer(data);
      onCleanup(() => srv.stop());
      // Home and Sensor: the real Home Assistant feed (no demo data)
      const live = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 } });
      const page = await live.newPage();
      await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
      await page.waitForTimeout(4000); if (process.env.ICONS_DEBUG) console.log(await page.evaluate(() => [...document.querySelectorAll("[data-type=ha],[data-type=hasensor]")].map(e => e.dataset.type + ": " + e.innerText.replace(/\n/g, " | ").slice(0, 300)).join("\n")));
      await until(() => page.evaluate(() => document.querySelectorAll("[data-type=ha] .cbtn").length >= 6), mode + " Home buttons", 15000);
      await page.waitForTimeout(800);
      (await page.evaluate(`(${blanks})()`)).forEach(b => failures.push(mode + ": blank " + b));
      seen[mode] = await page.evaluate(() => document.querySelectorAll("[data-type=ha] .cbtn,[data-type=hasensor] .cbtn").length);
      await live.close();
      // Sun & Moon, Space station and Planes: each tile with its example data
      const demo = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true });
      await demo.route("**/iss", r => r.fulfill({ contentType: "application/json", body: JSON.stringify({ lat: 20, lon: 10, alt: 420, speed: 27600, track: [] }) }));
      const solo = async (type, w, h, ready) => {
        const p = await demo.newPage();
        await p.goto(srv.base + "/dash/content?preview=1&still=1&solo=" + type + "&w=" + w + "&h=" + h, { waitUntil: "load" });
        await until(() => p.evaluate(ready), mode + " " + type, 10000); await p.waitForTimeout(600);
        return p;
      };
      let p = await solo("sunmoon", 12, 8, () => !!document.querySelector("[data-type=sunmoon] .rs"));
      const sun = await p.evaluate(() => document.querySelector("[data-type=sunmoon] .rs").innerText.replace(/\s+/g, " ").trim());
      if (mode !== "Emoji") {
        const words = sun.replace(/\d+:\d+ [AP]M/g, "|");
        for (const w of ["Sunrise", "Sunset"]) { const n = (words.match(new RegExp(w, "g")) || []).length; if (n !== 1) failures.push(mode + ": Sun & Moon says " + w + " " + n + " times: " + JSON.stringify(sun)); }
      }
      p = await solo("iss", 20, 14, () => !!document.querySelector("[data-type=iss] .iss"));
      (await p.evaluate(`(${blanks})()`)).forEach(b => failures.push(mode + ": blank " + b));
      p = await solo("planes", 16, 12, () => document.querySelectorAll("[data-type=planes] .pl").length > 0);
      (await p.evaluate(`(${blanks})()`)).forEach(b => failures.push(mode + ": blank " + b));
      await demo.close(); await srv.stop();
    }
    assert.ok(seen["No emoji"] >= 6, "the check drew too few buttons to mean anything: " + JSON.stringify(seen));
    assert.deepEqual(failures, [], "controls or markers with nothing in them:\n  " + failures.join("\n  "));
    console.log("✓ buttons and map markers stay visible with Emoji, No emoji and Simple symbols (" + JSON.stringify(seen) + " buttons drawn)");
  });
}
main().catch(e => { console.error(e); process.exitCode = 1; });
