// A layout shared from Controls keeps everything a box says about itself: its place on a portrait screen (or that it is
// left off one), a box left off the landscape screen, its text size, a stack of tiles that take turns, and its tiles'
// own settings. Packs a layout, sends it through a share code and a file, opens it, installs it, and compares. A file
// made before those were saved (just x, y, w, h and tiles) still opens as it always did.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/layout-roundtrip-check.js
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");
const fs = require("node:fs");

async function main() {
  await runSuite("layout-roundtrip-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("roundtrip");
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 900 }, useFixtures: true, label: "roundtrip" });
    const errors = [];
    const ctl = await ctx.newPage();
    watchErrors(ctl, errors, { prefix: "ctl" });
    await ctl.goto(srv.base + "/control");
    await until(() => ctl.evaluate(() => typeof libPack === "function" && typeof installStarter === "function" && typeof mods !== "undefined" && !!mods.tiles && typeof LIB !== "undefined"), "Controls");

    const r = await ctl.evaluate(() => {
      const pick = s => ({ x: s.x, y: s.y, w: s.w, h: s.h, p: s.p || null, loff: !!s.loff, ts: s.ts || 1, every: s.every || null, n: smods(s).length, app: s.appearance || null });
      const tiles = tileList();
      tiles.push({ id: "rt_a", type: "clock", settings: {} }, { id: "rt_b", type: "clock", settings: {} }, { id: "rt_c", type: "clock", settings: {} }, { id: "rt_d", type: "clock", settings: {} });
      const page = { id: "rtp", name: "Round trip", cols: 48, on: true, slots: [
        { id: "r1", mod: "rt_a", x: 0, y: 0, w: 24, h: 16, p: { x: 0, y: 0, w: 32, h: 12 }, ts: 1.2, appearance: { surface: "scrim", opacity: 80, edge: "rule-top", accent: "#ff8800", title: "hide" } },
        { id: "r2", mod: "rt_b", x: 24, y: 0, w: 24, h: 16, p: { off: true }, ts: 0.85 },
        { id: "r3", mod: "rt_c", more: ["rt_d"], every: 90, x: 0, y: 16, w: 48, h: 16, loff: true, p: { x: 4, y: 12, w: 24, h: 20 }, ts: 1.45, appearance: { pad: "none", align: "middle", titleAlign: "center" } },
        { id: "r4", mod: "rt_a", x: 0, y: 30, w: 8, h: 2 },
      ] };
      const want = page.slots.map(pick);
      const { pkg } = libPack(page, {}, "Round trip", "");
      const viaCode = libParse(libCode(pkg)), viaFile = libParse(JSON.stringify(pkg));
      const out = {};
      for (const [k, j] of [["code", viaCode], ["file", viaFile]]) {
        LIB.imp = libRead(j); LIB.impRaw = j;
        const main = gpAll().find(p => p.id === "main");
        installStarter("import", true, false);
        out[k] = main.slots.map(pick);
        out[k + "Stack"] = main.slots[2].more && main.slots[2].more.length;
      }
      // an older file: none of the new keys
      const old = JSON.parse(JSON.stringify(pkg));
      old.pages[0].boxes.forEach(b => { delete b.p; delete b.loff; delete b.ts; delete b.appearance; });
      LIB.imp = libRead(old);
      installStarter("import", true, false);
      out.old = gpAll().find(p => p.id === "main").slots.map(pick);
      // a hostile file: out-of-range or wrong-typed values are cleaned
      const bad = JSON.parse(JSON.stringify(pkg));
      Object.assign(bad.pages[0].boxes[0], { p: { x: 99, y: -5, w: 500, h: "x" }, ts: 9, loff: "yes" });
      Object.assign(bad.pages[0].boxes[1], { p: "nope", ts: "big" });
      bad.pages[0].boxes[2].appearance = { surface: "nope", edge: "zigzag", accent: "red", opacity: "x", title: "hide", junk: 1 };
      bad.pages[0].boxes[3].appearance = "scrim";
      out.badApp = libRead(bad).boxes.slice(2, 4).map(b => b.appearance || null);
      out.bad = libRead(bad).boxes.slice(0, 2).map(b => ({ p: b.p || null, ts: b.ts || null, loff: !!b.loff }));
      // copies don't share their portrait position
      const c = cloneSlots(page.slots, "cp");
      c[0].p.x = 9; out.shared = page.slots[0].p.x !== 0;
      c[0].appearance.edge = "none"; out.appShared = page.slots[0].appearance.edge === "none"; out.appCopied = !!cloneSlots(page.slots, "cq")[0].appearance;
      out.want = want; out.boxesInFile = pkg.pages[0].boxes.map(b => Object.keys(b).sort().join());
      return out;
    });
    assert.deepEqual(r.code, r.want, "share code round trip");
    assert.deepEqual(r.file, r.want, "file round trip");
    assert.equal(r.codeStack, 1); assert.equal(r.fileStack, 1);
    console.log("✓ portrait position, hidden boxes, text size and stacks survive a code and a file");
    assert.ok(r.boxesInFile[3] === "h,tiles,w,x,y", "a plain box adds no extra keys: " + r.boxesInFile[3]);
    for (const [i, b] of r.old.entries()) { assert.equal(b.p, null); assert.equal(b.loff, false); assert.equal(b.ts, 1); assert.equal(b.x, r.want[i].x); }
    console.log("✓ a file without the new keys opens as before");
    assert.deepEqual(r.bad[0], { p: { x: 31, y: 0, w: 1, h: 1 }, ts: null, loff: false });
    assert.deepEqual(r.bad[1], { p: null, ts: null, loff: false });
    assert.deepEqual(r.want[0].app, { surface: "scrim", opacity: 80, edge: "rule-top", accent: "#ff8800", title: "hide" });
    for (const b of r.old) assert.equal(b.app, null, "a file from before box appearance opens with none");
    assert.deepEqual(r.badApp, [{ title: "hide" }, null], "odd appearance values are dropped");
    assert.equal(r.appShared, false, "a copy doesn't share its appearance object with the original"); assert.ok(r.appCopied, "a copy carries the appearance");
    console.log("✓ box appearance survives a code and a file, an older file has none, odd values are dropped, copies carry it");
    assert.equal(r.shared, false, "a copy shares its portrait position with the original");
    console.log("✓ odd values are cleaned and copies don't share a position");
    assert.deepEqual(errors, [], "page errors");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
