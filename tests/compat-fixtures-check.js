// Old files still open: the v0.8.3 layout export and theme export in tests/fixtures/compat/v0.8.3 are read by this build's
// import code (libParse, libRead, themeRead) in Controls. The settings file half of the check is tests/test_compat_fixtures.py.
// A layout made before a box kept its portrait place, its left-off flag and its text size (no p, loff or ts) must open too.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/compat-fixtures-check.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

const DIR = path.join(__dirname, "fixtures", "compat", "v0.8.3");
const read = name => fs.readFileSync(path.join(DIR, name), "utf8");

async function main() {
  await runSuite("compat-fixtures-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("compat");
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 900 }, useFixtures: true, label: "compat" });
    const errors = [];
    const ctl = await ctx.newPage();
    watchErrors(ctl, errors, { prefix: "ctl" });
    await ctl.goto(srv.base + "/control");
    await until(() => ctl.evaluate(() => typeof libParse === "function" && typeof libRead === "function" && typeof themeRead === "function" && typeof DEFS === "object"), "Controls");

    const files = { layout: read("layout.countertop"), theme: read("theme.countertop") };
    const r = await ctl.evaluate(({ layout, theme }) => {
      const out = {};
      const j = libParse(layout);
      const got = libRead(j);
      out.kind = j.countertop;
      out.name = got.name;
      out.skipped = got.skipped;
      out.boxes = got.boxes.map(b => ({
        x: b.x, y: b.y, w: b.w, h: b.h, every: b.every || null, loff: !!b.loff, p: b.p || null, ts: b.ts || null,
        tiles: b.tiles.map(t => ({ type: t.type, settings: t.settings })),
      }));
      // the same file without the box fields added in v0.8.3 (and without the look): opens with the same boxes
      const old = JSON.parse(layout);
      delete old.look;
      old.pages[0].boxes.forEach(b => { delete b.p; delete b.loff; delete b.ts; });
      const oldGot = libRead(old);
      out.oldBoxes = oldGot.boxes.map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h, types: b.tiles.map(t => t.type) }));
      out.oldExtras = oldGot.boxes.map(b => ({ p: !!b.p, loff: !!b.loff, ts: !!b.ts }));
      // a theme file
      const tj = libParse(theme);
      const th = themeRead(tj);
      out.themeKind = tj.countertop;
      out.theme = { name: th.name, values: th.values };
      // a theme made after icons became a theme setting keeps its recommendation; a value no theme may hold (Follow theme is a person's setting) is dropped
      const withIcons = themeRead(Object.assign(JSON.parse(theme), { values: Object.assign(JSON.parse(theme).values, { icons: "Line" }) }));
      const badIcons = themeRead(Object.assign(JSON.parse(theme), { values: Object.assign(JSON.parse(theme).values, { icons: "Follow theme" }) }));
      out.icons = { old: th.values.icons, kept: withIcons.values.icons, bad: badIcons.values.icons };
      // the same for the family of tile styles: absent in an old theme (so Standard, today's look), kept when valid, dropped when not
      const withFam = themeRead(Object.assign(JSON.parse(theme), { values: Object.assign(JSON.parse(theme).values, { tileStyle: "Instrument" }) }));
      const badFam = themeRead(Object.assign(JSON.parse(theme), { values: Object.assign(JSON.parse(theme).values, { tileStyle: "Follow theme" }) }));
      out.family = { old: th.values.tileStyle, kept: withFam.values.tileStyle, bad: badFam.values.tileStyle };
      return out;
    }, files);

    assert.equal(r.kind, "layout");
    assert.equal(r.name, "Morning table");
    assert.deepEqual(r.skipped, [], "every tile type in the v0.8.3 layout is still in this build");
    assert.equal(r.boxes.length, 3);
    assert.deepEqual(r.boxes[0], {
      x: 0, y: 0, w: 24, h: 16, every: null, loff: false, p: { x: 0, y: 0, w: 32, h: 12 }, ts: 1.2,
      tiles: [{ type: "clock", settings: { style: "Serif", align: "Left" } }],
    });
    assert.deepEqual(r.boxes[1].p, { off: true }, "a box left off the portrait screen stays off");
    assert.equal(r.boxes[1].tiles[0].type, "weather");
    assert.equal(r.boxes[2].every, 60, "a stack keeps its rotation time");
    assert.equal(r.boxes[2].loff, true, "a box left off the landscape screen stays off");
    assert.deepEqual(r.boxes[2].tiles.map(t => t.type), ["week", "nexthours"]);
    assert.deepEqual(r.boxes[2].p, { x: 4, y: 12, w: 24, h: 20 });

    assert.deepEqual(r.oldBoxes, [
      { x: 0, y: 0, w: 24, h: 16, types: ["clock"] },
      { x: 24, y: 0, w: 24, h: 16, types: ["weather"] },
      { x: 0, y: 16, w: 48, h: 16, types: ["week", "nexthours"] },
    ], "a file without the newer box fields opens as it always did");
    assert.deepEqual(r.oldExtras, [{ p: false, loff: false, ts: false }, { p: false, loff: false, ts: false }, { p: false, loff: false, ts: false }]);

    assert.equal(r.themeKind, "theme");
    assert.equal(r.theme.name, "Oak morning");
    assert.equal(r.theme.values.mode, "Light");
    assert.equal(r.theme.values.accent, "#d98c3f");
    assert.equal(r.theme.values.bgColor, "#f4ecde");
    assert.equal(r.theme.values.textColor, "#3b2a1a");
    assert.equal(r.theme.values.tiles, "See-through");
    assert.equal(r.theme.values.opacity, 70);
    assert.deepEqual(r.icons, { old: undefined, kept: "Line", bad: undefined }, "a v0.8.3 theme has no icon recommendation (so it follows the default, color emoji); new ones keep it");
    assert.deepEqual(r.family, { old: undefined, kept: "Instrument", bad: undefined }, "a v0.8.3 theme has no tile style family (so Standard); new ones keep a valid one");
    console.log("✓ the v0.8.3 layout and theme files open with their boxes, places, rotation and colors");
    assert.deepEqual(errors, [], "page errors");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
